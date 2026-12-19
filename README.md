# MyMyAI (마이마이AI)

**Free AI in my pocket**

사양에 맞는 Gemma 4를 받아 **폰 안에서만** 돌아가는 개인 비서 챗봇. 대화로 폰의 하드웨어(센서, GPS, 카메라, 손전등, 블루투스, NFC, Wi-Fi 등)를 쓰고, 무엇이 밖으로 나가는지 전부 보여준다.

- 서버 없음. 설치 후 받는 건 LLM 파일 하나뿐이다.
- 모델이 코드를 만들지 않는다. 미리 등록된 명령만 이름과 인자로 호출한다.
- 일반 지식은 모델이 학습한 것으로 답하고, 폰 정보는 도구로 실제 값을 재서 답한다. 인터넷은 최신 정보가 꼭 필요할 때만 쓰는 것으로 설계했고, 지금은 인터넷 기능이 없다.

설계 결정과 원칙은 [CLAUDE.md](CLAUDE.md)에 있다.

## 지금 들어 있는 것

**채팅**
- 여러 채팅방. 왼쪽 위 메뉴에 채팅 목록과 설정이 있고, 오른쪽 위 +로 새 채팅을 만든다.
- 채팅방마다 기록과 "이 방에서 지킬 것"(역할, 말투, 주제)을 따로 둔다. 메모리(이름, 말투, 기억한 내용)는 모든 방이 같이 쓴다.
- 생각 과정을 한 줄로 보여 주고, 도구 결과는 카드로 보여 준다.
- 가벼운 대화("안녕", 지식 질문)는 도구 목록 없이 짧은 프롬프트로 빨리 답한다.
- 사진·파일 첨부(+ 버튼). 사진은 이미지 이해 파일(mmproj)을 받았을 때만 모델이 본다.
- 메모리: "~ 기억해줘", "앞으로 ~해"를 저장하고 설정 > 메모리에서 고치거나 지운다.

**AI가 쓰는 도구 (20개, 1개는 숨김)**

| 분야 | 명령 |
|---|---|
| 방향·기울기 | `compass_open`, `compass_read`, `level_open`, `level_read` |
| 센서 | `sensor_read`(가속도·자이로·자기장·기압·조도·근접·소리 등), `sensor_info` |
| 위치 | `location_read`(좌표·속도·저장한 장소까지 거리), `place_save` |
| API 도구(기본 꺼짐, 부를 때마다 승인) | `api_location_search`(OpenStreetMap 주소), `api_web_search`(Brave 검색 + 상위 3페이지 읽기), `api_gpt_image`(OpenAI 이미지 만들기·고치기) |
| 기기 | `battery_get`, `flashlight`(켜기·끄기·깜빡임·SOS·모스부호), `camera_open` |
| 무선 | `ble_scan`, `nfc_read`(읽기만) |
| 일정 | `calendar_events`(읽기만) |
| 알림 | `alert_set`(타이머, 센서 조건, 장소 도착), `alert_cancel`(숨김) |
| 기타 | `memory_save`, `sketch_draw`(벡터·도트 그림) |

**설정 > 센서·권한**: 모든 센서에 실시간 값이나 읽기 화면이 있다. 튜너(음 이름·Hz·센트), Wi-Fi 신호(연결된 Wi-Fi 세기와 잡히는 목록)도 여기 있다.

**설정 > 기본**: 모델 다운로드·선택, 언어(한국어/영어), 단위(미터법/야드파운드법, 섭씨/화씨).

## 실기기 확인 상태

테스트 기기는 Galaxy S26+, 모델은 Gemma 4 E2B다.

- **확인됨:** 설치와 모델 로딩, 채팅, 도구 호출, 위치와 가까운 도시, 도시까지 거리 카드, 가벼운 대화 경로(빨라짐), 지식 질문 답변.
- **아직 확인 전:** 여러 채팅방, Wi-Fi 신호 화면, 손전등 깜빡임 간격, 튜너 정확도, 그리기 품질, 새 캘린더 모듈.

자세한 확인 기록은 CLAUDE.md에 있다.

## Android / iOS 비교

Android가 주 플랫폼이다. **iOS는 코드로만 대응해 두었고 빌드·실행해 본 적이 없다.** iOS 칸은 라이브러리 지원 여부와 OS 제약으로 판단한 예상이다.

