import * as SQLite from 'expo-sqlite';

// 로컬 저장소. 지금은 평문 SQLite다.
// TODO: 배포 전에 SQLCipher로 암호화(expo-sqlite 플러그인의 useSQLCipher)하고 키는 Keystore에 둔다.
// TODO: android:allowBackup=false 또는 백업 제외 규칙으로 DB가 클라우드 백업에 들어가지 않게 한다.

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function db() {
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
        CREATE TABLE IF NOT EXISTS chats (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          instructions TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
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
      // 답 행에 그 답을 만들 때 오간 도구 호출·결과(JSON)를 붙인다. 채팅방을 다시 열어도 모델이 도구 쓰던 흐름을 본다
      const cols = await d.getAllAsync<{ name: string }>('PRAGMA table_info(messages)');
      if (!cols.some((c) => c.name === 'tools')) await d.execAsync('ALTER TABLE messages ADD COLUMN tools TEXT');
      // 방마다 밀려난 옛 대화의 요약(세션 메모리)과, 그 요약에 들어간 마지막 메시지 행 id
      const chatCols = await d.getAllAsync<{ name: string }>('PRAGMA table_info(chats)');
      if (!chatCols.some((c) => c.name === 'summary')) await d.execAsync("ALTER TABLE chats ADD COLUMN summary TEXT NOT NULL DEFAULT ''");
      if (!chatCols.some((c) => c.name === 'summary_until')) await d.execAsync('ALTER TABLE chats ADD COLUMN summary_until INTEGER NOT NULL DEFAULT 0');
      // 여러 채팅 이전의 대화(conversation='main')를 첫 채팅방으로 만든다
      const any = await d.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM chats');
      if (!any?.n) {
        const old = await d.getFirstAsync<{ n: number; last: number | null }>("SELECT COUNT(*) AS n, MAX(created_at) AS last FROM messages WHERE conversation = 'main'");
        if (old?.n) {
          const now = Date.now();
          await d.runAsync('INSERT INTO chats (id, title, instructions, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', ['main', '첫 대화', '', now, old.last ?? now]);
        }
      }
      return d;
    })();
  }
  return dbPromise;
}

// 예전 빌드가 복사해 둔 지명표(약 6MB)를 지운다. 앱 안 지명표는 2026-12-18에 뺐다
export async function removeOldGeoTable() {
  for (const name of ['geo-cities-v2.db', 'geo-cities.db']) {
    try {
      await SQLite.deleteDatabaseAsync(name);
    } catch {
      // 없으면 그대로 둔다
    }
  }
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
  role: 'user' | 'assistant' | 'note'; // note: 답 밑의 작은 안내(예: "…를 기억했어요")
  content: string;
  card: string | null;
  tools: string | null; // 답 행: 그 답을 만들 때 오간 도구 메시지(JSON 배열). 예전 행은 null
}

// 저장한 행 id를 돌려준다(요약이 어디까지 덮는지 표시할 때 쓴다)
export async function saveMessage(m: { conversation: string; role: 'user' | 'assistant' | 'note'; content: string; card?: unknown; engine?: string; tools?: unknown[] }): Promise<number> {
  const d = await db();
  const now = Date.now();
  const r = await d.runAsync(
    'INSERT INTO messages (conversation, role, content, card, engine, created_at, tools) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [m.conversation, m.role, m.content, m.card ? JSON.stringify(m.card) : null, m.engine ?? null, now, m.tools ? JSON.stringify(m.tools) : null],
  );
  await d.runAsync('UPDATE chats SET updated_at = ? WHERE id = ?', [now, m.conversation]);
  return r.lastInsertRowId;
}

export async function loadMessages(conversation: string): Promise<StoredMessage[]> {
  return (await db()).getAllAsync<StoredMessage>(
    'SELECT id, role, content, card, tools FROM messages WHERE conversation = ? ORDER BY id',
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
