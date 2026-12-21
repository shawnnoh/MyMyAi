import { existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from './paths';

// expo-sqlite 자리: Node 내장 SQLite(node:sqlite)로 같은 함수를 낸다. 파일은 앱 데이터 폴더에 둔다.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite');

const fix = (params: unknown[] = []) => params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));

export type SQLiteDatabase = ReturnType<typeof wrap>;
function wrap(d: any) {
  return {
    execAsync: async (sql: string) => void d.exec(sql),
    runAsync: async (sql: string, params?: unknown[]) => {
      const r = d.prepare(sql).run(...fix(params));
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    getAllAsync: async <T,>(sql: string, params?: unknown[]): Promise<T[]> => d.prepare(sql).all(...fix(params)).map((r: object) => ({ ...r })) as T[],
    getFirstAsync: async <T,>(sql: string, params?: unknown[]): Promise<T | null> => {
      const r = d.prepare(sql).get(...fix(params));
      return r ? ({ ...r } as T) : null;
    },
    closeAsync: async () => void d.close(),
  };
}
export async function openDatabaseAsync(name: string) {
  return wrap(new DatabaseSync(join(dataDir(), name)));
}
export async function deleteDatabaseAsync(name: string) {
  const p = join(dataDir(), name);
  if (existsSync(p)) unlinkSync(p);
}
