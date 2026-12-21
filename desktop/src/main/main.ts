// Electron 메인: 창을 띄우고, 화면(renderer)의 요청을 백엔드로 넘긴다.
import { app, BrowserWindow, dialog, ipcMain, Notification, session, shell } from 'electron';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ConfirmDetail } from '../../../src/registry/types';
import { Backend, type BackendEvent } from './backend';
import { ServerEngine } from './engine';

// 개발 때는 desktop/vendor/llama, 설치판은 resources/llama
const binDir = process.env.MYMYAI_BIN || (app.isPackaged ? join(process.resourcesPath, 'llama') : join(__dirname, '..', 'vendor', 'llama'));
if (!app.isPackaged && !process.env.MYMYAI_MODELS) {
  // 개발 때 받아 둔 모델(desktop/models)이 있으면 그걸 쓴다
  const dev = join(__dirname, '..', 'models');
  if (existsSync(dev)) process.env.MYMYAI_MODELS = dev;
}

// 화면 시험 때는 가속을 꺼야 캡처가 된다(원격·가상 화면에서 GPU 캡처가 실패함)
const TESTING = !app.isPackaged && !!process.env.MYMYAI_TEST;
if (TESTING) app.disableHardwareAcceleration();

let win: BrowserWindow | null = null;
const engine = new ServerEngine(binDir);
const pending = new Map<number, (ok: boolean) => void>();
let confirmSeq = 0;

const send = (ev: BackendEvent) => {
  if (ev.type === 'fired' && Notification.isSupported()) new Notification({ title: ev.title, body: ev.body }).show();
  win?.webContents.send('ev', ev);
};
const backend = new Backend(
  {
    send,
    // 확인 창은 화면에 띄우고 답을 기다린다(API 도구는 부를 때마다)
    confirm: (question: string, detail?: ConfirmDetail) =>
      new Promise<boolean>((resolve) => {
        if (!win) return resolve(false);
        const id = ++confirmSeq;
        pending.set(id, resolve);
        win.webContents.send('confirm', { id, question, detail });
        if (!TESTING) win.show();
      }),
  },
  engine,
);

// 첨부 칩에 보여줄 정보(이름·종류·크기)와 경로
const describe = (paths: string[]) => backend.describeFiles(paths).map((a) => ({ name: a.name, kind: a.kind, size: a.size, path: fileURLToPath(a.uri) }));

