import { drizzle, DrizzleD1Database } from 'drizzle-orm/d1';
import * as schema from './schema';

export type DB = DrizzleD1Database<typeof schema>;

export function getDb(d1: D1Database): DB {
  return drizzle(d1, { schema });
}

export interface Env {
  DB: D1Database;
  JWT_SECRET: string;
  APP_ENV?: string;
}

export function uid(prefix = ''): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  return prefix ? `${prefix}-${rand}` : rand;
}

export function nowIso(): string {
  return new Date().toISOString();
}
