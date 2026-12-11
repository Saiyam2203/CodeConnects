#!/usr/bin/env node
/**
 * Export TiDB Cloud-ready SQL.
 *
 * database/schema.sql and database/seed.sql begin with `CREATE DATABASE` /
 * `USE`, which only work on a self-hosted server. Managed providers hand you a
 * single database and a restricted user, so this script writes the same files
 * with those statements stripped:
 *
 *   database/tidb/schema.sql
 *   database/tidb/seed.sql
 *
 * Import them into the database your provider gave you (TiDB Cloud Starter
 * calls it `test`), then set DB_NAME to that name.
 *
 * Usage: npm run db:export-tidb
 */
const fs = require('fs');
const path = require('path');

const databaseDir = path.join(__dirname, '..', 'database');
const outDir = path.join(databaseDir, 'tidb');

const FILES = [
  { source: 'schema.sql', output: 'schema.sql', label: 'schema' },
  { source: 'seed.sql', output: 'seed.sql', label: 'seed data' },
];

// Statements that assume a self-hosted server with CREATE DATABASE rights.
const DATABASE_STATEMENT = /^\s*(CREATE\s+DATABASE|DROP\s+DATABASE|USE\s+)/i;

function stripDatabaseStatements(sql) {
  return sql
    .split(/\r?\n/)
    .filter((line) => !DATABASE_STATEMENT.test(line))
    .join('\n');
}

function headerFor(label, source) {
  return [
    `-- CodeConnects ${label} — TiDB Cloud compatible export`,
    `-- Generated from database/${source} by "npm run db:export-tidb".`,
    '--',
    '-- CREATE DATABASE / USE statements were removed: managed providers give',
    '-- you one database and a restricted user. Select your database first',
    '-- (TiDB Cloud Starter starts with `test`; `CREATE DATABASE codeconnects;`',
    '-- also works) and then run this file.',
    '--',
  ].join('\n');
}

fs.mkdirSync(outDir, { recursive: true });

let changed = 0;
for (const { source, output, label } of FILES) {
  const inputPath = path.join(databaseDir, source);
  if (!fs.existsSync(inputPath)) {
    console.error(`✖ Missing ${inputPath}`);
    process.exitCode = 1;
    continue;
  }

  const sql = stripDatabaseStatements(fs.readFileSync(inputPath, 'utf8'));
  fs.writeFileSync(path.join(outDir, output), `${headerFor(label, source)}\n${sql}`);
  changed += 1;
  console.log(`✔ database/tidb/${output}`);
}

if (changed) {
  console.log('\nNext: import database/tidb/schema.sql, then database/tidb/seed.sql,');
  console.log('into your provider-provided database and set DB_NAME to that name.');
  console.log('See docs/DEPLOYMENT.md for the full walkthrough.');
}
