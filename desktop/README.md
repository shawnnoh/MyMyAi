# MyMyAI PC판 (desktop)

Ollama 같은 다른 프로그램 없이 앱 하나로 도는 PC 버전. Electron 창 + 앱에 같이 넣은 llama.cpp(`llama-server`)로 Gemma 4를 이 PC 안에서 돌린다.

## 구조

- `src/main/` 백엔드(Electron 메인 프로세스)
  - `engine.ts`: `llama-server`를 내부에서 띄우고 127.0.0.1로만 통신한다. 실행마다 새 키(`--api-key`), `--offline`.
  - `backend.ts`: 방 열기·보내기·저장·요약(폰의 ChatScreen이 하던 일). 폰 앱의 `../src`(에이전트 루프, 프롬프트 md, 도구 고르기, 메모리, 채팅방, API 도구, Egress Gateway)를 그대로 쓴다.
  - `commands.ts`: PC에서 쓰는 명령만 등록(기억, 그리기, 타이머 알림, API 도구). 폰 센서 명령은 없다.
  - `models.ts`: 모델 받기(이어받기, sha256 확인, 송신 기록).
  - `main.ts`: 창, 화면과의 통로(IPC), 확인 창, 파일 고르기.
- `src/shims/`: React Native·Expo 모듈 자리를 채우는 PC용 대체 모듈(SQLite는 Node 내장 `node:sqlite`).
- `src/renderer/`: 화면(React). 화면은 밖으로 나가는 요청을 못 하게 막혀 있다.
- `config/*.md`: PC용 프롬프트·도구 설명. 폰 기본값(`../src/config`) 위에 덩어리 단위로 덮는다.

## 준비 (한 번)

1. `npm install`
2. llama.cpp 실행 파일을 `vendor/llama/`에 푼다. 시험한 것: 릴리스 `b13368`의 `llama-b13368-bin-win-cpu-x64.zip`
   (sha256 `6ddc1b22f4d41c191097cb1474e6ccc64d76f006c2b178cb04c61e64cddc103f`).
3. 모델은 앱의 설정 > 모델에서 받는다. 개발 때는 `models/` 폴더에 GGUF를 두면 그걸 쓴다.

`vendor/`, `models/`, `data/`, `dist/`는 저장소에 넣지 않는다.

## 실행

```
npm start
```

데이터(DB, 만든 그림)는 사용자 데이터 폴더에 저장된다. `MYMYAI_DATA`, `MYMYAI_MODELS`, `MYMYAI_BIN` 환경 변수로 폴더를 바꿀 수 있다.

## 시험

- 화면 없이: `node build.mjs` 뒤 `node dist/smoke.js "안녕" "고양이 그려줘"` (위 환경 변수 세 개 필요)
- 화면: `MYMYAI_TEST=test/ui1.cjs`로 실행하면 스크립트가 창을 조작하고 `test/shots/`에 화면을 찍는다(설치판에서는 동작하지 않음).
- 타입 검사: `npm run typecheck`(화면 코드). `tsc -p tsconfig.main.json`은 폰 코드까지 대체 모듈 타입으로 보느라 `../src` 쪽 오류가 나온다. `src/main`, `src/shims`에 오류가 없으면 된다.

## 아직 없는 것

- 설치 파일(인스톨러) 만들기
- GPU(Vulkan/CUDA) 빌드 선택
- 키 암호화(지금은 앱 데이터의 SQLite에 평문)

## 설치 파일 만들기

```powershell
npm run dist
```

`release/MyMyAI-Setup-<version>.exe`가 생긴다(서명 없음). 설치 없이 바로 켜려면 `release/win-unpacked/MyMyAI.exe`. 모델 파일은 넣지 않고 첫 실행 때 앱에서 받는다.
