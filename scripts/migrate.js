'use strict';

// Project-local migration runner for hosted Supabase Postgres.
// Reads DATABASE_URL from .env.local first, then .env. Never prints secrets.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  ROOT,
  connectDatabase,
  loadEnvironment,
} = require('./db');

const MIGRATIONS_DIR = path.join(ROOT, 'supabase', 'migrations');
const CHECK_ONLY = process.argv.includes('--check');
const LOCK_KEY = [1130641507, 1263488845];

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

function migrationFiles() {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    return null;
  }
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort();
}

function checksumFor(filename) {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8');
  return crypto.createHash('sha256').update(sql, 'utf8').digest('hex');
}

async function ensureMigrationTable(client) {
  await client.query(
    [
      'create table if not exists public._migrations (',
      '  filename text primary key,',
      '  applied_at timestamptz not null default now(),',
      '  checksum text not null',
      ')',
    ].join('\n')
  );
  await client.query('alter table public._migrations enable row level security');
  // The runner connects as the table owner (RLS is bypassed for the owner).
  await client.query('revoke all on table public._migrations from anon, authenticated');
}

async function readApplied(client) {
  const result = await client.query('select filename, checksum from public._migrations');
  return new Map(result.rows.map((row) => [row.filename, row.checksum]));
}

async function checkMigrations(client, files) {
  const table = await client.query("select to_regclass('public._migrations') as reg");
  if (!table.rows[0] || !table.rows[0].reg) {
    console.log('Migration check: tracking table not found.');
    console.log('Unverified migrations:');
    files.forEach((name) => console.log(`  - ${name}`));
    fail('Migration check failed.');
    return;
  }

  const applied = await readApplied(client);
  const missing = files.filter((name) => !applied.has(name));
  const drifted = files.filter(
    (name) => applied.has(name) && applied.get(name) !== checksumFor(name)
  );

  if (missing.length) {
    console.log('Missing migrations:');
    missing.forEach((name) => console.log(`  - ${name}`));
  }
  if (drifted.length) {
    console.log('Checksum mismatches:');
    drifted.forEach((name) => console.log(`  - ${name}`));
  }
  if (missing.length || drifted.length) {
    fail('Migration check failed.');
    return;
  }

  console.log('Verified migrations:');
  files.forEach((name) => console.log(`  - ${name}`));
}

async function applyMigrations(client, files) {
  await ensureMigrationTable(client);
  const applied = await readApplied(client);
  const pending = files.filter((name) => !applied.has(name));

  if (!pending.length) {
    console.log('No pending migrations.');
    console.log('Verified migrations:');
    files.forEach((name) => console.log(`  - ${name}`));
    return;
  }

  console.log('Applied migrations:');
  for (const filename of pending) {
    const checksum = checksumFor(filename);
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8');

    await client.query('BEGIN');
    try {
      await client.query('SET LOCAL search_path = public');
      await client.query(sql);
      await client.query(
        'insert into public._migrations (filename, checksum) values ($1, $2)',
        [filename, checksum]
      );
      await client.query('COMMIT');
      console.log(`  - ${filename}`);
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (_) {
        // Ignore rollback failures; never echo connection details.
      }
      const message = error && error.message ? error.message : 'unknown SQL error';
      fail(`Migration ${filename} failed: ${message}`);
      return;
    }
  }
}

async function main() {
  loadEnvironment();

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    fail('DATABASE_URL is required.');
    return;
  }
  if (!/^postgres(?:ql)?:\/\//i.test(connectionString)) {
    fail('DATABASE_URL must start with postgres:// or postgresql://.');
    return;
  }

  const files = migrationFiles();
  if (!files) {
    fail('Migration directory not found: supabase/migrations');
    return;
  }

  let client;
  try {
    client = await connectDatabase(connectionString);
  } catch (_) {
    client = null;
  }
  if (!client) {
    fail('Unable to connect to the database with verified TLS.');
    return;
  }

  let locked = false;
  try {
    try {
      await client.query('select pg_advisory_lock($1, $2)', LOCK_KEY);
      locked = true;
    } catch (_) {
      fail('Unable to acquire the migration lock.');
      return;
    }

    if (CHECK_ONLY) {
      await checkMigrations(client, files);
    } else {
      await applyMigrations(client, files);
    }
  } finally {
    if (locked) {
      try {
        await client.query('select pg_advisory_unlock($1, $2)', LOCK_KEY);
      } catch (_) {
        // Best-effort release; do not print connection details.
      }
    }
    try {
      await client.end();
    } catch (_) {
      // Already disconnected.
    }
  }
}

main().catch(() => fail('Migration run failed.'));
