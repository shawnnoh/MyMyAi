import * as SQLite from 'expo-sqlite';

// 로컬 저장소. 지금은 평문 SQLite다.
// TODO: 배포 전에 SQLCipher로 암호화(expo-sqlite 플러그인의 useSQLCipher)하고 키는 Keystore에 둔다.
// TODO: android:allowBackup=false 또는 백업 제외 규칙으로 DB가 클라우드 백업에 들어가지 않게 한다.

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const d = await SQLite.openDatabaseAsync('mymyai.db');
      await d.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          conversation TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          card TEXT,
          engine TEXT,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation, id);
        CREATE TABLE IF NOT EXISTS egress_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          at INTEGER NOT NULL,
          host TEXT NOT NULL,
          purpose TEXT NOT NULL,
          description TEXT NOT NULL,
          bytes_out INTEGER NOT NULL,
          contains_personal INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS command_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          at INTEGER NOT NULL,
          name TEXT NOT NULL,
          args TEXT NOT NULL,
          ok INTEGER NOT NULL,
          sensors TEXT NOT NULL
        );
      `);
      return d;
    })();
  }
  return dbPromise;
}

export async function kvGet(k: string): Promise<string | null> {
  const row = await (await db()).getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', [k]);
  return row?.v ?? null;
}

export async function kvSet(k: string, v: string) {
  await (await db()).runAsync('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', [k, v]);
}

export interface StoredMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  card: string | null;
}

export async function saveMessage(m: { conversation: string; role: 'user' | 'assistant'; content: string; card?: unknown; engine?: string }) {
  await (await db()).runAsync(
    'INSERT INTO messages (conversation, role, content, card, engine, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [m.conversation, m.role, m.content, m.card ? JSON.stringify(m.card) : null, m.engine ?? null, Date.now()],
  );
}

export async function loadMessages(conversation: string): Promise<StoredMessage[]> {
  return (await db()).getAllAsync<StoredMessage>(
    'SELECT id, role, content, card FROM messages WHERE conversation = ? ORDER BY id',
    [conversation],
  );
}

export async function clearConversation(conversation: string) {
  await (await db()).runAsync('DELETE FROM messages WHERE conversation = ?', [conversation]);
}

export interface EgressRow {
  id: number;
  at: number;
  host: string;
  purpose: string;
  description: string;
  bytes_out: number;
  contains_personal: number;
}

export async function logEgress(e: { host: string; purpose: string; description: string; bytesOut: number; containsPersonal: boolean }) {
  await (await db()).runAsync(
    'INSERT INTO egress_log (at, host, purpose, description, bytes_out, contains_personal) VALUES (?, ?, ?, ?, ?, ?)',
    [Date.now(), e.host, e.purpose, e.description, e.bytesOut, e.containsPersonal ? 1 : 0],
  );
}

export async function listEgress(limit = 100): Promise<EgressRow[]> {
  return (await db()).getAllAsync<EgressRow>('SELECT * FROM egress_log ORDER BY id DESC LIMIT ?', [limit]);
}

export async function logCommand(c: { name: string; args: unknown; ok: boolean; sensors: string[] }) {
  await (await db()).runAsync('INSERT INTO command_log (at, name, args, ok, sensors) VALUES (?, ?, ?, ?, ?)', [
    Date.now(),
    c.name,
    JSON.stringify(c.args ?? {}),
    c.ok ? 1 : 0,
    c.sensors.join(','),
  ]);
}
