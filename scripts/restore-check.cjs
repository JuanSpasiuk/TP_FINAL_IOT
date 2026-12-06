'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { decryptFile, createTemporaryPath } = require('./lib/backup-crypto.cjs');
const { promptHidden } = require('./lib/terminal-secret.cjs');

const root = path.resolve(__dirname, '..');
const EXPECTED_FILES = [
  'gestor_business.dump.gpwenc',
  'evolution.dump.gpwenc',
  'evolution_instances.tar.gpwenc',
  'project_config.tar.gpwenc',
];

function run(command, args, { cwd = root, inputPath, capture = true } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    if (capture) child.stdout.setEncoding('utf8').on('data', (chunk) => { if (stdout.length < 20000) stdout += chunk; });
    else child.stdout.resume();
    child.stderr.setEncoding('utf8').on('data', (chunk) => { if (stderr.length < 4000) stderr += chunk; });
    child.stdin.on('error', (error) => {
      if (error.code !== 'EPIPE') reject(new Error(`${command} ${args[0] || ''}: ${error.message}`));
    });
    child.once('error', (error) => reject(new Error(`${command} ${args[0] || ''}: ${error.message}`)));
    child.once('close', (code) => code === 0
      ? resolve(stdout)
      : reject(new Error(`${command} ${args[0] || ''} falló (${code}): ${stderr.trim().slice(0, 1000)}`)));
    if (inputPath) {
      const input = fs.createReadStream(inputPath);
      input.once('error', reject);
      input.pipe(child.stdin);
    }
    else child.stdin.end();
  });
}

