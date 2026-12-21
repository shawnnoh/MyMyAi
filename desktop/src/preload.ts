import { contextBridge, ipcRenderer, webUtils } from 'electron';

// 화면에 열어 주는 통로: 정해진 이름으로 부르기, 이벤트 받기, 끌어다 놓은 파일의 경로 알기
contextBridge.exposeInMainWorld('mymy', {
  call: (name: string, ...args: unknown[]) => ipcRenderer.invoke('call', name, args),
  on: (channel: 'ev' | 'confirm', cb: (data: unknown) => void) => {
    const h = (_e: unknown, data: unknown) => cb(data);
    ipcRenderer.on(channel, h);
    return () => ipcRenderer.removeListener(channel, h);
  },
  pathOf: (file: File) => webUtils.getPathForFile(file),
});
