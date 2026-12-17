import type { Drawing } from './shapes';

// 모델이 끝내 도형을 만들지 못했을 때 쓰는 기본 그림. 요청 낱말로 고르고, 없으면 웃는 얼굴.
// "그려줘"라고 했는데 아무것도 안 나오는 것보다 단순한 그림이라도 보여주는 게 낫다(Shawn, 2026-12-16).

type Preset = { ko: string; en: string; match: RegExp; drawing: Drawing };

const W = 100;
const H = 100;

const PRESETS: Preset[] = [
  {
    ko: '하트',
    en: 'heart',
    match: /(하트|\bheart\b|\blove\b)/i,
    drawing: {
      width: W,
      height: H,
      shapes: [
        {
          type: 'pixels',
          x: 8,
          y: 14,
          cell: 12,
          cols: 7,
          rowsN: 6,
          cells: ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'].flatMap((row, r) =>
            [...row].flatMap((ch, c) => (ch === 'r' ? [{ c, r, color: '#e53935' }] : [])),
          ),
        },
      ],
    },
  },
  {
    ko: '집',
    en: 'house',
    match: /(집(?!중|에서)|\bhouse\b|\bhome\b)/i,
    drawing: {
      width: W,
      height: H,
      background: '#e3f2fd',
      shapes: [
        { type: 'rect', x: 0, y: 80, w: 100, h: 20, fill: '#81c784' },
        { type: 'rect', x: 22, y: 45, w: 56, h: 40, fill: '#ffcc80', stroke: '#8d6e63', strokeWidth: 1 },
        { type: 'polygon', points: [[16, 47], [50, 18], [84, 47]], fill: '#c62828' },
        { type: 'rect', x: 44, y: 62, w: 12, h: 23, fill: '#6d4c41' },
        { type: 'rect', x: 28, y: 53, w: 11, h: 11, fill: '#bbdefb', stroke: '#8d6e63' },
        { type: 'rect', x: 61, y: 53, w: 11, h: 11, fill: '#bbdefb', stroke: '#8d6e63' },
        { type: 'circle', cx: 85, cy: 14, r: 8, fill: '#fdd835' },
      ],
    },
  },
  {
    ko: '별',
    en: 'star',
    match: /((^|\s)별|별 ?모양|\bstar\b)/i,
    drawing: {
      width: W,
      height: H,
      background: '#1a237e',
      shapes: [
        { type: 'polygon', points: [[50, 10], [61, 38], [91, 38], [67, 56], [76, 86], [50, 68], [24, 86], [33, 56], [9, 38], [39, 38]], fill: '#ffd54f' },
      ],
    },
  },
  {
    ko: '해',
    en: 'sun',
    match: /(태양|해님|(^|\s)해(\s|$|를|랑)|\bsun\b)/i,
    drawing: {
      width: W,
      height: H,
      background: '#e1f5fe',
      shapes: [
        ...Array.from({ length: 12 }, (_, i) => {
          const a = (i * Math.PI) / 6;
          return { type: 'line' as const, x1: 50 + Math.cos(a) * 26, y1: 50 + Math.sin(a) * 26, x2: 50 + Math.cos(a) * 40, y2: 50 + Math.sin(a) * 40, stroke: '#ffb300', strokeWidth: 3 };
        }),
        { type: 'circle', cx: 50, cy: 50, r: 20, fill: '#fdd835' },
      ],
    },
  },
  {
    ko: '나무',
    en: 'tree',
    match: /(나무|\btree\b)/i,
    drawing: {
      width: W,
      height: H,
      background: '#e8f5e9',
      shapes: [
        { type: 'rect', x: 44, y: 60, w: 12, h: 32, fill: '#795548' },
        { type: 'circle', cx: 50, cy: 40, r: 24, fill: '#43a047' },
        { type: 'circle', cx: 34, cy: 50, r: 14, fill: '#388e3c' },
        { type: 'circle', cx: 66, cy: 50, r: 14, fill: '#388e3c' },
      ],
    },
  },
  {
    ko: '꽃',
    en: 'flower',
    match: /(꽃|\bflower\b)/i,
    drawing: {
      width: W,
      height: H,
      shapes: [
        { type: 'line', x1: 50, y1: 50, x2: 50, y2: 95, stroke: '#388e3c', strokeWidth: 3 },
        { type: 'ellipse', cx: 62, cy: 78, rx: 10, ry: 4, fill: '#66bb6a' },
        ...Array.from({ length: 6 }, (_, i) => {
          const a = (i * Math.PI) / 3;
          return { type: 'circle' as const, cx: 50 + Math.cos(a) * 14, cy: 38 + Math.sin(a) * 14, r: 10, fill: '#f48fb1' };
        }),
        { type: 'circle', cx: 50, cy: 38, r: 8, fill: '#fdd835' },
      ],
    },
  },
  {
    ko: '손',
    en: 'hand',
    match: /((^|\s)손(?!님|해)|\bhands?\b)/i,
    drawing: {
      width: W,
      height: H,
      shapes: [
        { type: 'rect', x: 30, y: 48, w: 40, h: 38, r: 12, fill: '#ffcc80', stroke: '#c58a4a', strokeWidth: 1.5 },
        { type: 'rect', x: 31, y: 22, w: 9, h: 34, r: 4.5, fill: '#ffcc80', stroke: '#c58a4a', strokeWidth: 1.5 },
        { type: 'rect', x: 41, y: 14, w: 9, h: 40, r: 4.5, fill: '#ffcc80', stroke: '#c58a4a', strokeWidth: 1.5 },
        { type: 'rect', x: 51, y: 16, w: 9, h: 38, r: 4.5, fill: '#ffcc80', stroke: '#c58a4a', strokeWidth: 1.5 },
        { type: 'rect', x: 61, y: 26, w: 8, h: 30, r: 4, fill: '#ffcc80', stroke: '#c58a4a', strokeWidth: 1.5 },
        { type: 'polygon', points: [[30, 62], [14, 46], [19, 41], [34, 54]], fill: '#ffcc80', stroke: '#c58a4a', strokeWidth: 1.5 },
      ],
    },
  },
  {
    ko: '고양이',
    en: 'cat',
    match: /(고양이|냥이|야옹|\bcats?\b|\bkitty\b)/i,
    drawing: {
      width: W,
      height: H,
      shapes: [
        { type: 'polygon', points: [[24, 40], [30, 14], [44, 32]], fill: '#9e9e9e' },
        { type: 'polygon', points: [[76, 40], [70, 14], [56, 32]], fill: '#9e9e9e' },
        { type: 'circle', cx: 50, cy: 52, r: 30, fill: '#9e9e9e' },
        { type: 'circle', cx: 39, cy: 47, r: 4, fill: '#212121' },
        { type: 'circle', cx: 61, cy: 47, r: 4, fill: '#212121' },
        { type: 'polygon', points: [[46, 57], [54, 57], [50, 62]], fill: '#f48fb1' },
        { type: 'line', x1: 30, y1: 60, x2: 12, y2: 56, stroke: '#424242' },
        { type: 'line', x1: 30, y1: 64, x2: 12, y2: 66, stroke: '#424242' },
        { type: 'line', x1: 70, y1: 60, x2: 88, y2: 56, stroke: '#424242' },
        { type: 'line', x1: 70, y1: 64, x2: 88, y2: 66, stroke: '#424242' },
      ],
    },
  },
];

