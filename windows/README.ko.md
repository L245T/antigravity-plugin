<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <strong>한국어</strong> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Windows 설치 및 사용 가이드 (x64 & ARM64)

[Antigravity Plugin](../README.ko.md)의 Windows 컴패니언 프로그램으로, 프런트엔드 코드는 macOS 및 Linux와 완전히 공유됩니다. 공식 앱, `app.asar`, Electron 보안 스위치, 계정 데이터 및 대화 데이터베이스는 모두 읽기 전용으로 유지됩니다.

**현재 상태**: Windows의 모든 PowerShell 설치/실행 스크립트, 이중 아키텍처 GUI 런처(`x64` / `arm64`), 네이티브 C++20 D3D11 데스크톱 펫에 **Certum 오픈소스 코드 서명**이 적용되었습니다. 일반 설치, 바로가기, 실행 및 제거는 Windows 11에서 검증되었으며, 컴퓨터 제어 등 고급 기능은 커뮤니티 실기기 피드백을 계속 수집하고 있습니다.

## 환경 요구 사항

- Windows 11 (`x64` 또는 `ARM64`).
- [Google 공식 사이트](https://antigravity.google/download)에서 설치한 최신 공식 Antigravity Windows 클라이언트.
- 기본 내장 Windows PowerShell 5.1 이상.
- 일반 대화형 사용자 세션(관리자 권한 불필요).

일부 초기 공식 Windows 빌드에서 미서명(`NotSigned`) 사례가 있었기 때문에 설치 스크립트는 미서명 빌드를 허용하되, 디지털 서명이 감지되면 유효성 및 Google LLC 소유 여부를 엄격히 검증합니다. 클라이언트는 반드시 공식 경로에서만 내려받으십시오. 설치기는 런타임 전제 조건도 함께 확인하며, 향후 공식 버전이 의존 기능을 비활성화하면 원본 프로그램을 변조하지 않고 비호환 안내를 표시합니다.

## 설치 및 실행

저장소 루트 디렉터리에서 다음을 실행합니다.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

로컬 저장소 자동 증분 동기화를 켜려면 아래처럼 설치합니다(이후 코드를 업데이트해도 설치 스크립트를 다시 실행하지 않고 시작 메뉴에서 재실행하면 자동 동기화됩니다).

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -SourceSync -Launch
```

`.\windows\start.ps1 -Launch`를 직접 실행해 포터블 최초 자동 설치를 수행할 수도 있습니다. 파일 변경이 없으면 자동으로 건너뛰며, 앱 내에서 이미 업데이트된 상위 버전을 다운그레이드하지 않습니다. 공식 클라이언트가 사용자 지정 경로에 있는 경우:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -AppExe 'D:\Apps\Antigravity\Antigravity.exe' -Launch
```

여기서 `-ExecutionPolicy Bypass`는 현재 프로세스에만 적용되며 시스템 전역 정책은 변경하지 않습니다. 스크립트는 기본적으로 시작 메뉴와 바탕 화면에 `Antigravity (customized)` 바로가기를 생성합니다(`-NoDesktopShortcut`으로 바탕 화면 아이콘 생략 가능).

설치 후 `Antigravity (customized)`로 실행하십시오. 런처는 임의의 로컬 루프백 포트에서 렌더러 디버깅을 자동 활성화합니다(2.40+의 `http://127.0.0.1:<port>`와 구버전 `https://` 프로토콜 모두 호환). 이전에 원본 바로가기로 실행했다면 완전히 종료한 뒤 커스텀 바로가기로 한 번 다시 실행하십시오. 이미 앱이 실행 중이라면 런처는 초안 손실을 막기 위해 강제 재시작하지 않고 기존 창만 포커스합니다.

## 주요 진입점

- **설정 → 모양**: 앱 및 트레이 아이콘 모드, 8개 언어 UI(시스템 따르기, English, 简体中文, 繁體中文, 日本語, 한국어, Español, Français, Deutsch), Agent 계획 언어 동기화(CRLF 호환) 및 사고 과정 펼침 시 속도 제한 대응 문단 번역, 홈 화면 로컬 사용량 카드 및 기본 컨텍스트 표시기 대체.
- **설정 → 플러그인**: 플러그인 업데이트, 원클릭 핫 리로드 및 마스터 스위치, Gemini 통합(실험 안내 및 백그라운드 예열 포함), UI 보강, **절전 설정**(배터리 시 블러 다운그레이드, 2.2Hz 스텝 도트·말줄임표, 폴링 주기 완화), 원본 호환성 및 수정 스위치.
- **설정 → 데스크톱 펫**: 독립 C++20 + D3D11 + DirectComposition 네이티브 데스크톱 펫(WARP 소프트웨어 폴백 및 고해상도 DPI 자동 대응). 드롭다운 메뉴로 4종 형태와 전원 모드를 전환하며, 기본 활성화 상태에서 미설치 시 실행 후 안내 창을 띄웁니다.
- **설정 → 컴퓨터 제어**: 검증된 Cua Driver `0.77.0`을 온디맨드로 내려받고 접근 범위를 설정합니다. 자세한 내용은 [docs/ko/COMPUTER_USE.md](../docs/ko/COMPUTER_USE.md)를 참고하십시오.
- **설정 → 단축키**: 화면 전환 단축키를 사용자 지정합니다(기본값 `Ctrl+Alt+G`, 재설정 또는 비활성화 가능).

## 네이티브 창 및 트레이 아이콘

런처는 실행 직후 임의의 `127.0.0.1` 포트에서 메인 프로세스 Inspector를 열어 경량 아이콘 컨트롤러를 연결한 뒤 즉시 닫습니다(타임아웃 보호 포함). 컨트롤러는 화이트리스트에 등록된 아이콘 열거값만 허용해 Electron 네이티브 아이콘 API를 호출하며 원본 트레이와 메뉴를 그대로 유지합니다. 내장 Gemini 페이지는 이 채널과 완전히 격리됩니다.

참고: Windows는 작업 표시줄에 고정된 바로가기 아이콘을 캐시하는 경우가 있으므로, `Antigravity (customized)`에서 직접 실행한 뒤 작업 표시줄의 실제 표시 상태를 확인하는 것이 좋습니다.

## 시작 시 자동 실행 안내

- 현재 사용자 레지스트리 Run 항목 `AntigravityLocalCustomizations`는 로그인 시 유휴 백그라운드 헬퍼만 띄우며, Antigravity 메인 창을 자동으로 열지 않습니다.
- 설정의 「데스크톱 로그인 시 실행」은 사용자 시작 프로그램 폴더의 `Antigravity Customizations.lnk`만 단독으로 관리하며 다른 시작 항목에 영향을 주지 않습니다.

## 로컬 파일 경로

```text
%LOCALAPPDATA%\antigravity-plugin\          플러그인 런타임 및 아이콘 리소스
%APPDATA%\antigravity-plugin\app.json       앱 환경설정
%APPDATA%\antigravity-plugin\projects.json  프로젝트 커스텀 아이콘 및 색상
%APPDATA%\antigravity-plugin\session.json   마지막 화면 기록
%APPDATA%\antigravity-plugin\installation.json
%APPDATA%\antigravity-plugin\bootstrap-state.json
%APPDATA%\antigravity-plugin\windows-icon-request.json
%APPDATA%\antigravity-plugin\windows-native-status.json
%APPDATA%\antigravity-plugin\helper.log
%APPDATA%\antigravity-plugin\launcher.log
```

공식 설정은 그대로 `%APPDATA%\Antigravity`에 보관됩니다. 내장 Gemini 세션은 원본 로그인 상태 및 시스템 브라우저와 완전히 격리되어 있으므로 필요 시 페이지 내에서 직접 로그인하십시오.

## 업데이트 및 비활성화

코드를 업데이트한 뒤 저장소 디렉터리에서 `.\windows\install.ps1`을 다시 실행하면 됩니다(실행 중인 메인 창을 강제로 닫지 않습니다). 비활성화 및 복원:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\antigravity-plugin\windows\disable.ps1"
```

이 작업은 원본 아이콘을 복원하고 플러그인이 생성한 바로가기와 백그라운드 헬퍼 Run 항목을 제거한 뒤 헬퍼를 종료합니다. 이후 Antigravity를 정상 재실행하면 순정 상태로 돌아갑니다. 개인 환경설정과 로그인 세션은 로컬에 유지됩니다.

## 검증 경계

- 공통 로직, Windows 경로/상태 어댑터, 로컬 루프백 Inspector 연결 및 종료, PowerShell 구문 검사는 CI 자동화 회귀 테스트로 검증됩니다.
- 컴퓨터 제어(Computer Use)는 Windows x64 드라이버 압축 해제와 UI Automation 브리지를 갖추고 있으나, 관리자 권한 창, 고해상도 DPI 다중 모니터, 잠금 화면/원격 데스크톱 환경에서는 추가 실기기 피드백이 필요해 현재 실험적 기능으로 표시되어 있습니다.