// 화면에서 부를 수 있는 것만 적는다
const api: Record<string, (...a: any[]) => unknown> = {
  state: () => backend.state(),
  send: (text: string, paths: string[]) => backend.send(text, backend.describeFiles(paths ?? [])),
  stop: () => backend.stop(),
  newChat: () => backend.newChat(),
  selectChat: (id: string) => backend.selectChat(id),
  updateChat: (id: string, title: string, instructions: string) => backend.updateChatSettings(id, title, instructions),
  clearChat: (id: string) => backend.clearChat(id),
  clearSummary: (id: string) => backend.clearSummary(id),
  removeChat: (id: string) => backend.removeChat(id),
  cancelWatch: (id: string) => backend.cancelWatch(id),
  models: () => backend.models(),
  loadModel: (id: string) => backend.loadModel(id),
  download: (id: string, what: 'model' | 'vision') => void backend.download(id, what),
  cancelDownload: (key: string) => backend.cancelDownload(key),
  deleteModel: (id: string, visionOnly: boolean) => backend.deleteModel(id, visionOnly),
  memory: () => backend.memory(),
  memorySetProfile: (k: any, v: string) => backend.memorySetProfile(k, v),
  memoryAdd: (t: string, type: 'rule' | 'fact') => backend.memoryAdd(t, type),
  memoryUpdate: (id: string, t: string) => backend.memoryUpdate(id, t),
  memorySetType: (id: string, type: 'rule' | 'fact') => backend.memorySetType(id, type),
  memoryDelete: (id: string) => backend.memoryDelete(id),
  memoryReset: (keep: boolean) => backend.memoryReset(keep),
  tools: () => backend.tools(),
  toolSet: (id: string, patch: any) => backend.toolSet(id, patch),
  toolReset: (id: string) => backend.toolReset(id),
  toolSetKey: (id: string, key: string) => backend.toolSetKey(id, key),
  settings: () => backend.settings(),
  setLang: (p: any) => backend.setLang(p),
  setUnits: (p: any) => backend.setUnits(p),
  configFiles: () => backend.configFiles(),
  configReset: (f: any) => backend.configReset(f),
  egress: () => backend.egress(),
  confirmAnswer: (id: number, ok: boolean) => {
    pending.get(id)?.(ok);
    pending.delete(id);
  },
  describeFiles: (paths: string[]) => describe(paths ?? []),
  // 첨부할 파일 고르기(파일 경로만 돌려준다. 내용은 보낼 때 읽는다)
  pickFiles: async () => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'] });
    return r.canceled ? [] : describe(r.filePaths);
  },
  // md 설정 내보내기: 저장할 곳을 고르게 한다
  configExport: async (file: any) => {
    const r = await dialog.showSaveDialog(win!, { defaultPath: `mymyai-${file}.md`, filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (r.canceled || !r.filePath) return { saved: false };
    writeFileSync(r.filePath, backend.configExport(file), 'utf8');
    return { saved: true, path: r.filePath };
  },
  configImport: async (file: any) => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Markdown', extensions: ['md', 'txt'] }] });
    if (r.canceled || !r.filePaths[0]) return { cancelled: true };
    return backend.configImport(file, readFileSync(r.filePaths[0], 'utf8'));
  },
};

async function createWindow() {
  win = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 720,
    minHeight: 520,
    backgroundColor: '#0f1115',
    title: 'MyMyAI',
    autoHideMenuBar: true,
    show: !TESTING,
    webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: TESTING },
  });
  // 화면은 앱 안의 파일만 연다. 링크는 새 창을 만들지 않고 기본 브라우저로 넘긴다
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => (win = null));
  await win.loadFile(join(__dirname, 'index.html'));
}

// 같은 데이터 폴더를 두 창이 같이 쓰지 않게 한 번만 띄운다
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(async () => {
    // 화면(renderer)은 밖으로 나가는 요청을 하지 못한다. 외부 통신은 백엔드의 Egress Gateway만 한다
    session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|devtools|data|blob):/.test(d.url) }));
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    ipcMain.handle('call', async (_e, name: string, args: unknown[]) => {
      const f = api[name];
      if (!f) throw new Error(`unknown call: ${name}`);
      return f(...(args ?? []));
    });
    await backend.init();
    await createWindow();
    void backend.autoLoad();
    // 개발용 화면 시험: MYMYAI_TEST에 적힌 스크립트가 창을 조작하고 화면을 찍는다(설치판에서는 동작하지 않음)
    if (TESTING) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const run = createRequire(__filename)(process.env.MYMYAI_TEST!) as (t: { win: BrowserWindow; shot: (file: string) => Promise<void>; js: (code: string) => Promise<unknown>; wait: (ms: number) => Promise<void> }) => Promise<void>;
      const w = win!;
      void run({
        win: w,
        shot: async (file) => writeFileSync(file, (await w.webContents.capturePage()).toPNG()),
        js: (code) => w.webContents.executeJavaScript(code, true),
        wait: (ms) => new Promise((r) => setTimeout(r, ms)),
      })
        .catch((e) => console.error('TEST FAIL', e))
        .finally(() => app.quit());
    }
  });
  let quitting = false;
  app.on('before-quit', (e) => {
    if (quitting) return;
    quitting = true;
    e.preventDefault();
    void backend.shutdown().finally(() => app.exit(0));
  });
  app.on('window-all-closed', () => app.quit());
}
