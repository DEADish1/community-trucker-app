import React from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { palette as p } from '../theme/theme';

// Side elevation of a conventional sleeper and box trailer.
export function RigIllustration({ width = 132 }: { width?: number }) {
  return (
    <Svg width={width} height={width * 0.29} viewBox="0 0 244 70">
      <Path d="M2 65h240" stroke="#000" strokeWidth="3" />
      <Path d="M12 49H231V56H12Z" fill={p.stone} stroke={p.linen} />
      <Rect
        x="84"
        y="7"
        width="158"
        height="40"
        rx="2"
        fill={p.ivory}
        stroke={p.linen}
        strokeWidth="2"
      />
      {Array.from({ length: 12 }, (_, i) => (
        <Path key={i} d={`M${89 + i * 13} 9v34`} stroke={p.sand} strokeWidth=".8" />
      ))}
      <Path d="M86 44h155" stroke={p.rust} strokeWidth="2" strokeDasharray="9 7" />
      <Path
        d="M4 54V32L30 29L35 17L53 16L56 8Q57 6 74 6V48H48V55H4Z"
        fill={p.orange}
        stroke={p.ivory}
        strokeWidth="1.7"
      />
      <Path d="M5 38H32V42H5ZM32 44H73M56 10V47M61 11H71V39H61Z" fill={p.rust} stroke={p.rust} />
      <Path d="M34 30L37 20H50V30Z" fill={p.graphite} stroke={p.ivory} />
      <Path d="M4 33V50M30 31V47M54 4V48M78 10V46" stroke={p.linen} strokeWidth="3" />
      <Path
        d="M2 51H12V57H2ZM33 48H51V55H33ZM45 33H50"
        fill={p.stone}
        stroke={p.ivory}
        strokeWidth="2"
      />
      <Path d="M9 47Q20 29 31 47" fill={p.orange} stroke={p.ivory} strokeWidth="2" />
      {[20, 63, 83, 208, 228].map((x) => (
        <G key={x}>
          <Circle cx={x} cy="55" r="10" fill="#10100E" stroke={p.stone} />
          <Circle cx={x} cy="55" r="6" fill={p.stone} stroke={p.ivory} strokeWidth="1.6" />
          <Circle cx={x} cy="55" r="2.8" fill={p.linen} />
        </G>
      ))}
    </Svg>
  );
}
