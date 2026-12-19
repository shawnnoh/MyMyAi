import { L, isEn } from '../i18n';
import { register } from '../registry/registry';

// 앱 안 카메라를 띄운다. 사용자가 직접 찍어야 하고, 찍은 사진은 입력창에 첨부된다.
// 모델이 사진을 몰래 찍을 수는 없다.
register({
  name: 'camera_open',
  description:
    'Opens the in-app camera. When the user presses the shutter, the photo is attached to the input box and sent with their next question. Use it when you need to see something in front of the user to answer. It cannot take screenshots. Examples: "open the camera", "can you look at this?", "take a photo"',
  parameters: { type: 'object', properties: {}, required: [] },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['camera'],
  run: async (_args, ctx) => {
    if (!ctx.openCamera) return { ok: false, error: L('지금은 카메라를 열 수 없어요.', "Can't open the camera right now.") };
    ctx.openCamera();
    return { ok: true, reply: L('카메라 켰어. 찍어서 보내주면 볼게.', 'Camera is open. Take a photo and send it.'), data: { opened: 'camera', note: 'When the user takes a photo it is attached to the next message. You cannot see it now; just ask them to take it and send it' } };
  },
});