| 기능 | Android | iOS | 비고 |
|---|---|---|---|
| 모델 실행 (llama.rn) | ✅ 확인됨 | ⚠️ 예상 | iOS는 Metal GPU. 큰 메모리 권한(`increased-memory-limit`) 필요, RAM 6GB 기기는 빠듯함 |
| 사진 이해 (mmproj) | ✅ | ⚠️ 예상 | |
| 채팅·여러 채팅방·메모리 | ✅ | ⚠️ 예상 | |
| 모델 다운로드 | ✅ | ⚠️ 예상 | iOS는 앱을 백그라운드로 보내면 멈출 수 있음 |
| 가속도·자이로·지자기·자세 | ✅ | ⚠️ 예상 | iOS는 가속도 부호가 반대(코드에서 처리) |
| 나침반·수평계 | ✅ | ⚠️ 예상 | |
| 기압계 | ✅ | ⚠️ 예상 | |
| 걸음 수 | ✅ | ⚠️ 예상 | iOS는 동작·피트니스 권한 |
| 조도 센서 | ✅ | ❌ | iOS는 앱이 읽을 수 없음. 밝기 알림은 거절 |
| 근접 센서 | ✅ 로컬 모듈 | ❌ | iOS는 켜면 화면이 꺼져서 넣지 않음 |
| GPS·거리·가까운 도시·편각 | ✅ 확인됨 | ⚠️ 예상 | |
| 마이크 소리 크기 | ✅ | ⚠️ 예상 | |
| 튜너 | ✅ 로컬 모듈 (Kotlin) | ⚠️ Swift 작성, 컴파일 안 해 봄 | AVAudioEngine + YIN |
| 손전등·깜빡임·SOS·모스 | ✅ 로컬 모듈 (Kotlin) | ⚠️ Swift 작성, 컴파일 안 해 봄 | AVCaptureDevice torch |
| 카메라·사진·파일 첨부 | ✅ | ⚠️ 예상 | 선택기 다녀온 뒤 사진 되찾기는 Android만 |
| BLE 스캔 | ✅ | ⚠️ 예상 | |
| NFC 읽기 | ✅ | ❌ (꺼 둠) | iOS는 NFC 권한 + 유료 개발자 계정 필요 |
| Wi-Fi 신호·주변 목록 | ✅ 로컬 모듈 | ❌ | iOS는 스캔·신호 세기를 앱에 주지 않음 |
| 캘린더 읽기 | ✅ 로컬 모듈 (Instances) | ⚠️ 예상 | iOS는 expo-calendar로 읽음 |
| 배터리 | ✅ | ⚠️ 예상 | |
| 그리기 | ✅ | ⚠️ 예상 | |
| 진동 알림 | ✅ 패턴 | ⚠️ 단순 진동 | iOS는 진동 길이·패턴 제어 불가 |
| 알림(되면 알려줘) | ✅ 앱이 떠 있을 때 | ⚠️ 예상, 앱이 떠 있을 때 | |
| 완전 종료 버튼 | ✅ 로컬 모듈 | ❌ 숨김 | 애플이 앱 스스로 종료를 금지 |
| 내 이름 추정(기기 이름) | ✅ | ❌ | iOS 16부터 기기 이름이 "iPhone"으로만 나옴 |
| 빌드 | Windows 로컬 / EAS | Mac 또는 EAS iOS 빌드 | iOS는 Apple 개발자 계정(연 $99) 필요 |

✅ 구현됨("확인됨"이 붙은 것만 실기기에서 확인, 나머지 확인 상태는 위 목록 참고) · ⚠️ 될 것으로 예상하지만 확인 안 됨 · ❌ 안 됨

## 빌드

### 준비
```powershell
git clone https://github.com/shawnnoh/MyMyAi
cd MyMyAi
npm install
```

### EAS Build (클라우드)
```powershell
npm install -g eas-cli
eas login
$env:EAS_NO_VCS = "1"
eas build -p android --profile preview
```
무료 플랜은 월 빌드 횟수 한도가 있다.

### 로컬 릴리스 빌드 (Windows)
Android SDK, JDK, CMake 3.31.6(SDK Manager로 설치)이 필요하다.

