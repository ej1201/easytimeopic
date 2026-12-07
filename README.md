# EasyTime OPIc

내 스크립트로 연습하는 모바일 웹앱(PWA). 설치/빌드 없이 정적 파일만으로 동작합니다.

## 폰에서 쓰는 법
마이크(음성인식·녹음)는 **HTTPS 주소에서만** 동작해요. 이 `app` 폴더를 아래 중 하나로 올리세요.
- Netlify Drop (https://app.netlify.com/drop) 에 폴더를 끌어다 놓기 — 가장 쉬움
- GitHub Pages / Cloudflare Pages

올린 주소를 폰 Chrome으로 열고 메뉴 → "홈 화면에 추가". (채점 기능은 안드로이드 Chrome 권장)

## PC에서 테스트
`npx serve .` 후 http://localhost:3000 (localhost는 마이크 허용됨)

## 데이터
스크립트·기록은 폰 브라우저(localStorage)에 저장돼요. 설정 → 백업 파일 저장으로 주기적으로 백업하세요.

## 추가 기능
- **표현 모음**: IH~AL용 표현 68개 (탭 → 🔊 듣기, ★ 즐겨찾기)
- **시험 모드**: 모의연습에서 체크 → 문제를 음성으로 들려주고 자동 녹음 (다시 듣기 1회, 최대 2분)
- **AI 첨삭 (현재 비활성화, app.js 의 AI_ENABLED 를 true 로 바꾸면 켜짐)**: 설정에 Anthropic API 키 입력 시 사용. 스크립트 첨삭(듣기·읽기 탭) / 내가 말한 내용 첨삭(말하기 결과). 키는 기기에만 저장, 백업에 미포함.