async function hashFile(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

function assertSafeManifest(manifest) {
  if (manifest?.format !== 'gestor-pedidos-whatsapp-backup-v1' || !Array.isArray(manifest.files)) {
    throw new Error('El manifiesto no corresponde a este formato de respaldo.');
  }
  const names = manifest.files.map((entry) => entry?.file);
  if (names.length !== EXPECTED_FILES.length || EXPECTED_FILES.some((name) => !names.includes(name))) {
    throw new Error('El manifiesto no incluye exactamente los archivos esperados.');
  }
  for (const entry of manifest.files) {
    if (path.basename(entry.file) !== entry.file || !/^[a-f0-9]{64}$/.test(entry.sha256 || '')) {
      throw new Error('El manifiesto contiene una ruta o checksum inválido.');
    }
  }
}

async function restoreDatabase(dumpPath, databaseName, createdDatabases) {
  await run('docker', ['compose', 'exec', '-T', 'postgres', 'createdb', '-U', 'postgres', databaseName]);
  createdDatabases.add(databaseName);
  try {
    await run('docker', [
      'compose', 'exec', '-T', 'postgres', 'pg_restore', '-U', 'postgres', '--dbname', databaseName,
      '--exit-on-error', '--single-transaction', '--no-owner', '--no-acl',
    ], { inputPath: dumpPath, capture: false });
    const tables = await run('docker', [
      'compose', 'exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', databaseName,
      '-Atc', "SELECT count(*) FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema')",
    ]);
    const tableCount = Number(tables.trim());
    if (!Number.isSafeInteger(tableCount) || tableCount < 1) throw new Error('La base restaurada no contiene tablas de aplicación.');
    return tableCount;
  } finally {
    await run('docker', ['compose', 'exec', '-T', 'postgres', 'dropdb', '-U', 'postgres', '--if-exists', databaseName]);
    createdDatabases.delete(databaseName);
  }
}

async function restoreInstancesToTemporaryVolume(archivePath, volumeName, marker) {
  if (!/^gestor_restore_check_[a-f0-9]{16}$/.test(volumeName) || !/^[a-f0-9]{32}$/.test(marker)) {
    throw new Error('Nombre temporal de volumen fuera del prefijo permitido.');
  }
  await run('docker', ['volume', 'create', '--label', `gestor-pedidos.restore-check=${marker}`, volumeName]);
  let ownedVolume = false;
  try {
    const label = await run('docker', ['volume', 'inspect', '--format', '{{ index .Labels "gestor-pedidos.restore-check" }}', volumeName]);
    if (label.trim() !== marker) throw new Error('El volumen temporal ya existía y no pertenece a este restore-check.');
    ownedVolume = true;
    await run('docker', [
      'run', '--rm', '-i', '--volume', `${volumeName}:/restore:rw`,
      'gestor-pedidos-postgres:17.12-alpine', 'tar', '-xzf', '-', '-C', '/restore',
    ], { inputPath: archivePath, capture: false });
    const countText = await run('docker', [
      'run', '--rm', '--volume', `${volumeName}:/restore:ro`,
      'gestor-pedidos-postgres:17.12-alpine', 'sh', '-c', 'find /restore -type f | wc -l',
    ]);
    const fileCount = Number(countText.trim());
    if (!Number.isSafeInteger(fileCount) || fileCount < 0) throw new Error('No se pudo enumerar el volumen temporal restaurado.');
    return fileCount;
  } finally {
    if (ownedVolume) await run('docker', ['volume', 'rm', volumeName]);
  }
}

async function verifyBackup({ backupDir, passphrase } = {}) {
  if (!backupDir) throw new Error('Falta la carpeta del respaldo.');
  backupDir = path.resolve(backupDir);
  const manifestPath = path.join(backupDir, 'manifest.json');
  const manifest = JSON.parse(await fs.promises.readFile(manifestPath, 'utf8'));
  assertSafeManifest(manifest);
  for (const entry of manifest.files) {
    const encryptedPath = path.join(backupDir, entry.file);
    if (await hashFile(encryptedPath) !== entry.sha256) throw new Error(`Checksum no coincide: ${entry.file}`);
  }

  const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gestor-restore-check-'));
  await fs.promises.chmod(tempDir, 0o700).catch(() => {});
  const temporary = new Map();
  const prefix = crypto.randomBytes(8).toString('hex');
  const marker = crypto.randomBytes(16).toString('hex');
  const databaseNames = [`gpw_restore_check_${prefix}_b`, `gpw_restore_check_${prefix}_e`];
  const volumeName = `gestor_restore_check_${prefix}`;
  const createdDatabases = new Set();
  try {
    for (const entry of manifest.files) {
      const plainPath = path.join(tempDir, entry.file.replace(/\.gpwenc$/, ''));
      await decryptFile(path.join(backupDir, entry.file), plainPath, passphrase);
      temporary.set(entry.file, plainPath);
    }
    const businessTables = await restoreDatabase(temporary.get(EXPECTED_FILES[0]), databaseNames[0], createdDatabases);
    const evolutionTables = await restoreDatabase(temporary.get(EXPECTED_FILES[1]), databaseNames[1], createdDatabases);
    const tarListing = await run('tar', ['-tzf', temporary.get(EXPECTED_FILES[2])]);
    if (!tarListing.trim()) throw new Error('El archivo del volumen Evolution está vacío.');
    const configListing = await run('tar', ['-tzf', temporary.get(EXPECTED_FILES[3])]);
    if (!/(^|\/)\.env\r?$/m.test(configListing) || !/(^|\/)docker-compose\.yml\r?$/m.test(configListing)) {
      throw new Error('El archivo de configuración no contiene .env y docker-compose.yml.');
    }
    const restoredInstanceFiles = await restoreInstancesToTemporaryVolume(temporary.get(EXPECTED_FILES[2]), volumeName, marker);
    return { businessTables, evolutionTables, restoredInstanceFiles };
  } finally {
    for (const databaseName of createdDatabases) {
      await run('docker', ['compose', 'exec', '-T', 'postgres', 'dropdb', '-U', 'postgres', '--if-exists', databaseName]).catch(() => {});
    }
    for (const filePath of temporary.values()) await fs.promises.rm(filePath, { force: true }).catch(() => {});
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  }
}

async function main() {
  const backupDir = process.argv[2];
  if (!backupDir) throw new Error('Uso: node scripts/restore-check.cjs <carpeta-del-respaldo>');
  let passphrase = await promptHidden('Frase de cifrado del respaldo: ');
  try {
    const result = await verifyBackup({ backupDir, passphrase });
    process.stdout.write(`PASS: bases restauradas y verificadas en destinos temporales (${result.businessTables} tablas comerciales, ${result.evolutionTables} tablas Evolution).\n`);
    process.stdout.write(`PASS: configuración cifrada validada; volumen de sesiones restaurado y retirado en un volumen temporal (${result.restoredInstanceFiles} archivos).\n`);
    process.stdout.write('Las bases temporales se eliminaron al finalizar; los volúmenes actuales no se modificaron.\n');
  } finally {
    passphrase = '';
  }
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { verifyBackup };
