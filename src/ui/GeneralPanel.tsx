import React, { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { distanceText, getUnitPrefs, getUnits, refreshUnits, setUnitPrefs, systemUnits, tempText, type UnitPrefs } from '../settings/units';
import { getLangPref, refreshLang, setLangPref, systemLang, type LangPref } from '../settings/language';
import { L, useLang } from '../i18n';
import { C } from './theme';
import { ConfigFilesCard } from './ConfigFilesCard';
import { appName, SLOGAN } from '../brand';

// 정보·오픈소스 라이선스(NOTICE 내용과 쓰는 라이브러리). Apache 2.0 4(d)에 따라 앱 안에서 읽을 수 있어야 한다.
// 라이브러리 라이선스는 node_modules의 package.json·LICENSE 파일로 확인(2026-12-17). 의존성을 추가하면 여기도 고친다.
const LIBS: [string, string][] = [
  ['React Native, React', 'MIT'],
  ['Expo (expo, expo-audio, expo-battery, expo-calendar, expo-camera, expo-device, expo-document-picker, expo-file-system, expo-image-manipulator, expo-image-picker, expo-localization, expo-location, expo-sensors, expo-sqlite, expo-status-bar)', 'MIT'],
  ['llama.rn (llama.cpp)', 'MIT'],
  ['react-native-svg', 'MIT'],
  ['react-native-safe-area-context', 'MIT'],
  ['react-native-nfc-manager', 'MIT'],
  ['react-native-ble-plx', 'MIT (package.json) / Apache-2.0 (LICENSE)'],
];

// 설정 > 기본: 앱 전체에 쓰는 설정. 언어와 단위(길이·온도)
// 기본값은 "폰 설정 따름"(Android 설정 > 일반 > 지역 설정의 단위)이고, 직접 고를 수도 있다.

const langOptions = (): { v: LangPref; label: string }[] => [
  { v: 'system', label: L('폰 설정 따름 (한국어면 한국어, 아니면 영어)', 'Follow phone setting (Korean if the phone is Korean, otherwise English)') },
  { v: 'en', label: 'English' },
  { v: 'ko', label: '한국어' },
];
const lengthOptions = (): { v: UnitPrefs['length']; label: string }[] => [
  { v: 'system', label: L('폰 설정 따름', 'Follow phone setting') },
  { v: 'metric', label: L('미터법 (m, km)', 'Metric (m, km)') },
  { v: 'imperial', label: L('야드파운드법 (ft, mi)', 'Imperial (ft, mi)') },
];
const tempOptions = (): { v: UnitPrefs['temp']; label: string }[] => [
  { v: 'system', label: L('폰 설정 따름', 'Follow phone setting') },
  { v: 'C', label: L('섭씨 (°C)', 'Celsius (°C)') },
  { v: 'F', label: L('화씨 (°F)', 'Fahrenheit (°F)') },
];

export function GeneralPanel() {
  useLang();
  const [prefs, setPrefs] = useState(getUnitPrefs());
  const [langPref, setLangState] = useState(getLangPref());
  const [, tick] = useState(0);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        refreshUnits();
        refreshLang();
        tick((n) => n + 1);
      }
    });
    return () => sub.remove();
  }, []);

  const pick = async (patch: Partial<UnitPrefs>) => {
    setPrefs({ ...prefs, ...patch });
    await setUnitPrefs(patch);
  };

  const sys = systemUnits();
  const u = getUnits();

  return (
    <View style={s.root}>
      <View style={s.card}>
        <Text style={s.title}>언어 · Language</Text>
        {langOptions().map((o) => (
          <Option
            key={o.v}
            label={o.label}
            on={langPref === o.v}
            onPress={() => {
              setLangState(o.v);
              void setLangPref(o.v);
            }}
          />
        ))}
        <Text style={s.sub}>
          {L('지금 폰 언어', 'Phone language now')}: {systemLang() === 'ko' ? L('한국어', 'Korean') : L('한국어 아님 → 영어', 'Not Korean → English')} · {L('AI 답과 화면 글자가 이 언어로 나와요. 바로 실행 명령은 한국어 문장만 알아들어요.', 'AI answers and screen text use this language. Quick commands only understand Korean phrases for now.')}
        </Text>
      </View>

      <View style={s.card}>
        <Text style={s.title}>{L('길이 단위', 'Length unit')}</Text>
        {lengthOptions().map((o) => (
          <Option key={o.v} label={o.label} on={prefs.length === o.v} onPress={() => pick({ length: o.v })} />
        ))}
        <Text style={s.sub}>
          {L('지금 폰 설정', 'Phone setting now')}: {sys.length === 'imperial' ? L('야드파운드법', 'Imperial') : L('미터법', 'Metric')} · {L('예', 'e.g.')}: {distanceText(1500)}, {distanceText(120)}
        </Text>
      </View>

      <View style={s.card}>
        <Text style={s.title}>{L('온도 단위', 'Temperature unit')}</Text>
        {tempOptions().map((o) => (
          <Option key={o.v} label={o.label} on={prefs.temp === o.v} onPress={() => pick({ temp: o.v })} />
        ))}
        <Text style={s.sub}>
          {L('지금 폰 설정', 'Phone setting now')}: {sys.temp === 'F' ? L('화씨', 'Fahrenheit') : L('섭씨', 'Celsius')} · {L('예', 'e.g.')}: {tempText(25)}
        </Text>
      </View>

      <ConfigFilesCard />
      <AboutCard />

      <Text style={s.footnote}>
        {L('거리·높이·속도는 앱 화면과 AI 답에 이 단위로 나와요', 'Distance, height and speed appear in these units on screen and in AI answers')} ({L('지금', 'now')}: {u.length === 'imperial' ? 'ft·mi·mph' : 'm·km·km/h'},{' '}
        {u.temp === 'F' ? '°F' : '°C'}). {L('온도를 재는 센서는 없어서, 온도 단위는 AI가 답할 때 쓰는 단위예요. 알림 조건은 안에서 미터법으로 저장돼요.', "There's no temperature sensor, so the temperature unit only applies to AI answers. Alert conditions are stored internally in metric.")}
      </Text>
    </View>
  );
}

