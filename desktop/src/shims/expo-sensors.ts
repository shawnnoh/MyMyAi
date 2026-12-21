// PC에는 폰 센서가 없다. 있는지 물으면 없다고 답하고, 구독은 아무 일도 하지 않는다.
const none = {
  isAvailableAsync: async () => false,
  addListener: () => ({ remove() {} }),
  removeAllListeners: () => {},
  setUpdateInterval: () => {},
  getPermissionsAsync: async () => ({ granted: false, canAskAgain: false, status: 'denied' }),
  requestPermissionsAsync: async () => ({ granted: false, canAskAgain: false, status: 'denied' }),
  getStepCountAsync: async () => ({ steps: 0 }),
  watchStepCount: () => ({ remove() {} }),
};
export const Accelerometer = none;
export const Barometer = none;
export const DeviceMotion = none;
export const Gyroscope = none;
export const LightSensor = none;
export const Magnetometer = none;
export const Pedometer = none;
