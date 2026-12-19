import { getLocales } from 'expo-localization';
import { kvGet, kvSet } from '../store/db';
import { setting } from '../config/config';

// 앱 언어(설정 > 기본 > 언어). 지금은 한국어·영어만.
// 기본은 '폰 설정 따름': 폰 언어가 한국어면 한국어, 그 밖에는 영어.
// 지금 반영되는 곳: AI 답의 언어. 화면 문구 번역은 아직이다(대부분 한국어).

export type Lang = 'ko' | 'en';
export type LangPref = 'system' | Lang;

const KEY = 'lang.v1';
// 처음 값은 src/config/settings.md의 language(auto = 폰 언어)
function defaultPref(): LangPref {
  const v = setting('language', 'auto');
  return v === 'ko' || v === 'en' ? v : 'system';
}
let pref: LangPref = defaultPref();
let lang: Lang = resolve(pref);
const listeners = new Set<(l: Lang) => void>();

export function systemLang(): Lang {
  try {
    return getLocales()[0]?.languageCode === 'ko' ? 'ko' : 'en';
  } catch {
    return 'en';
  }
}

function resolve(p: LangPref): Lang {
  return p === 'system' ? systemLang() : p;
}

export async function loadLang() {
  try {
    const raw = await kvGet(KEY);
    pref = defaultPref(); // 가져온 settings.md가 있으면 그 기본값부터
    if (raw === 'system' || raw === 'ko' || raw === 'en') pref = raw;
  } catch {
    // 기본값 유지
  }
  lang = resolve(pref);
}

export const getLang = () => lang;
export const getLangPref = () => pref;

export function refreshLang() {
  lang = resolve(pref);
  listeners.forEach((f) => f(lang));
}

export async function setLangPref(p: LangPref) {
  pref = p;
  await kvSet(KEY, p);
  refreshLang();
}

export function onLangChange(f: (l: Lang) => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
