<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <strong>한국어</strong> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# macOS 설치 및 사용 가이드

Apple Silicon(`arm64`) 및 Intel(`x64`) Mac용 [Antigravity Plugin](../README.ko.md) 안내 문서입니다.

## 설치 전 준비 사항

- 공식 **Google Antigravity** macOS 클라이언트가 설치되어 있어야 합니다(기본 경로: `/Applications/Antigravity.app` 또는 `~/Applications/Antigravity.app`).
- Node.js를 별도로 설치할 필요가 없습니다. 백그라운드 프로세스가 Antigravity에 내장된 Electron Node 런타임(`ELECTRON_RUN_AS_NODE=1`)을 직접 재사용합니다.
- 공식 `Antigravity.app`, `app.asar`, 코드 서명, 대화 데이터베이스는 전 과정에서 읽기 전용으로 유지됩니다.

## 설치

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh macos/build-app.sh
./macos/install.sh --launch
```

자주 사용하는 옵션:

- `--app-path "/path/to/Antigravity.app"`: 사용자 지정 경로의 공식 클라이언트 위치를 지정합니다.
- `--source-sync`: `~/Applications/Antigravity (Customized).app`을 현재 로컬 저장소에 바인딩합니다. 이후 소스를 받거나 수정해도 `install.sh`를 다시 실행하지 않고 앱을 재실행하거나 「핫 리로드」를 누르면 자동으로 증분 동기화됩니다.
- `--no-app-wrapper` / `--no-launchd`: 래퍼 `.app` 또는 백그라운드 LaunchAgent 생성을 건너뜁니다.

### 독립 `.app` / `.dmg` 직접 패키징

`Antigravity (Customized).app`에는 런타임과 `macos/bootstrap.cjs`가 포함되어 있어, 최초 실행 또는 파일 변경 시 `~/Library/Application Support/antigravity-plugin/runtime`으로 자동 동기화되며 다운그레이드 방지 보호가 적용됩니다(앱 내에서 이미 업데이트된 상위 버전을 덮어쓰지 않음).

```bash
./macos/build-app.sh --output ./dist --dmg
# Apple Developer ID 서명 적용:
./macos/build-app.sh --output ./dist --sign "Developer ID Application: Your Name (TEAMID)" --dmg
```

## 일상 실행

설치 후 아래 방법 중 하나로 **Antigravity (Customized)**를 실행하십시오.

- Spotlight(`Cmd+Space`)에서 `Antigravity (Customized)` 입력
- Finder에서 `~/Applications/Antigravity (Customized).app` 실행
- 터미널에서 `./macos/start.sh` 실행

> 원본 `/Applications/Antigravity.app`을 직접 실행하면 로컬 디버깅 인자(`--remote-debugging-port=0`)가 전달되지 않아 플러그인이 연결되지 않습니다. 원본이 실행 중이라면 `Cmd+Q`로 완전히 종료한 뒤 `Antigravity (Customized)`로 다시 실행하십시오.

## macOS 전용 안내

- **8개 언어 UI 및 사고 과정 번역**: 시스템 언어 따르기 및 8개 UI 언어, Agent 계획 언어 동기화, 사고 과정 펼침 시 Google Translate 속도 제한 대응 문단 번역을 지원합니다.
- **네이티브 3D/2D 데스크톱 펫**: 독립 Swift + Metal 4×MSAA 유니버설 바이너리(`arm64` & `x64`, Apple Developer ID 서명 및 공증 완료)입니다. 반중력 아치, 제미나이 스파크, 페로 오브, 뫼비우스 링 4종 형태, 사망성 Subagent 위성, 배터리 전환 시 8fps 픽셀 2D 자동 전환, 말풍선 클릭 시 메인 창 즉시 포커스를 지원합니다. 기본 활성화 상태이며 미설치 시 실행 후 안내 창이 표시됩니다.
- **전역 배터리 절전**: **설정 → 플러그인 → 절전 설정**에서 개별 제어합니다. `pmset`으로 전원 분리를 감지하면 전역 블러를 단색 카드 배경으로 교체하고, 60fps 스윕 광택 대신 2.2Hz 스텝 도트와 말줄임표를 적용하며, 눈송이 효과와 백그라운드 폴링 주기를 낮춥니다.
- **동적 Dock 및 메뉴 막대 트레이 아이콘**: 시작 순간 임시 로컬 Inspector(`--inspect=127.0.0.1:0`, 연결 직후 즉시 종료)를 통해 Dock 컬러 아이콘과 단색 템플릿 메뉴 막대 아이콘을 동기화합니다.
- **Gemini 통합(실험적)**: **설정 → 플러그인 → Gemini 통합**에서 관리합니다. 기본적으로 내장 Gemini 페이지를 백그라운드에서 예열하며, 메인 화면으로 돌아오면 우측 상단 버튼이 자동으로 **Antigravity**로 전환됩니다.
- **백그라운드 데몬 및 로그인 시 자동 실행**: 표준 사용자 수준 LaunchAgent로 관리됩니다.
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **컴퓨터 제어 (Computer Use)**: 공식 macOS 유니버설 드라이버 `cua-driver-rs-0.85.0-darwin-universal-binary.tar.gz`를 자동 다운로드·검증해 직접 실행합니다. 설정 화면에 **손쉬운 사용** 및 **화면 및 시스템 오디오 녹음** 시스템 설정 바로가기 버튼이 내장되어 있습니다. 자세한 내용은 [docs/ko/COMPUTER_USE.md](../docs/ko/COMPUTER_USE.md)를 참고하십시오.
- **외부 브라우저**: `/Applications`와 `~/Applications`의 Chrome, Brave, Edge, Vivaldi, Opera, Chromium을 자동 탐지하며 Playwright 확장과 원격 디버깅 이중 모드를 지원합니다. 자세한 내용은 [docs/ko/BROWSER_USE.md](../docs/ko/BROWSER_USE.md)를 참고하십시오.
- **플러그인 업데이트**: `L245T/antigravity-plugin`의 `darwin-universal` 릴리스 패키지를 기준으로 업데이트 확인 및 안전 롤백을 수행합니다. 자세한 내용은 [docs/ko/UPDATES.md](../docs/ko/UPDATES.md)를 참고하십시오.

## 로컬 데이터 디렉터리

- 플러그인 설정 및 상태: `~/Library/Application Support/antigravity-plugin/`
- 플러그인 런타임: `~/Library/Application Support/antigravity-plugin/runtime/`
- 공식 Antigravity 데이터(읽기 전용): `~/Library/Application Support/Antigravity/`

## 비활성화 및 복원

```bash
./macos/disable.sh
```

이 스크립트는 백그라운드 데몬을 중지하고 LaunchAgent를 제거하며 원본 아이콘을 복원합니다. 개인 환경설정과 Gemini 로그인 세션은 그대로 유지됩니다.