```powershell
npx expo prebuild -p android --no-install
```
`android/local.properties`에 다음 두 줄을 넣는다. prebuild가 android 폴더를 다시 만들 때마다 지워지니 매번 넣어야 한다.
```
sdk.dir=C\:\\Users\\<you>\\Android\\Sdk
cmake.dir=C\:\\Users\\<you>\\Android\\Sdk\\cmake\\3.31.6
```
```powershell
cd android
.\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a
```
- SDK 기본 CMake 3.22.1은 Windows 경로 길이 제한(260자) 때문에 실패해서 3.31.6을 쓴다.
- JS만 바꿨으면 prebuild 없이 gradle만 다시 돌리면 된다.
- **서명:** 루트에 `credentials.json`이 있으면(`eas credentials`에서 받은 키) EAS 빌드와 같은 키로 서명된다(`plugins/withLocalSigning.js`). 그래서 이미 설치한 앱 위에 덮어 설치할 수 있다. 없으면 디버그 키로 서명된다. 키 파일(`credentials.json`, `credentials/`, `*.jks`)은 `.gitignore`에 있다. **절대 커밋하지 않는다.**

## 구조

```
App.tsx                    시작: 모델 확인 → 설정 또는 채팅
modules/                   직접 만든 Android 네이티브 모듈(Kotlin)
  calendar  pitch  proximity  torch  wifi
plugins/                   Expo 설정 플러그인(로컬 서명, 카메라 ML Kit 제외)
src/
  agent/      loop.ts(LLM↔도구 반복), route.ts(가벼운 대화 판별), shortcuts.ts(바로 실행),
              capabilities.ts(쓸 수 있는 자원 안내), memoryIntent.ts
  commands/   AI가 부르는 명령. register()로 등록
  registry/   명령 등록, 도구 목록, Dispatcher(검증·권한·시간 제한·기록)
  engine/     LLMEngine 인터페이스와 llama.rn 어댑터
  sensors/    센서 읽기, 손전등 깜빡임, 튜너, Wi-Fi, NFC
  geo/        가까운 도시·이름 검색(places.ts), 자기 편각(wmm.ts)
  draw/       그림 도형 검사, 기본 그림
  memory/     프로필·기억한 메모
  store/      SQLite(대화, 채팅방, 송신 기록, 명령 기록)
  privacy/    Egress Gateway(외부 통신 관문), 권한
  settings/   언어, 단위
  ui/         채팅, 메뉴, 채팅방 설정, 설정, 센서 화면, 라이브 패널
```

## 명령 추가하는 법

`src/commands/`에 파일을 만들어 `register({...})`를 부르고, `src/commands/index.ts`에 import를 한 줄 추가한다.
- 명령은 원시 값이 아니라 계산된 결과를 돌려준다. 샘플 500개 대신 "좌우 1.8도, 왼쪽이 낮음"처럼.
- 카드만으로 답이 끝나는 명령은 결과에 `reply`(한 줄)를 넣는다. 그러면 모델을 다시 돌리지 않는다.
- 되돌릴 수 없는 명령(전화, 발송, 삭제)은 `permission: 'confirm'`으로 등록한다.

## 아직 없는 것

- DB 암호화(SQLCipher), 모델 파일 해시 검증
- 음성 입력, 연락처, 전화·문자·메일
- 인터넷(최신 정보), BYOK 외부 API, 투명성 센터
- 백그라운드 알림, 스킬(선언형 레시피)
- 앱 아이콘

## 라이선스와 출처

- 앱 코드: [Apache License 2.0](LICENSE). 가져다 쓰거나 고쳐서 배포할 때는 LICENSE와 [NOTICE](NOTICE)를 함께 넣어야 한다(앱이면 정보·라이선스 화면 등). NOTICE에 원저작자와 저장소 주소가 있다.
- 의존성: React Native, Expo, llama.rn(llama.cpp), react-native-svg, react-native-ble-plx, react-native-nfc-manager. 모두 MIT(react-native-ble-plx는 package.json은 MIT, LICENSE 파일은 Apache 2.0). 앱 안 설정 > 기본 > 정보·오픈소스 라이선스에 목록이 있다.
- 모델: Gemma 4, Apache 2.0. 앱에 넣지 않고 실행 때 받는다. Gemma는 Google의 상표다.
- 주소 찾기 결과: © OpenStreetMap contributors (ODbL), API 도구를 켰을 때만.
- 자기 편각: NOAA/NCEI World Magnetic Model 2025.
