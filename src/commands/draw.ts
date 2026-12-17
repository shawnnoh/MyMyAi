import { register } from '../registry/registry';
import { sanitizeDrawing, MAX_SHAPES } from '../draw/shapes';
import { L } from '../i18n';

// 그리기: 모델이 도형 목록을 넘기면 앱이 검사해서 대화창 카드에 그린다. SVG 원문이나 코드를 받지 않는다.
// 그림은 카드에 담겨 대화 기록(DB)에 저장되고 다시 켜도 보인다. 밖으로 나가는 것 없음.

register<{ title?: string; width?: number; height?: number; background?: string; shapes: unknown }>({
  name: 'sketch_draw',
  description:
    `간단한 벡터 그림을 그려 대화창에 보여준다. 사용자는 무엇을 그릴지만 말하고, 도형은 네가 정한다. 되묻지 말고 바로 그려(애매하면 네가 골라서). 도형 목록(shapes)으로 그린다. 좌표계는 기본 100×100, 왼쪽 위가 (0,0), 아래로 갈수록 y가 커짐. ` +
    `type: circle{cx,cy,r} ellipse{cx,cy,rx,ry} rect{x,y,w,h,r?} line{x1,y1,x2,y2} polyline/polygon{points:[[x,y],…]} path{d} text{x,y,text,size?,anchor?} pixels{rows:["..rr..",".rrrr."],palette:{"r":"red"},cell?,x?,y?}(도트 그림: 글자 하나가 한 칸, '.'은 빈칸, 최대 32×32, 위치·크기를 안 주면 캔버스 가운데에 꽉 차게). ` +
    `공통 스타일: fill, stroke(색: #rrggbb 또는 red 같은 영어 이름), strokeWidth, opacity. 뒤에 있는 도형이 위에 그려짐. 최대 ${MAX_SHAPES}개. ` +
    `고칠 때("해를 더 크게")는 앞 그림의 shapes를 고쳐서 전체를 다시 넘긴다. 예: "고양이 그려줘", "집 그림 그려줘", "간단한 순서도 그려줘", "도트로 하트 그려줘"→pixels`,
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string', description: '그림 제목(짧게)' },
      width: { type: 'number', minimum: 10, maximum: 400, description: '가로. 기본 100' },
      height: { type: 'number', minimum: 10, maximum: 400, description: '세로. 기본 100' },
      background: { type: 'string', description: '배경색. 기본 흰색' },
      shapes: {
        type: 'array',
        description: '도형 목록. 예: [{"type":"circle","cx":50,"cy":50,"r":30,"fill":"gold"}]',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'path', 'text'] },
          },
          required: ['type'],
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
        note: '그림이 대화창에 표시됨. 그림 내용을 다시 설명하지 말고 짧게 한 줄만 말할 것. 고쳐 달라면 shapes를 고쳐서 다시 호출',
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
