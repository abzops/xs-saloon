/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { errorMessage } from './errors';
import { problemMl } from './problems';

// Everything the database and the app can answer has a Malayalam sentence.
const read = (dir: string, of: RegExp) => readdirSync(dir, { recursive: true }).map(String).filter((f) => of.test(f)).map((f) => readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
const sql = [...read('supabase/migrations', /\.sql$/).matchAll(/raise exception '((?:[^']|'')+)'/g)].map((m) => m[1].replaceAll("''", "'").replaceAll('%', '3')).filter((m) => !m.startsWith('booking patch'));
const app = [...read('src/features', /\.tsx$/).matchAll(/new Error\('([^']+)'\)/g)].map((m) => m[1]);
const server = [...read('supabase/functions', /\.ts$/).matchAll(/error: '([^']+)'/g)].map((m) => m[1]).filter((m) => !/^(Bad signature|Method not allowed|Unknown request)$/.test(m));
const known = ['Failed to fetch', 'Invalid login credentials', 'Email not confirmed', 'User already registered', 'Password should be', 'rate limit', 'permission denied', 'duplicate key', ''].map((message) => errorMessage({ message }));

test.each([...new Set([...sql, ...app, ...server, ...known])])('%s', (m) => {
  expect(problemMl(errorMessage({ message: m, code: 'P0001' }))).toMatch(/[ഀ-ൿ]/);
});
