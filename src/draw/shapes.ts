import { L } from '../i18n';

// 그리기 명령의 도형 데이터. 모델은 SVG 원문이 아니라 이 도형 목록을 인자로 넘긴다(원칙 4).
// 여기서 모든 값을 검사·정리해서, 화면에는 검사를 통과한 도형만 그린다.
// 좌표계: 가로 width, 세로 height(기본 100×100). 왼쪽 위가 (0,0).

export type Shape =
  | { type: 'circle'; cx: number; cy: number; r: number; fill?: string; stroke?: string; strokeWidth?: number; opacity?: number }
  | { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number; fill?: string; stroke?: string; strokeWidth?: number; opacity?: number }
  | { type: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: string; stroke?: string; strokeWidth?: number; opacity?: number }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number; stroke?: string; strokeWidth?: number; opacity?: number }
  | { type: 'polyline' | 'polygon'; points: [number, number][]; fill?: string; stroke?: string; strokeWidth?: number; opacity?: number }
  | { type: 'path'; d: string; fill?: string; stroke?: string; strokeWidth?: number; opacity?: number }
  | { type: 'text'; x: number; y: number; text: string; size?: number; fill?: string; anchor?: 'start' | 'middle' | 'end'; opacity?: number }
  // 도트(픽셀) 그림: rows의 글자 하나가 칸 하나. palette가 글자→색. '.'과 공백은 빈칸
  | { type: 'pixels'; x: number; y: number; cell: number; cells: { c: number; r: number; color: string }[]; cols: number; rowsN: number };

export interface Drawing {
  width: number;
  height: number;
  background?: string;
  shapes: Shape[];
}

export const MAX_SHAPES = 80;
const MAX_POINTS = 200;
const MAX_PATH = 2000;
const MAX_TEXT = 40;
export const MAX_GRID = 32; // 도트 그림 최대 32×32

// 색: #rgb, #rrggbb, #rrggbbaa, 또는 영어 색 이름(red, skyblue …), none
const COLOR = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20}|none|transparent)$/;
// path: SVG 경로 명령 글자와 숫자만
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/;

const num = (v: unknown, lo: number, hi: number): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return Math.min(hi, Math.max(lo, n));
};
const color = (v: unknown) => (typeof v === 'string' && COLOR.test(v.trim()) ? v.trim() : undefined);

