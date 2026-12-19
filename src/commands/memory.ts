import { L, isEn } from '../i18n';
import { register } from '../registry/registry';
import { addNote, savedFootnote, setProfile, withJosa, type ProfileKey } from '../memory/memory';

// 대화 중에 기억할 내용을 메모리에 넣는다. 저장한 내용은 설정 > 메모리에서 보고 고치고 지울 수 있다.
// 폰 안에만 저장되고 밖으로 나가지 않는다.

const FIELDS: ProfileKey[] = ['agent_name', 'user_name', 'tone'];

register<{ content: string; field?: ProfileKey; type?: 'rule' | 'fact' }>({
  name: 'memory_save',
  description:
    'Saves something to remember in future conversations. Call it when the user says "remember", when they set a rule to follow from now on (type=rule, e.g. "keep answers short from now on", "don\'t use emoji"), ' +
    'when they define or tell you something (type=fact, e.g. "my office is in Pangyo", "my car is an Ioniq 5"), or when they share lasting info about themselves (type=fact). Do not save one-time requests. ' +
    'With field, it changes the profile: user_name (the user\'s name, e.g. "my name is Shawn"), agent_name (your name, e.g. "I\'ll call you Jarvis"), tone (speaking style, e.g. "talk casually"). ' +
    'Write content as one short sentence in the user\'s language: a rule like "Answer in three lines or less", a fact like "Office = Pangyo". Do not save measurements.',
  parameters: {
    type: 'object',
    properties: {
      content: { type: 'string', description: 'What to remember (one short sentence) or the new value of field' },
      field: { type: 'string', enum: FIELDS, description: 'Only when changing the profile. Leave empty for a normal note' },
      type: { type: 'string', enum: ['rule', 'fact'], description: 'rule: an instruction to follow from now on, fact: something to know. Default fact' },
    },
    required: ['content'],
  },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: [],
  run: async ({ content, field, type }) => {
    const text = (content ?? '').trim();
    if (!text) return { ok: false, error: L('기억할 내용이 비어 있어요.', 'There is nothing to remember.') };
    if (field && FIELDS.includes(field)) {
      await setProfile(field, text);
      const label = { agent_name: L('내 이름', 'My name'), user_name: L('사용자 이름', 'Your name'), tone: L('말투', 'Tone') }[field];
      // 카드 대신 답 밑에 작은 글씨로 알린다(loop.ts가 footnote를 모은다)
      return { ok: true, data: { saved: `${label}: ${text}`, footnote: isEn() ? `🧠 Changed ${label} to ‘${text}’` : `🧠 ${withJosa(label, '을', '를')} ‘${text}’(으)로 바꿨어요` } };
    }
    const r = await addNote(text, 'chat', type === 'rule' ? 'rule' : 'fact');
    if (!r.ok) return { ok: false, error: r.reason ?? L('저장하지 못했어요.', "Couldn't save.") };
    return { ok: true, data: { saved: text, note: r.reason, footnote: r.reason ? undefined : savedFootnote(text) } };
  },
});
