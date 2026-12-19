import { db } from './db';
import { L } from '../i18n';

// 채팅방. 방마다 대화 기록(messages.conversation = 방 id)과 설정(제목, 이 방에서의 지시)을 따로 둔다.
// 메모리(이름·말투·기억한 내용)는 모든 방이 함께 쓴다.

export interface Chat {
  id: string;
  title: string;
  instructions: string; // 이 방에서만 지킬 지시(역할, 말투, 주제 등). 비어 있으면 없음
  created_at: number;
  updated_at: number;
  summary: string; // 세션 메모리: 이 방에서 밀려난 옛 대화를 모델이 요약한 것. 비어 있으면 없음
  summary_until: number; // 요약에 들어간 마지막 메시지 행 id. 이 뒤의 행만 대화 기록으로 넘긴다
}

export const defaultTitle = () => L('새 채팅', 'New chat');

export async function listChats(): Promise<Chat[]> {
  return (await db()).getAllAsync<Chat>('SELECT * FROM chats ORDER BY updated_at DESC');
}

export async function getChat(id: string): Promise<Chat | null> {
  return (await db()).getFirstAsync<Chat>('SELECT * FROM chats WHERE id = ?', [id]);
}

export async function createChat(title = defaultTitle(), instructions = ''): Promise<Chat> {
  const now = Date.now();
  const chat: Chat = { id: `c${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, title, instructions, created_at: now, updated_at: now, summary: '', summary_until: 0 };
  await (await db()).runAsync('INSERT INTO chats (id, title, instructions, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
    chat.id,
    chat.title,
    chat.instructions,
    now,
    now,
  ]);
  return chat;
}

// 새 채팅은 화면에만 띄우고 저장하지 않는다. 첫 메시지를 보낼 때 saveDraft로 저장하고,
// 아무것도 안 하고 다른 방으로 가면 그대로 사라진다(2026-12-19 Shawn).
export function draftChat(): Chat {
  const now = Date.now();
  return { id: `c${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, title: defaultTitle(), instructions: '', created_at: now, updated_at: now, summary: '', summary_until: 0 };
}

export async function saveDraft(chat: Chat) {
  const now = Date.now();
  await (await db()).runAsync('INSERT OR IGNORE INTO chats (id, title, instructions, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
    chat.id,
    chat.title.trim() || defaultTitle(),
    chat.instructions.trim(),
    now,
    now,
  ]);
}

// 예전 빌드가 저장해 둔 빈 방(메시지·지시·요약이 없는 방)을 지운다. 시작할 때 한 번 부른다
export async function removeEmptyChats() {
  await (await db()).runAsync(
    "DELETE FROM chats WHERE instructions = '' AND COALESCE(summary, '') = '' AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.conversation = chats.id)",
  );
}

// 마지막으로 대화를 나눈 방(메시지가 있는 방 중 가장 최근). 없으면 null
export async function lastTalkedChat(): Promise<Chat | null> {
  return (
    (await (await db()).getFirstAsync<Chat>(
      'SELECT c.* FROM chats c WHERE EXISTS (SELECT 1 FROM messages m WHERE m.conversation = c.id) ORDER BY c.updated_at DESC LIMIT 1',
    )) ?? null
  );
}

export async function setChatSummary(id: string, summary: string, until: number) {
  await (await db()).runAsync('UPDATE chats SET summary = ?, summary_until = ? WHERE id = ?', [summary, until, id]);
}

export async function updateChat(id: string, patch: Partial<Pick<Chat, 'title' | 'instructions'>>) {
  const cur = await getChat(id);
  if (!cur) return;
  await (await db()).runAsync('UPDATE chats SET title = ?, instructions = ? WHERE id = ?', [
    (patch.title ?? cur.title).trim() || defaultTitle(),
    (patch.instructions ?? cur.instructions).trim(),
    id,
  ]);
}

// 방과 그 방의 대화 기록을 지운다(되돌릴 수 없음. 화면에서 확인을 받고 부른다)
export async function deleteChat(id: string) {
  const d = await db();
  await d.runAsync('DELETE FROM messages WHERE conversation = ?', [id]);
  await d.runAsync('DELETE FROM chats WHERE id = ?', [id]);
}

// 첫 메시지로 제목을 정한다(제목을 아직 안 바꿨을 때만)
export function titleFrom(text: string) {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > 24 ? `${t.slice(0, 24)}…` : t || defaultTitle();
}
