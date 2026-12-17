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
  const chat: Chat = { id: `c${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, title, instructions, created_at: now, updated_at: now };
  await (await db()).runAsync('INSERT INTO chats (id, title, instructions, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
    chat.id,
    chat.title,
    chat.instructions,
    now,
    now,
  ]);
  return chat;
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
