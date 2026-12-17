import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import type { Drawing, Shape } from '../draw/shapes';
import { C } from './theme';

// 그리기 결과를 카드 안에 그린다. 검사를 통과한 도형만 들어온다(src/draw/shapes.ts).
// 외부 주소를 읽는 SvgUri·Image는 쓰지 않는다(밖으로 나가는 것 없음).

export function DrawingView({ drawing }: { drawing: Drawing }) {
  const { width, height, background, shapes } = drawing;
  return (
    <View style={[s.box, { aspectRatio: width / height }]}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`}>
        <Rect x={0} y={0} width={width} height={height} fill={background ?? '#ffffff'} />
        {shapes.map((sh, i) => (
          <ShapeView key={i} sh={sh} />
        ))}
      </Svg>
    </View>
  );
}

// 색을 하나도 안 주면 보이지 않으니 진한 회색으로 채운다
const fillOf = (sh: { fill?: string; stroke?: string }) => sh.fill ?? (sh.stroke ? 'none' : '#333');

function ShapeView({ sh }: { sh: Shape }) {
  switch (sh.type) {
    case 'circle':
      return <Circle cx={sh.cx} cy={sh.cy} r={sh.r} fill={fillOf(sh)} stroke={sh.stroke} strokeWidth={sh.strokeWidth ?? 1} opacity={sh.opacity} />;
    case 'ellipse':
      return <Ellipse cx={sh.cx} cy={sh.cy} rx={sh.rx} ry={sh.ry} fill={fillOf(sh)} stroke={sh.stroke} strokeWidth={sh.strokeWidth ?? 1} opacity={sh.opacity} />;
    case 'rect':
      return <Rect x={sh.x} y={sh.y} width={sh.w} height={sh.h} rx={sh.r} fill={fillOf(sh)} stroke={sh.stroke} strokeWidth={sh.strokeWidth ?? 1} opacity={sh.opacity} />;
    case 'line':
      return <Line x1={sh.x1} y1={sh.y1} x2={sh.x2} y2={sh.y2} stroke={sh.stroke} strokeWidth={sh.strokeWidth ?? 1} strokeLinecap="round" opacity={sh.opacity} />;
    case 'polyline':
      return <Polyline points={sh.points.map((p) => p.join(',')).join(' ')} fill={sh.fill ?? 'none'} stroke={sh.stroke ?? '#333'} strokeWidth={sh.strokeWidth ?? 1} strokeLinejoin="round" opacity={sh.opacity} />;
    case 'polygon':
      return <Polygon points={sh.points.map((p) => p.join(',')).join(' ')} fill={fillOf(sh)} stroke={sh.stroke} strokeWidth={sh.strokeWidth ?? 1} strokeLinejoin="round" opacity={sh.opacity} />;
    case 'path':
      return <Path d={sh.d} fill={fillOf(sh)} stroke={sh.stroke} strokeWidth={sh.strokeWidth ?? 1} opacity={sh.opacity} />;
    case 'text':
      return (
        <SvgText x={sh.x} y={sh.y} fontSize={sh.size} fill={sh.fill ?? '#222'} textAnchor={sh.anchor ?? 'start'} opacity={sh.opacity}>
          {sh.text}
        </SvgText>
      );
    case 'pixels':
      // 칸 사이 틈이 보이지 않도록 살짝 겹쳐 그린다
      return (
        <G>
          {sh.cells.map((p, i) => (
            <Rect key={i} x={sh.x + p.c * sh.cell} y={sh.y + p.r * sh.cell} width={sh.cell + 0.05} height={sh.cell + 0.05} fill={p.color} />
          ))}
        </G>
      );
  }
}

const s = StyleSheet.create({
  box: { width: '100%', borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: C.border, marginTop: 6, backgroundColor: '#fff' },
});
