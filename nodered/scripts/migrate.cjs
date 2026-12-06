#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const directory = process.env.MIGRATIONS_DIR || '/migrations';
const connection = {
  host: process.env.BUSINESS_DB_HOST || 'postgres',
  port: Number(process.env.BUSINESS_DB_PORT || 5432),
  database: process.env.BUSINESS_DB_NAME || 'gestor_business',
  user: process.env.BUSINESS_MIGRATOR_USER || 'business_migrator',
  password: process.env.BUSINESS_MIGRATOR_PASSWORD,
  application_name: 'gestor-pedidos-migrator',
  statement_timeout: 30000,
  connectionTimeoutMillis: 10000,
};

if (!connection.password) {
  console.error('Falta BUSINESS_MIGRATOR_PASSWORD.');
  process.exit(2);
}

function listMigrations() {
  return fs.readdirSync(directory)
    .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
    .sort((a, b) => a.localeCompare(b, 'en'))
    .map((name) => {
      const sql = fs.readFileSync(path.join(directory, name), 'utf8');
      return {
        version: name.slice(0, 3),
        name,
        sql,
        checksum: crypto.createHash('sha256').update(sql, 'utf8').digest('hex'),
      };
    });
}

async function main() {
  const migrations = listMigrations();
  if (migrations.length === 0) throw new Error(`No se encontraron migraciones SQL en ${directory}.`);
  const client = new Client(connection);
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE business_owner');
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        version TEXT PRIMARY KEY,
        checksum_sha256 CHAR(64) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await client.query('COMMIT');

    for (const migration of migrations) {
      await client.query('BEGIN');
      try {
        await client.query('SET LOCAL ROLE business_owner');
        const prior = await client.query(
          'SELECT checksum_sha256 FROM public.schema_migrations WHERE version = $1',
          [migration.version],
        );
        if (prior.rowCount) {
          if (prior.rows[0].checksum_sha256.trim() !== migration.checksum) {
            throw new Error(`Checksum cambiado en migración aplicada ${migration.name}; crea una migración nueva.`);
          }
          await client.query('COMMIT');
          console.log(`Ya aplicada: ${migration.name}`);
          continue;
        }
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO public.schema_migrations(version, checksum_sha256) VALUES ($1, $2)',
          [migration.version, migration.checksum],
        );
        await client.query('COMMIT');
        console.log(`Aplicada: ${migration.name}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`Falló la migración: ${error.message}`);
  process.exitCode = 1;
});