const SMILEY: Preset = {
  ko: '웃는 얼굴',
  en: 'smiley',
  match: /(웃는|얼굴|스마일|\bsmile|\bface\b)/i,
  drawing: {
    width: W,
    height: H,
    shapes: [
      { type: 'circle', cx: 50, cy: 50, r: 40, fill: '#fdd835', stroke: '#f9a825', strokeWidth: 2 },
      { type: 'circle', cx: 36, cy: 40, r: 5, fill: '#212121' },
      { type: 'circle', cx: 64, cy: 40, r: 5, fill: '#212121' },
      { type: 'path', d: 'M30 58 Q50 78 70 58', stroke: '#212121', strokeWidth: 3 },
    ],
  },
};

export function presetFor(text: string): { name: { ko: string; en: string }; drawing: Drawing } {
  const p = PRESETS.find((x) => x.match.test(text)) ?? SMILEY;
  return { name: { ko: p.ko, en: p.en }, drawing: p.drawing };
}

// 그려 달라는 요청인지. "그리워"(보고 싶다), "그림자", "그려진"은 빼고 본다
export const DRAW_REQUEST = /(그려(?!진|져|있)|그림(?!자|책)|그리기|낙서|스케치|도트로|픽셀|\bdraw\b|\bsketch\b|doodle)/i;
// 그려 달라는 게 아니라 그림에 대해 묻는 말(사진 속 그림 등)
const DRAW_ABOUT = /(그려진|그려져|무슨 ?그림|그림.{0,6}(뭐|무엇|설명|해석|보여))/;
export const isDrawRequest = (text: string) => DRAW_REQUEST.test(text) && !DRAW_ABOUT.test(text);