// 검사 결과: 그릴 수 있는 도형과 버린 개수
export function sanitizeDrawing(input: {
  width?: unknown;
  height?: unknown;
  background?: unknown;
  shapes?: unknown;
}): { drawing: Drawing; dropped: number } | { error: string } {
  const width = num(input.width ?? 100, 10, 400) ?? 100;
  const height = num(input.height ?? 100, 10, 400) ?? 100;
  const span = Math.max(width, height);
  const P = (v: unknown) => num(v, -span, span * 2); // 캔버스 밖으로 조금 나가는 건 허용
  const S = (v: unknown) => num(v, 0, span * 2); // 크기
  let raw = input.shapes;
  if (typeof raw === 'string') {
    // 모델이 배열을 문자열로 넘기는 경우
    try {
      raw = JSON.parse(raw);
    } catch {
      return { error: L('shapes는 도형 객체의 배열이어야 해요.', 'shapes must be an array of shape objects.') };
    }
  }
  if (!Array.isArray(raw) || raw.length === 0) return { error: L('shapes에 도형을 하나 이상 넣어야 해요.', 'shapes needs at least one shape.') };

  const shapes: Shape[] = [];
  let dropped = 0;
  for (const s of raw.slice(0, MAX_SHAPES)) {
    if (!s || typeof s !== 'object') {
      dropped++;
      continue;
    }
    const o = s as Record<string, unknown>;
    const style = {
      fill: color(o.fill),
      stroke: color(o.stroke),
      strokeWidth: o.strokeWidth !== undefined ? num(o.strokeWidth, 0, 20) ?? undefined : undefined,
      opacity: o.opacity !== undefined ? num(o.opacity, 0, 1) ?? undefined : undefined,
    };
    let out: Shape | null = null;
    switch (o.type) {
      case 'circle': {
        const cx = P(o.cx), cy = P(o.cy), r = S(o.r);
        if (cx !== null && cy !== null && r !== null) out = { type: 'circle', cx, cy, r, ...style };
        break;
      }
      case 'ellipse': {
        const cx = P(o.cx), cy = P(o.cy), rx = S(o.rx), ry = S(o.ry);
        if (cx !== null && cy !== null && rx !== null && ry !== null) out = { type: 'ellipse', cx, cy, rx, ry, ...style };
        break;
      }
      case 'rect': {
        const x = P(o.x), y = P(o.y), w = S(o.w ?? o.width), h = S(o.h ?? o.height);
        const r = o.r !== undefined ? S(o.r) ?? undefined : undefined;
        if (x !== null && y !== null && w !== null && h !== null) out = { type: 'rect', x, y, w, h, r, ...style };
        break;
      }
      case 'line': {
        const x1 = P(o.x1), y1 = P(o.y1), x2 = P(o.x2), y2 = P(o.y2);
        if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) out = { type: 'line', x1, y1, x2, y2, ...style, stroke: style.stroke ?? '#333' };
        break;
      }
      case 'polyline':
      case 'polygon': {
        const pts = Array.isArray(o.points) ? o.points.slice(0, MAX_POINTS) : [];
        const points: [number, number][] = [];
        for (const p of pts) {
          const x = Array.isArray(p) ? P(p[0]) : P((p as any)?.x);
          const y = Array.isArray(p) ? P(p[1]) : P((p as any)?.y);
          if (x !== null && y !== null) points.push([x, y]);
        }
        if (points.length >= 2) out = { type: o.type, points, ...style };
        break;
      }
      case 'path': {
        if (typeof o.d === 'string' && o.d.length <= MAX_PATH && PATH.test(o.d)) out = { type: 'path', d: o.d, ...style };
        break;
      }
      case 'pixels': {
        let rows = o.rows;
        if (typeof rows === 'string') rows = rows.split(/\r?\n|\|/);
        const pal = o.palette && typeof o.palette === 'object' ? (o.palette as Record<string, unknown>) : {};
        if (!Array.isArray(rows) || !rows.length) break;
        const lines = rows.slice(0, MAX_GRID).map((l) => (typeof l === 'string' ? [...l].slice(0, MAX_GRID) : []));
        const cols = Math.max(...lines.map((l) => l.length));
        if (!cols) break;
        const rowsN = lines.length;
        // 칸 크기를 안 주면 캔버스에 꽉 차게
        const fit = Math.min(width / cols, height / rowsN);
        const cell = num(o.cell ?? fit, 0.5, span) ?? fit;
        const cells: { c: number; r: number; color: string }[] = [];
        lines.forEach((l, r) =>
          l.forEach((ch, c) => {
            if (ch === '.' || ch === ' ' || ch === '_') return;
            const col = color(pal[ch]) ?? color(ch.length === 1 ? undefined : ch);
            if (col) cells.push({ c, r, color: col });
          }),
        );
        if (cells.length) {
          const x = P(o.x ?? (width - cols * cell) / 2) ?? 0;
          const y = P(o.y ?? (height - rowsN * cell) / 2) ?? 0;
          out = { type: 'pixels', x, y, cell, cells, cols, rowsN };
        }
        break;
      }
      case 'text': {
        const x = P(o.x), y = P(o.y);
        const text = typeof o.text === 'string' ? o.text.slice(0, MAX_TEXT) : null;
        const anchor = o.anchor === 'middle' || o.anchor === 'end' ? o.anchor : 'start';
        if (x !== null && y !== null && text) {
          out = { type: 'text', x, y, text, size: num(o.size ?? span / 12, 2, span / 2) ?? undefined, fill: style.fill, anchor, opacity: style.opacity };
        }
        break;
      }
    }
    if (out) shapes.push(out);
    else dropped++;
  }
  dropped += Math.max(0, raw.length - MAX_SHAPES);
  if (!shapes.length) return { error: L('그릴 수 있는 도형이 없어요. type과 좌표를 확인해 주세요.', 'No drawable shapes. Check type and coordinates.') };
  return { drawing: { width, height, background: color(input.background), shapes }, dropped };
}
