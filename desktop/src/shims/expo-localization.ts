// expo-localization 자리: PC의 지역 설정에서 언어·단위를 읽는다(네트워크 없음)
const IMPERIAL = new Set(['US', 'LR', 'MM']);
const FAHRENHEIT = new Set(['US', 'BS', 'BZ', 'KY', 'PW', 'LR']);
function locale() {
  const tag = process.env.MYMYAI_LOCALE || Intl.DateTimeFormat().resolvedOptions().locale || 'en-US';
  try {
    const l = new Intl.Locale(tag).maximize();
    return { tag, lang: l.language, region: l.region ?? 'US' };
  } catch {
    return { tag: 'en-US', lang: 'en', region: 'US' };
  }
}
export function getLocales() {
  const { tag, lang, region } = locale();
  return [{ languageTag: tag, languageCode: lang, regionCode: region, measurementSystem: IMPERIAL.has(region) ? 'us' : 'metric', temperatureUnit: FAHRENHEIT.has(region) ? 'fahrenheit' : 'celsius' }];
}
export function getCalendars() {
  return [{ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, uses24hourClock: true }];
}
