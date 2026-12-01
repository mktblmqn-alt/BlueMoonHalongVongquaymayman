import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { databaseUrl, adminPassword } from './config.js';

const connectionString = databaseUrl();
adminPassword();
const db = new pg.Client({connectionString});
await db.connect();
try {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await db.query(schema);
} finally {
  await db.end();
}
