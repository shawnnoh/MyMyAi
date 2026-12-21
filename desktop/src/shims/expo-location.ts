// PC에는 GPS가 없다. 권한은 항상 "없음"으로 답해서 위치를 쓰는 코드가 스스로 물러나게 한다.
const denied = { granted: false, canAskAgain: false, status: 'denied' };
export const Accuracy = { Lowest: 1, Low: 2, Balanced: 3, High: 4, Highest: 5, BestForNavigation: 6 };
export const getForegroundPermissionsAsync = async () => denied;
export const requestForegroundPermissionsAsync = async () => denied;
export const hasServicesEnabledAsync = async () => false;
export const getLastKnownPositionAsync = async () => null;
export const getCurrentPositionAsync = async () => {
  throw new Error('No GPS on this PC.');
};
export const watchPositionAsync = async () => ({ remove() {} });
export type LocationObject = { coords: { latitude: number; longitude: number; accuracy: number | null; altitude: number | null; speed: number | null }; timestamp: number };
