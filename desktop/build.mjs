// PC판 빌드: 폰 앱의 src/(에이전트 루프·프롬프트·도구·메모리)를 그대로 묶고,
// React Native·Expo 모듈만 PC용 대체 모듈(src/shims)로 바꾼다.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const shim = (f) => join(here, 'src/shims', f);

// PC용으로 따로 만든 대체 모듈
const SHIMS = {
  'react-native': shim('react-native.ts'),
  react: shim('react.ts'),
  'expo-sqlite': shim('expo-sqlite.ts'),
  'expo-file-system/legacy': shim('expo-file-system.ts'),
  'expo-localization': shim('expo-localization.ts'),
  'expo-device': shim('expo-device.ts'),
  'expo-sensors': shim('expo-sensors.ts'),
  'expo-location': shim('expo-location.ts'),
  'expo-modules-core': shim('expo-modules-core.ts'),
};
// PC에 없는 하드웨어 모듈: 불러도 아무 일도 안 하는 빈 모듈
const EMPTY = /^(expo-|react-native-|llama\.rn$)/;

const phoneModules = {
  name: 'phone-modules',
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (a) => {
      if (SHIMS[a.path]) return { path: SHIMS[a.path] };
      if (EMPTY.test(a.path)) return { path: a.path, namespace: 'empty' };
      return null;
    });
    b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: 'module.exports = require(' + JSON.stringify(shim('empty.cjs')) + ');', loader: 'js', resolveDir: here }));
  },
};

mkdirSync(join(here, 'dist'), { recursive: true });

if (!process.env.SMOKE_ONLY) await build({
  entryPoints: [join(here, 'src/main/main.ts')],
  outfile: join(here, 'dist/main.js'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  loader: { '.md': 'text' },
  plugins: [phoneModules],
  sourcemap: true,
  logLevel: 'info',
});
// 화면 없이 돌려 보는 시험용(Electron 없이 Node로)
await build({
  entryPoints: [join(here, 'src/main/smoke.ts')],
  outfile: join(here, 'dist/smoke.js'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  loader: { '.md': 'text' },
  plugins: [phoneModules],
  logLevel: 'warning',
});
if (process.env.SMOKE_ONLY) process.exit(0);
await build({
  entryPoints: [join(here, 'src/preload.ts')],
  outfile: join(here, 'dist/preload.js'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron'],
  logLevel: 'warning',
});
await build({
  entryPoints: [join(here, 'src/renderer/app.tsx')],
  outfile: join(here, 'dist/renderer.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  minify: true,
  logLevel: 'warning',
});
copyFileSync(join(here, 'src/renderer/index.html'), join(here, 'dist/index.html'));
copyFileSync(join(here, 'src/renderer/style.css'), join(here, 'dist/style.css'));
