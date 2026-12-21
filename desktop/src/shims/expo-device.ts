import * as os from 'node:os';
export const deviceName = os.hostname();
export const modelName = `${os.type()} PC`;
export const totalMemory = os.totalmem();
export const osName = os.type();
export const osVersion = os.release();
