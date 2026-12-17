import { L, isEn } from '../i18n';
import { register } from '../registry/registry';
import { addNote, savedFootnote, setProfile, withJosa, type ProfileKey } from '../memory/memory';

// 대화 중에 기억할 내용을 메모리에 넣는다. 저장한 내용은 설정 > 메모리에서 보고 고치고 지울 수 있다.
// 폰 안에만 저장되고 밖으로 나가지 않는다.

const FIELDS: ProfileKey[] = ['agent_name', 'user_name', 'tone'];

register<{ content: string; field?: ProfileKey; type?: 'rule' | 'fact' }>({
  name: 'memory_save',
  description:
    '앞으로 대화에서 계속 기억할 내용을 저장한다. 다음 경우에 호출해: 사용자가 "기억해"라고 할 때, 앞으로 지킬 방식을 정할 때(type=rule, 예: "앞으로 답은 짧게 해", "이모지 쓰지 마"), ' +
    '무언가를 정의하거나 알려줄 때(type=fact, 예: "회사는 판교 사무실이야", "내 차는 아이오닉5야"), 자신에 대해 오래 유지될 정보를 말할 때(type=fact). 이번 한 번만 해당하는 부탁은 저장하지 마. ' +
    'field를 주면 프로필을 바꾼다: user_name(사용자 이름, 예: "내 이름은 숀이야"), agent_name(너의 이름, 예: "앞으로 너를 자비스라고 부를게"), tone(말투, 예: "반말로 해"). ' +
    'content에는 짧은 한 문장으로 정리해서 쓴다. rule은 "답은 세 줄 이내로 한다"처럼, fact는 "회사 = 판교 사무실"처럼. 측정값은 저장하지 마.',
  parameters: {
    type: 'object',
    properties: {
      content: { type: 'string', description: '기억할 내용(짧은 한 문장) 또는 field의 새 값' },
      field: { type: 'string', enum: FIELDS, description: '프로필을 바꿀 때만. 일반 메모면 비운다' },
      type: { type: 'string', enum: ['rule', 'fact'], description: 'rule: 앞으로 지킬 지시, fact: 알고 있을 사실. 기본 fact' },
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
