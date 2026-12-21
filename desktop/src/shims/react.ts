// 백엔드(화면 없는 쪽)에서 i18n.ts의 useLang이 불러오는 자리
export const useEffect = () => {};
export const useState = <T,>(v: T) => [v, () => {}] as const;
export default { useEffect, useState };
