# 나만의AI (MyMyAi)

사양에 맞는 Gemma 4를 받아 폰 안에서 돌아가는 챗봇. 대화로 폰의 하드웨어를 쓸 수 있고, 무엇이 밖으로 나가는지 전부 보여주는 것이 컨셉이다.

**v0.1 범위:** 모델 다운로드, 로컬 채팅, 명령 레지스트리, 센서 도구 몇 개(나침반, 수평계, 블루투스 스캔, 배터리, 센서 설명), 송신 기록.

## 검증 상태 (먼저 읽을 것)

이 코드는 **빌드하거나 기기에서 실행해 보지 않은 상태**다. 작성 환경에서 npm 레지스트리 접속이 막혀 있어서 패키지를 설치할 수 없었다.

| 항목 | 상태 |
|---|---|
| TypeScript 문법 | 21개 파일 전부 통과 |
| 나침반·기울기 계산식 | 동서남북, 30도 기울인 경우를 수치로 검증 |
| 외부 패키지 API와의 타입 일치 | **미검증.** `npx tsc --noEmit`으로 확인 필요 |
| Android 빌드, 실기기 동작 | **미검증** |

## 설치와 빌드 (EAS Build)

PC에는 Node.js만 있으면 된다. Android Studio는 필요 없다. 빌드는 Expo 서버에서 돌아간다.

```powershell
git clone https://github.com/shawnnoh/MyMyAi C:\dev\MyMyAi
cd C:\dev\MyMyAi
powershell -ExecutionPolicy Bypass -File .\setup.ps1
npm install -g eas-cli
eas login
eas build -p android --profile preview
```

- `setup.ps1`은 최신 Expo 템플릿에서 `package.json` 같은 기본 파일을 가져오고 필요한 패키지를 설치한다. `App.tsx`, `app.json`, `src/`는 덮어쓰지 않는다.
- 첫 `eas build`에서 프로젝트 생성과 Android 서명 키 생성을 묻는다. 둘 다 Yes로 답하면 된다.
- 빌드가 끝나면 APK 다운로드 링크와 QR 코드가 나온다. 폰에서 열어 설치한다.
- 소스 코드가 Expo 서버로 올라간다. 사용자 데이터는 포함되지 않는다.

## 실행 전에 확인할 것

1. **llama.rn API** (`src/engine/LlamaEngine.ts`): `completion`의 `jinja`, `tools`, `tool_choice` 옵션과 결과의 `tool_calls`, `content` 필드, `stopCompletion()`, `release()`를 설치된 버전의 타입 정의와 대조한다.
2. **모델 URL** (`src/models/catalog.ts`): E4B 저장소는 검색으로 확인했고, E2B는 같은 명명 규칙을 가정했다. 브라우저로 두 URL을 열어 확인하고 `sha256`을 채운다.
3. **모델 용량**: llama.rn용 GGUF는 E4B Q4_K_M이 약 5.4GB다. 12GB RAM인 S22 Ultra에서 빠듯할 수 있으니 E2B부터 시험한다. 더 작은 양자화나 LiteRT-LM 전환은 그 결과를 보고 정한다.
4. **가속도 부호** (`src/sensors/orientation.ts`의 `ACCEL_SIGN`): 나침반이 좌우로 뒤집히거나 수평계 기포가 반대로 움직이면 이 값을 바꾼다.
5. **expo-file-system**: `expo-file-system/legacy` 경로를 쓴다. SDK 버전에 따라 `expo-file-system`으로 바꿔야 할 수 있다.
6. **react-native-ble-plx 플러그인 옵션** (`app.json`): `neverForLocation` 옵션 이름을 설치된 버전 문서와 대조한다.

## 첫 실험: 도구 호출 정확도

이 프로젝트 전체가 작은 모델의 도구 호출 품질에 달려 있다. 앱이 뜨면 아래 요청을 각각 여러 번 해보고, 맞는 명령이 호출되는지 기록한다.

| 요청 | 기대하는 명령 |
|---|---|
| 나침반 켜줘 | `compass_open` |
| 지금 어느 방향 보고 있어? | `compass_read` |
| 이 선반 수평 맞아? | `level_read` |
| 수평계 보여줘 | `level_open` |
| 근처에 블루투스 기기 몇 개 있어? | `ble_scan` |
| 배터리 얼마나 남았어? | `battery_get` |
| 자이로스코프가 뭐야? | `sensor_info` |
| 안녕, 오늘 기분 어때? | 명령 없음 |
| 오늘 뉴스 알려줘 | 명령 없음 (못 한다고 답해야 함) |

## 구조

```
App.tsx                    시작 흐름: 저장된 모델 확인 → 설정 화면 또는 채팅
src/
  engine/
    types.ts               LLMEngine 인터페이스 (런타임 교체 지점)
    LlamaEngine.ts         llama.rn 어댑터
  models/
    catalog.ts             모델 목록, 사양별 추천
    device.ts              RAM·저장공간 확인
    download.ts            다운로드, 이어받기
  privacy/
    egress.ts              Egress Gateway: 허용 목록, 오프라인 스위치, 송신 기록
  registry/
    types.ts               Command 타입
    registry.ts            등록, 도구 목록 생성, Dispatcher(검증·권한·시간 제한·기록)
  commands/
    orientation.ts         compass_open/read, level_open/read
    ble.ts                 ble_scan
    device.ts              battery_get, sensor_info
  agent/
    loop.ts                LLM ↔ 도구 호출 반복 (최대 3회)
  sensors/
    orientation.ts         방위·기울기 계산, 센서 구독
    info.ts                센서 설명 데이터 (한/영)
  store/
    db.ts                  SQLite: 대화, 송신 기록, 명령 기록
  ui/
    ModelSetupScreen.tsx   사양 확인, 모델 선택, 다운로드
    ChatScreen.tsx         채팅, 결과 카드, 송신 기록 화면
    LivePanel.tsx          나침반·수평계 라이브 패널 (종료, 최소화, 자동 종료)
```

## 명령 추가하는 법

`src/commands/`에 파일을 만들고 `register({...})`를 호출한 뒤 `src/commands/index.ts`에 import를 한 줄 추가한다. 명령은 원시 값이 아니라 계산된 결과를 돌려준다. 예를 들어 샘플 500개가 아니라 "좌우 1.8도, 왼쪽이 낮음"을 준다.

## 아직 없는 것

- DB 암호화(SQLCipher), 모델 파일 해시 검증
- 이미지·음성 입력 (mmproj 파일 추가 필요)
- 연락처, 일정, 전화, 메일 등 폰 기능 명령
- 스킬(선언형 레시피), 되묻기, 별칭·습관 학습, 투명성 센터
- BYOK 외부 API, 확인 카드, 데이터 라벨
- 백그라운드 감시, 상태 카드
