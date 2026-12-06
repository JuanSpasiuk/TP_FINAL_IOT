'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { encryptStream } = require('./lib/backup-crypto.cjs');
const { promptHidden } = require('./lib/terminal-secret.cjs');

const root = path.resolve(__dirname, '..');
const backupRoot = path.join(root, 'backups');

function runEncryptedCommand(label, command, args, outputPath, passphrase, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { if (stderr.length < 3000) stderr += chunk; });
    const closed = new Promise((closeResolve, closeReject) => {
      child.once('error', closeReject);
      child.once('close', (code) => code === 0
        ? closeResolve()
        : closeReject(new Error(`${label} falló (${code}): ${stderr.trim().slice(0, 1000)}`)));
    });
    const encrypted = encryptStream(child.stdout, outputPath, passphrase);
    Promise.all([encrypted, closed]).then(() => resolve()).catch((error) => {
      child.kill();
      reject(new Error(`${label}: ${error.message}`));
    });
  });
}

function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.once('error', reject);
    stream.once('end', () => resolve(hash.digest('hex')));
  });
}

async function createBackup({ passphrase, outputRoot = backupRoot } = {}) {
  if (!fs.existsSync(path.join(root, '.env'))) throw new Error('Falta .env; prepara el entorno antes de respaldar.');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  await fs.promises.mkdir(outputRoot, { recursive: true, mode: 0o700 });
  const backupDir = path.join(outputRoot, timestamp);
  await fs.promises.mkdir(backupDir, { mode: 0o700 });

  const artifacts = [
    {
      file: 'gestor_business.dump.gpwenc',
      source: 'pg_dump custom de la base comercial',
      command: 'docker',
      args: ['compose', 'exec', '-T', 'postgres', 'pg_dump', '-U', 'postgres', '-d', 'gestor_business', '-Fc', '--no-owner', '--no-acl'],
    },
    {
      file: 'evolution.dump.gpwenc',
      source: 'pg_dump custom de la base Evolution',
      command: 'docker',
      args: ['compose', 'exec', '-T', 'postgres', 'pg_dump', '-U', 'postgres', '-d', 'evolution', '-Fc', '--no-owner', '--no-acl'],
    },
    {
      file: 'evolution_instances.tar.gpwenc',
      source: 'volumen evolution_instances montado en Evolution API',
      command: 'docker',
      args: ['compose', 'exec', '-T', 'evolution', 'tar', '-C', '/evolution/instances', '-czf', '-', '.'],
    },
  ];

  const configPaths = [
    '.env', '.env.example', '.gitignore', 'docker-compose.yml', 'caddy',
    'nodered/Dockerfile', 'nodered/data/flows.json', 'nodered/data/flows_cred.json',
    'nodered/data/settings.js', 'nodered/data/package.json', 'nodered/data/package-lock.json',
    'nodered/data/.config.nodes.json', 'nodered/data/.config.runtime.json',
    'postgres/Dockerfile', 'postgres/init',
    'postgres/migrations', 'scripts', 'web', 'docs', 'README.md', 'LICENSE', 'SECURITY.md',
    'ARQUITECTURA.md', 'AUDITORIA_ENTORNO.md', 'BITACORA.md', 'CONTINUAR.md',
    'ESTADO_PROYECTO.md', 'PRUEBAS.md', 'PROJECT_DECISIONS.md', 'RUNBOOK.md',
    'TAREAS_PENDIENTES.md', 'THIRD_PARTY_NOTICES.md', 'VERSIONES.md',
  ].filter((relative) => fs.existsSync(path.join(root, relative)));
  artifacts.push({
    file: 'project_config.tar.gpwenc',
    source: 'configuración y archivos del proyecto; incluye .env dentro del cifrado',
    command: 'tar',
    args: ['-czf', '-', '-C', root, '--', ...configPaths],
  });

  const completed = [];
  try {
    for (const artifact of artifacts) {
      process.stdout.write(`Cifrando: ${artifact.source}…\n`);
      const outputPath = path.join(backupDir, artifact.file);
      await runEncryptedCommand(artifact.source, artifact.command, artifact.args, outputPath, passphrase, root);
      completed.push({ ...artifact, sha256: await hashFile(outputPath) });
    }
    const manifest = {
      format: 'gestor-pedidos-whatsapp-backup-v1',
      createdAt: new Date().toISOString(),
      encryption: 'AES-256-GCM; key derivation scrypt (N=32768, r=8, p=1)',
      databases: ['gestor_business', 'evolution'],
      includesEvolutionInstances: true,
      includesProjectConfig: true,
      files: completed,
    };
    await fs.promises.writeFile(path.join(backupDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    process.stdout.write(`Respaldo cifrado creado: ${path.relative(root, backupDir)}\n`);
    process.stdout.write('Guarda la frase de cifrado fuera de este equipo. Sin ella no se puede recuperar el respaldo.\n');
  } catch (error) {
    await fs.promises.rm(backupDir, { recursive: true, force: true });
    throw error;
  }
  return backupDir;
}

async function main() {
  let first = await promptHidden('Frase de cifrado (mínimo 12 caracteres): ');
  let second = await promptHidden('Repite la frase: ');
  if (first !== second) throw new Error('Las frases no coinciden. No se creó el respaldo.');
  try {
    await createBackup({ passphrase: first });
  } finally {
    first = '';
    second = '';
  }
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { createBackup };
