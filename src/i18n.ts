import { useEffect, useState } from 'react';
import { getLang, onLangChange, type Lang } from './settings/language';

// 화면 문구 번역(한국어·영어). 키 파일 없이 문구 옆에 두 언어를 같이 적는다: L('켜짐', 'On')
// - 렌더 중이나 함수 안에서 부른다. 모듈 최상단 상수에서 부르면 앱 시작 때 언어로 굳으니,
//   그런 표는 함수로 바꾸거나 [ko, en] 쌍으로 두고 쓸 때 L로 고른다.
// - LLM만 읽는 문구(도구 설명, 시스템 프롬프트, 결과 data의 note)는 번역하지 않는다. 모델이 한국어를 이해하고,
//   답 언어는 시스템 프롬프트의 언어 설정으로 정한다.

export const L = (ko: string, en: string) => (getLang() === 'en' ? en : ko);
export const isEn = () => getLang() === 'en';

// 언어를 바꾸면 다시 그리게 하는 훅. 화면 최상위 컴포넌트에서 한 번 부르면 자식도 같이 다시 그려진다
export function useLang(): Lang {
  const [lang, setLang] = useState(getLang());
  useEffect(() => onLangChange(setLang), []);
  return lang;
}
