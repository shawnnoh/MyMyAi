import { register } from '../registry/registry';
import { sanitizeDrawing, MAX_SHAPES } from '../draw/shapes';
import { L } from '../i18n';

// 그리기: 모델이 도형 목록을 넘기면 앱이 검사해서 대화창 카드에 그린다. SVG 원문이나 코드를 받지 않는다.
// 그림은 카드에 담겨 대화 기록(DB)에 저장되고 다시 켜도 보인다. 밖으로 나가는 것 없음.

register<{ title?: string; width?: number; height?: number; background?: string; shapes: unknown }>({
  name: 'sketch_draw',
  description:
    `Draws a simple vector picture and shows it in the chat. The user only says what to draw; you choose the shapes. Do not ask back, just draw (pick something yourself if it is vague). Draw with a list of shapes. Canvas is 100x100 by default, (0,0) is top left, y grows downward. ` +
    `type: circle{cx,cy,r} ellipse{cx,cy,rx,ry} rect{x,y,w,h,r?} line{x1,y1,x2,y2} polyline/polygon{points:[[x,y],…]} path{d} text{x,y,text,size?,anchor?} pixels{rows:["..rr..",".rrrr."],palette:{"r":"red"},cell?,x?,y?}(pixel art: one character per cell, '.' is empty, up to 32x32, fills the canvas center if no position or size). ` +
    `Common style: fill, stroke (color: #rrggbb or an English name like red), strokeWidth, opacity. Later shapes are drawn on top. At most ${MAX_SHAPES} shapes. ` +
    `To change a drawing ("make the sun bigger"), edit the previous shapes and send them all again. Examples: "draw a cat", "draw a house", "draw a simple flowchart", "pixel or dot art heart (도트)" -> pixels`,
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Short title' },
      width: { type: 'number', minimum: 10, maximum: 400, description: 'Width. Default 100' },
      height: { type: 'number', minimum: 10, maximum: 400, description: 'Height. Default 100' },
      background: { type: 'string', description: 'Background color. Default white' },
      shapes: {
        type: 'array',
        description: 'List of shapes. Example: [{"type":"circle","cx":50,"cy":50,"r":30,"fill":"gold"}]',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'path', 'text'] },
          },
          required: ['type'],
          additionalProperties: true, // 없으면 llama.cpp 문법이 type 말고는 못 쓰게 막는다(하네스 Q4_0)(하네스 Q4_0)
        },
      },
    },
    required: ['shapes'],
  },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: [],
  run: async ({ title, width, height, background, shapes }) => {
    const r = sanitizeDrawing({ width, height, background, shapes });
    if ('error' in r) return { ok: false, error: r.error };
    const t = (title ?? '').trim().slice(0, 40);
    return {
      ok: true,
      reply: L(`${t ? `${t} ` : ''}그려봤어. 고칠 데 있으면 말해줘.`, `Here's ${t ? `a ${t}` : 'the drawing'}. Tell me if you want changes.`),
      data: {
        drawn: r.drawing.shapes.length,
        dropped: r.dropped || undefined,
        note: 'The drawing is shown in the chat. Do not describe it again; reply in one short line. If asked to change it, call again with fixed shapes',
      },
      card: {
        title: `🎨 ${t || L('그림', 'Drawing')}`,
        lines: [],
        note: r.dropped ? L(`잘못된 도형 ${r.dropped}개는 빼고 그렸어요`, `Skipped ${r.dropped} invalid shapes`) : undefined,
        drawing: r.drawing,
      },
    };
  },
});
