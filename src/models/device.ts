import { L } from '../i18n';
import * as Device from 'expo-device';
import * as FileSystem from 'expo-file-system/legacy';

export interface DeviceSpec {
  modelName: string;
  totalRamGB: number;
  freeDiskGB: number;
}

const GB = 1024 ** 3;

export async function readDeviceSpec(): Promise<DeviceSpec> {
  const free = await FileSystem.getFreeDiskStorageAsync();
  return {
    modelName: Device.modelName ?? L('알 수 없는 기기', 'Unknown device'),
    // totalMemory는 표기 RAM보다 조금 작게 나온다(12GB 기기 → 약 11.x). 올림해서 비교한다.
    totalRamGB: Math.ceil((Device.totalMemory ?? 0) / GB),
    freeDiskGB: Math.floor((free / GB) * 10) / 10,
  };
}