function AboutCard() {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.card}>
      <Text style={s.title}>{L('정보 · 오픈소스 라이선스', 'About · Open source licenses')}</Text>
      <Text style={s.body}>{appName()}</Text>
      <Text style={s.sub}>{SLOGAN}</Text>
      <Text style={s.sub}>Copyright 2026 Shawn · github.com/shawnnoh/MyMyAi</Text>
      <Text style={s.sub}>{L('앱 코드: Apache License 2.0', 'App code: Apache License 2.0')}</Text>
      <Pressable onPress={() => setOpen(!open)} hitSlop={6}>
        <Text style={s.link}>{open ? L('접기', 'Hide') : L('라이선스·출처 자세히', 'Licenses and credits')}</Text>
      </Pressable>
      {open && (
        <View style={{ gap: 8, marginTop: 4 }}>
          <Text style={s.sub}>
            {L(
              '이 앱을 고쳐서 배포하면 Apache 2.0에 따라 라이선스 사본과 NOTICE(원저작자·저장소 주소)를 함께 넣어야 해요. 전문: apache.org/licenses/LICENSE-2.0',
              'If you redistribute this app or a modified version, Apache 2.0 requires including a copy of the license and the NOTICE (original author and repository). Full text: apache.org/licenses/LICENSE-2.0',
            )}
          </Text>
          <Text style={s.head}>{L('앱에 들어 있는 데이터', 'Bundled data')}</Text>
          <Text style={s.sub}>• {L('자기 편각: NOAA NCEI World Magnetic Model 2025 (미국 공공 저작물)', 'Magnetic declination: NOAA NCEI World Magnetic Model 2025 (US public domain)')}</Text>
          <Text style={s.head}>{L('모델 (설치 후 받음)', 'Model (downloaded after install)')}</Text>
          <Text style={s.sub}>• Gemma 4 (Google) · Apache-2.0 · {L('Gemma는 Google의 상표예요', 'Gemma is a trademark of Google')}</Text>
          <Text style={s.head}>{L('라이브러리', 'Libraries')}</Text>
          {LIBS.map(([name, lic]) => (
            <Text key={name} style={s.sub}>
              • {name} · {lic}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

function Option({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable style={s.option} onPress={onPress} hitSlop={4}>
      <View style={[s.radio, on && s.radioOn]}>{on && <View style={s.dot} />}</View>
      <Text style={[s.optLabel, on && { color: C.text, fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { gap: 16 },
  card: { backgroundColor: C.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border, gap: 6 },
  title: { color: C.text, fontSize: 16, fontWeight: '600', marginBottom: 4 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: C.sub, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: C.accent },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.accent },
  optLabel: { color: C.sub, fontSize: 15 },
  sub: { color: C.sub, fontSize: 13, lineHeight: 18, marginTop: 4 },
  footnote: { color: C.sub, fontSize: 12, lineHeight: 18 },
  body: { color: C.text, fontSize: 15 },
  head: { color: C.text, fontSize: 13, fontWeight: '600', marginTop: 4 },
  link: { color: C.accent, fontSize: 14, marginTop: 6 },
});
