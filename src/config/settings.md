# 앱 기본값

한 줄에 하나, `- 열쇠: 값`. 열쇠(영문)는 바꾸지 않는다. 고친 뒤에는 다시 빌드해야 폰에 들어간다.
사용자가 앱 화면에서 바꾼 값(언어·단위 등)은 폰에 저장되어 여기보다 우선한다.

## agent
<!-- 한글 요청을 영어로 옮겨서 모델에게 줄지(on/off). 하네스 2026-12-18: 번역 92.6%, 끔 93.5% -->
- translate: on
<!-- 질문 낱말로 고른 도구 이름을 프롬프트에 짚어 줄지(on/off). prompts.md의 tool_hint -->
- tool_hint: on
<!-- "나침반 켜줘"처럼 확실한 요청은 모델 없이 바로 실행(on/off). 정확도 실험 때만 off -->
- shortcuts: on
<!-- 한 턴에서 모델 ↔ 도구를 오가는 최대 횟수 -->
- max_tool_rounds: 3

## history
<!-- 모델 기록이 summarize_at 메시지를 넘으면 앞쪽을 요약하고 history_keep 개 이하만 남긴다 -->
- history_keep: 12
- summarize_at: 20
<!-- 대화 요약 최대 글자 수 -->
- summary_max_chars: 1200

## defaults
<!-- 처음 설치했을 때 값. auto는 폰 설정을 따른다 -->
<!-- language: auto | ko | en -->
- language: auto
<!-- length_units: auto | metric | imperial -->
- length_units: auto
<!-- temperature_units: auto | celsius | fahrenheit -->
- temperature_units: auto
