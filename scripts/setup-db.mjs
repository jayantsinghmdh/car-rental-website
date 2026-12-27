import {getClient} from '../lib/database.mjs';
import {readFile} from 'node:fs/promises';
const sql=await readFile(new URL('../drizzle/0000_bookings.sql',import.meta.url),'utf8');
const statements=sql.split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean).map(s=>s.replace(/^CREATE TABLE /i,'CREATE TABLE IF NOT EXISTS ').replace(/^CREATE INDEX /i,'CREATE INDEX IF NOT EXISTS '));
await getClient().batch(statements,'write');
console.log('DriveGo database schema is ready.');
