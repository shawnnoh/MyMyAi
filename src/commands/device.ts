import { isEn, L } from '../i18n';
import * as Battery from 'expo-battery';
import { register } from '../registry/registry';
import { findSensorInfo, localInfo, SENSOR_INFO } from '../sensors/info';

register({
  name: 'battery_get',
  description: 'Reports battery level and charging state. Example: "how much battery is left?"',
  parameters: { type: 'object', properties: {}, required: [] },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: ['battery'],
  run: async () => {
    const level = await Battery.getBatteryLevelAsync();
    const state = await Battery.getBatteryStateAsync();
    const lowPower = await Battery.isLowPowerModeEnabledAsync();
    const charging = state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL;
    const percent = Math.round(level * 100);
    return {
      ok: true,
      reply: L(`배터리 ${percent}%${charging ? ', 충전 중이야' : '야'}.`, `Battery is at ${percent}%${charging ? ', charging' : ''}.`),
      data: { percent, charging, lowPowerMode: lowPower },
      card: {
        title: L('🔋 배터리', '🔋 Battery'),
        lines: [`${percent}%${charging ? L(' · 충전 중', ' · Charging') : ''}`, lowPower ? L('절전 모드 켜짐', 'Power saving on') : L('절전 모드 꺼짐', 'Power saving off')],
      },
    };
  },
});

register<{ sensor: string }>({
  name: 'sensor_info',
  description:
    'Gets reference text on what a sensor is and what it is used for. Examples: "what is a gyroscope?", "explain the magnetometer"',
  parameters: {
    type: 'object',
    properties: {
      sensor: { type: 'string', description: 'Sensor name in English or Korean. Example: gyroscope, accelerometer' },
    },
    required: ['sensor'],
  },
  permission: 'auto',
  platforms: ['android', 'ios'],
  sensors: [],
  run: async ({ sensor }) => {
    const info = findSensorInfo(sensor);
    if (!info) {
      return {
        ok: false,
        error: L(`"${sensor}" 설명 자료가 없어요. 있는 항목: ${SENSOR_INFO.map((s) => s.nameKo).join(', ')}`, `No info found for "${sensor}". Available: ${SENSOR_INFO.map((s) => s.nameEn).join(', ')}`),
      };
    }
    const li = localInfo(info, isEn());
    return {
      ok: true,
      data: { ...info },
      card: {
        title: `${info.nameKo} · ${info.nameEn}`,
        lines: [li.summary, `${L('단위', 'Unit')}: ${li.unit}`, li.analogy, `${L('이 앱에서', 'In this app')}: ${li.uses.join(', ')}`],
        note: info.derived ? L('여러 센서 값을 합쳐 계산한 값이에요', 'Calculated by combining several sensors') : li.confusedWith,
      },
    };
  },
});
