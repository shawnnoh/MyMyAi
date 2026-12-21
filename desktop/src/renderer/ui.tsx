import { useEffect, useState, type ReactNode } from 'react';

// 화면 공통: 백엔드 부르기, 언어, 작은 부품
declare global {
  interface Window {
    mymy: {
      call: (name: string, ...args: unknown[]) => Promise<any>;
      on: (channel: 'ev' | 'confirm', cb: (data: any) => void) => () => void;
      pathOf: (file: File) => string;
    };
  }
}
export const call = (name: string, ...args: unknown[]) => window.mymy.call(name, ...args);

let lang = 'ko';
const langListeners = new Set<() => void>();
export const setUiLang = (l: string) => {
  lang = l;
  document.documentElement.lang = l;
  langListeners.forEach((f) => f());
};
export const L = (ko: string, en: string) => (lang === 'en' ? en : ko);
export function useLang() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    langListeners.add(f);
    return () => void langListeners.delete(f);
  }, []);
  return lang;
}

export function sizeText(bytes?: number) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)}KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)}MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)}GB`;
}

export function Modal({ title, onClose, children, wide, footer }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label={L('닫기', 'Close')}>✕</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

// 되돌릴 수 없는 일을 하기 전에 묻는 창
export function Ask({ title, text, yes, danger, onYes, onNo }: { title: string; text: string; yes: string; danger?: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <Modal title={title} onClose={onNo} footer={<><button onClick={onNo}>{L('취소', 'Cancel')}</button><button className={danger ? 'danger' : 'primary'} onClick={onYes}>{yes}</button></>}>
      <p className="pre">{text}</p>
    </Modal>
  );
}

// 그리기 결과(sketch_draw). 검사를 통과한 도형만 온다. 밖의 주소는 읽지 않는다
type Shape = any;
const fillOf = (sh: { fill?: string; stroke?: string }) => sh.fill ?? (sh.stroke ? 'none' : '#333');
export function Drawing({ drawing }: { drawing: { width: number; height: number; background?: string; shapes: Shape[] } }) {
  const { width, height, background, shapes } = drawing;
  return (
    <svg className="drawing" viewBox={`0 0 ${width} ${height}`} style={{ aspectRatio: `${width} / ${height}` }}>
      <rect x={0} y={0} width={width} height={height} fill={background ?? '#ffffff'} />
      {shapes.map((sh: Shape, i: number) => {
        const common = { key: i, opacity: sh.opacity, stroke: sh.stroke, strokeWidth: sh.strokeWidth ?? 1 };
        switch (sh.type) {
          case 'circle': return <circle {...common} cx={sh.cx} cy={sh.cy} r={sh.r} fill={fillOf(sh)} />;
          case 'ellipse': return <ellipse {...common} cx={sh.cx} cy={sh.cy} rx={sh.rx} ry={sh.ry} fill={fillOf(sh)} />;
          case 'rect': return <rect {...common} x={sh.x} y={sh.y} width={sh.w} height={sh.h} rx={sh.r} fill={fillOf(sh)} />;
          case 'line': return <line {...common} x1={sh.x1} y1={sh.y1} x2={sh.x2} y2={sh.y2} strokeLinecap="round" />;
          case 'polyline': return <polyline {...common} points={sh.points.map((p: number[]) => p.join(',')).join(' ')} fill={sh.fill ?? 'none'} stroke={sh.stroke ?? '#333'} strokeLinejoin="round" />;
          case 'polygon': return <polygon {...common} points={sh.points.map((p: number[]) => p.join(',')).join(' ')} fill={fillOf(sh)} strokeLinejoin="round" />;
          case 'path': return <path {...common} d={sh.d} fill={fillOf(sh)} />;
          case 'text': return <text key={i} x={sh.x} y={sh.y} fontSize={sh.size} fill={sh.fill ?? '#222'} textAnchor={sh.anchor ?? 'start'} opacity={sh.opacity}>{sh.text}</text>;
          case 'pixels': return <g key={i}>{sh.cells.map((p: any, j: number) => <rect key={j} x={sh.x + p.c * sh.cell} y={sh.y + p.r * sh.cell} width={sh.cell + 0.05} height={sh.cell + 0.05} fill={p.color} />)}</g>;
          default: return null;
        }
      })}
    </svg>
  );
}
