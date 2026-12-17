import { L, isEn } from '../i18n';
import { register } from '../registry/registry';

// 앱 안 카메라를 띄운다. 사용자가 직접 찍어야 하고, 찍은 사진은 입력창에 첨부된다.
// 모델이 사진을 몰래 찍을 수는 없다.
register({
  name: 'camera_open',
  description:
    '앱 안 카메라를 띄운다. 사용자가 셔터를 누르면 사진이 입력창에 첨부되고, 그다음 질문과 함께 보낸다. 눈앞의 무언가를 봐야 답할 수 있을 때 쓴다. 예: "카메라 켜줘", "이거 뭔지 볼래?", "사진 찍어줘"',
  parameters: { type: 'object', properties: {}, required: [] },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['camera'],
  run: async (_args, ctx) => {
    if (!ctx.openCamera) return { ok: false, error: L('지금은 카메라를 열 수 없어요.', "Can't open the camera right now.") };
    ctx.openCamera();
    return { ok: true, reply: L('카메라 켰어. 찍어서 보내주면 볼게.', 'Camera is open. Take a photo and send it.'), data: { opened: 'camera', note: '사용자가 찍으면 다음 메시지에 사진이 첨부됨. 지금은 사진을 볼 수 없으니 찍어서 보내 달라고만 말할 것' } };
  },
});
