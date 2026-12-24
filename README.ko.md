<p align="center">
  <img src="assets/logos/antigravity.svg" width="72" alt="Antigravity Plugin" />
</p>

<h1 align="center">Antigravity Plugin</h1>

<p align="center">
  공식 설치 패키지, 코드 서명, 로컬 데이터베이스를 건드리지 않고 Google Antigravity 데스크톱 클라이언트에 실용적인 일상 기능을 보강하는 확장 도구입니다.
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <strong>한국어</strong> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-2.1.0-2563eb?style=flat-square" alt="Version 2.1.0" /></a>
  <a href="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml"><img src="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main" alt="Checks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-0BSD-16a34a?style=flat-square" alt="License 0BSD" /></a>
  <a href="NOTICE.md"><img src="https://img.shields.io/badge/unofficial-Google%20Antigravity-64748b?style=flat-square" alt="Unofficial" /></a>
</p>

<p align="center">
  <a href="#설치">설치</a> ·
  <a href="#주요-기능">주요 기능</a> ·
  <a href="#데스크톱-펫">데스크톱 펫</a> ·
  <a href="#동작-원리-및-경계">동작 원리</a> ·
  <a href="#주제별-문서">주제별 문서</a>
</p>

---

Antigravity 자체는 완성도가 높지만, 매일 집중적으로 쓰다 보면 몇 가지 아쉬운 부분이 생깁니다. 다국어 UI 부재, 긴 세션에서의 컨텍스트 점유율과 실시간 생성 속도 미표시, 배터리 사용 시 전체 화면 블러 및 애니메이션으로 인한 빠른 전력 소모, 여러 창에서 작업을 동시에 돌릴 때 승인 대기 중인 창을 놓치기 쉬운 점 등이 대표적입니다.

이 프로젝트는 로컬 루프백 디버깅 채널(`127.0.0.1`)을 통해 런타임에 해당 확장을 연결합니다. 공식 `app.asar`, Electron 보안 스위치, 대화 데이터베이스는 일절 수정하지 않습니다. 설정의 마스터 스위치로 언제든 비활성화해 원본 상태로 되돌릴 수 있습니다.

> 독립 오픈소스 프로젝트로 Google과 제휴하거나 공식 보증을 받지 않았습니다([NOTICE.md](NOTICE.md) 참고). 사용 전 공식 [Google Antigravity 데스크톱 클라이언트](https://antigravity.google/download)를 먼저 설치해야 합니다.

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/home-overview.png" width="460" alt="홈 화면 로컬 사용량 요약 카드와 입력 바" /><br /><sub>홈 화면 로컬 사용량 요약 및 입력 바</sub></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/settings-plugin.png" width="460" alt="설정 → 플러그인 개요 화면" /><br /><sub>독립된 「설정 → 플러그인」 화면</sub></td>
  </tr>
</table>

## 설치

macOS와 Windows는 Antigravity에 내장된 Electron Node 런타임을 그대로 재사용하므로 별도로 Node.js를 설치할 필요가 없습니다. Linux는 로컬에 Node.js 22+가 필요합니다. 전체 단계와 옵션은 [macOS](macos/README.ko.md) · [Windows](windows/README.ko.md) · [Linux](linux/README.ko.md) 가이드를 참고하십시오.

<details>
<summary>macOS / Windows 11 / Linux 설치 및 비활성화 명령 펼치기</summary>

<br />

### macOS (Apple Silicon & Intel)

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

설치 후에는 `Antigravity (Customized).app`으로 실행하십시오(원본 `Antigravity.app`을 직접 실행하면 로컬 디버깅 포트가 열리지 않아 플러그인이 연결되지 않습니다). 소스 코드를 따라가며 업데이트하는 경우 설치 시 `--source-sync`를 추가하면, 이후 코드를 받은 뒤 앱을 다시 열거나 「핫 리로드」를 눌러 자동 동기화할 수 있습니다. 비활성화는 `./macos/disable.sh`를 실행합니다. 자세한 내용은 [macos/README.ko.md](macos/README.ko.md)를 참고하십시오.

### Windows 11 (x64 & ARM64)

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

설치 후 시작 메뉴 또는 바탕 화면의 `Antigravity (customized)`로 실행합니다. 소스 자동 동기화가 필요하면 `-SourceSync`를 추가하십시오. 비활성화는 `%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1`을 실행합니다. 자세한 내용은 [windows/README.ko.md](windows/README.ko.md)를 참고하십시오.

### Linux (x86-64 & ARM64)

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

비활성화는 `./linux/disable.sh`를 실행합니다. 자세한 내용은 [linux/README.ko.md](linux/README.ko.md)를 참고하십시오.

</details>

## 데스크톱 펫

데스크톱 펫은 메인 창의 렌더링 스레드를 점유하지 않는 완전히 독립된 네이티브 프로세스입니다(macOS는 Swift + Metal, Windows는 C++20 + D3D11, Linux는 C++20 + X11/EGL/GLES3). 아래 4종의 애니메이션은 로컬 Metal 엔진으로 프레임 단위로 직접 녹화한 결과물입니다.

<table width="100%">
  <tr>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-prism-live.png" width="150" alt="반중력 아치 실기 Metal 렌더링" /><br />
      <strong>반중력 아치 (Prism)</strong><br />
      <sub>사고 상태 + Subagent 사망성 위성</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-gemini-live.png" width="150" alt="제미나이 스파크 실기 Metal 렌더링" /><br />
      <strong>제미나이 스파크 (Gemini Spark)</strong><br />
      <sub>고속 출력(&gt;60 tok/s) 시계 방향 회전</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-ferro-live.png" width="150" alt="페로 오브 실기 Metal 렌더링" /><br />
      <strong>페로 오브 (Ferro)</strong><br />
      <sub>출력 상태 자성 유체 파동</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-mobius-live.png" width="150" alt="뫼비우스 링 실기 Metal 렌더링" /><br />
      <strong>뫼비우스 링 (Mobius)</strong><br />
      <sub>부유 회전 및 맥동 코어</sub>
    </td>
  </tr>
</table>

- **상태 추적과 창 전환 최소화**: 대기 상태에서는 화면 모서리에 머무르며 `0 Draw/s`로 절전하고, 사고·고속 출력·승인 대기·완료·오류 시 애니메이션과 말풍선이 자동 전환됩니다. 승인·완료·오류 상주 말풍선이 떴을 때 **펫을 한 번 클릭**하면 해당 창을 즉시 전면으로 불러오고 알림을 지웁니다. 평소에도 **더블 클릭**으로 활성 세션을 불러올 수 있습니다.
- **서브에이전트 위성**: Subagent가 실행되면 작은 사망성 위성이 본체에서 분리되어 공전합니다(최대 10개, 개별 기울기와 속도 적용). 작업이 끝나면 본체로 복귀하며 탄성 반동을 일으킵니다.
- **배터리 전환 시 자동 2D 다운그레이드**: 전원 연결 시 3D로 렌더링하고 배터리 모드로 전환되면 8fps 픽셀 2D로 자동 전환됩니다. 전체 화면 영상 재생이나 프레젠테이션 시에는 자동으로 회피합니다. 외형과 전원 모드는 **설정 → 데스크톱 펫**에서 직접 지정할 수 있습니다.
- **최초 설치 안내**: 기본 활성화 상태이며, 로컬에 펫 바이너리가 설치되어 있지 않으면 실행 직후 설치 안내 창이 한 번 표시됩니다. 클릭 한 번으로 아키텍처에 맞는 서명된 바이너리를 내려받습니다.

## 주요 기능

### 8개 언어 UI 및 사고 과정 번역

- **설정 → 모양 → 언어**에서 시스템 언어 따르기와 `English`, `简体中文`, `繁體中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch` 총 8개 언어를 지원합니다.
- UI 번역은 렌더러 계층에서 `WeakMap`에 원문을 보존하므로 영어로 되돌리거나 플러그인을 끄면 즉시 원복됩니다. 공식 내장 i18n이 감지되면 자동으로 물러나 중복 번역하지 않습니다.
- 선택 사항으로 `~/.gemini/GEMINI.md`에 마커가 붙은 규칙 블록을 삽입해 Agent의 계획과 단계 요약이 UI 언어를 따르도록 할 수 있습니다(끄면 즉시 삭제되며 사용자 규칙은 건드리지 않습니다).
- 사고 과정을 펼칠 때 문단 단위로 Google Translate 자동 번역을 수행하며 Gemini 모델 할당량을 소모하지 않습니다. 메인 프로세스 내장 동시성 큐, 문단 병합, 429/403 백오프를 통해 긴 사고 과정에서도 속도 제한을 피하며, 각 블록의 「번역」 버튼으로 원문을 바로 확인할 수 있습니다.

### 컨텍스트, 속도 및 로컬 사용량

- **입력 바 HUD**: 입력창 왼쪽에 컨텍스트 점유율 링(`70%` 노랑, `90%` 빨강, 클릭 시 세부 내역 확인 및 `/compact` 원클릭 입력)과 3초 순간 `tok/s` 속도계(32MB+ 대형 대화의 경량 폴백 파싱 지원, 클릭 시 전체 세션의 턴별 꺾은선 그래프 표시)를 추가합니다.
- **좁은 창 모델명 축약**: 기존 명칭이나 변경된 `Gemini Neon`, `Gemini Helium` 모두 창이 좁아질 때 제조사 접두어를 먼저 생략해 모델명과 등급을 온전히 유지하며, `Gem... High`처럼 잘리지 않도록 합니다.
- **모델 선택기 및 사고 단계 슬라이더**: 원본 모델 정렬과 새로고침 버튼 위치를 유지한 채 제조사 아이콘, 구분선, 그리고 **Orchestrator + Executor 이중 영역** 사고 단계 슬라이더만 보강합니다.
- **로컬 사용량 대시보드**: 새 세션 화면에 간결한 요약 카드를 배치하고(창 높이가 550px 미만이면 자동 접힘), 사이드바 **사용량 보기**를 누르면 53주 전체 대시보드로 이동합니다. 모델 상태 타임라인은 신규 출시 모델을 자동으로 추적합니다. 자세한 내용은 [docs/ko/CONTEXT_BUDGET.md](docs/ko/CONTEXT_BUDGET.md)를 참고하십시오.

<table width="100%">
  <tr>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/model-picker.png" width="240" alt="모델 선택기 및 사고 단계 슬라이더" /><br /><sub>모델 선택기 및 사고 단계</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/context-window.png" width="240" alt="컨텍스트 윈도우 세부 팝오버" /><br /><sub>컨텍스트 윈도우 세부 정보</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/session-stats.png" width="240" alt="세션 통계 및 실시간 속도 그래프" /><br /><sub>세션 통계 및 실시간 속도</sub></td>
  </tr>
</table>

### 배터리 절전 모드

노트북 전원이 분리되면 **설정 → 플러그인 → 절전 설정**(기본 활성화)이 다음 세 가지를 자동으로 수행합니다.

1. 전역의 무거운 `backdrop-filter` 블러 효과를 네이티브 단색 카드 배경으로 교체해 GPU 합성 부하를 낮춥니다.
2. 60fps 스윕 광택과 무한 펄스 애니메이션을 중지하고, 사이드바/단계 목록의 2×2 도트 매트릭스와 「작업 중」 텍스트를 **2.2Hz 순수 CSS 스텝 마키와 스텝 말줄임표**로 대체해 전력을 아끼면서도 화면이 멈춘 것처럼 보이지 않게 합니다.
3. 30fps / 비포커스 일시 정지 눈송이 캔버스 스로틀을 적용하고, 데스크톱 펫 유휴 폴링과 일부 백그라운드 점검 주기를 늘립니다.

### Gemini 통합 (실험적)

- **설정 → 플러그인 → Gemini 통합**(실험적 기능으로 표시되며 Gemini 웹 구조 변경 시 추가 대응이 필요할 수 있음)을 켜면 왼쪽 사이드바에 Gemini 대화 기록이 동기화됩니다. 로컬 암호화 캐시 즉시 표시, 드래그 높이 조절, 무한 스크롤, 우클릭 고정·이름 변경·삭제를 지원하며 권한이 있는 계정에는 **Gemini Agent** 진입점이 자동으로 표시됩니다.
- 통합 이중 패널과 우측 상단 전체 화면 Gemini는 동일한 백그라운드 예열 창과 독립 로그인 세션을 공유하므로 전환 대기가 거의 없으며, Antigravity의 라이트/다크 테마 전환을 자동으로 따릅니다.

### Google Flow 2K 이미지 생성

- **설정 → 플러그인 → 확장 기능**에서 활성화하면 로컬 `antigravity-plugin-google-flow` MCP와 이미지 생성 Skill을 자동 등록합니다. 공유된 웹 로그인 세션을 재사용해 Google Flow(Nano Banana)로 2K 원본 이미지를 생성하고 무손실 저장함으로써 Antigravity 기본 이미지 생성 할당량 소모를 줄입니다.

### 컴퓨터 제어, 외부 브라우저, 라이브러리 및 원본 버그 수정

- **컴퓨터 제어 (Computer Use)**: **설정 → 컴퓨터 제어**에서 SHA-256 검증을 거친 Cua Driver `0.85.0`을 한 번에 설치하고 「전체 데스크톱」 또는 「선택한 앱 화이트리스트」 모드를 지정할 수 있습니다. 자세한 내용은 [docs/ko/COMPUTER_USE.md](docs/ko/COMPUTER_USE.md)를 참고하십시오.
- **외부 브라우저**: Playwright 확장(작업별 색상 탭 그룹 지원)과 원격 디버깅(CDP) 두 모드를 지원해 평소에 로그인해 둔 브라우저를 그대로 재사용합니다. 자세한 내용은 [docs/ko/BROWSER_USE.md](docs/ko/BROWSER_USE.md)를 참고하십시오.
- **오프라인 라이브러리 (Library)**: 사이드바에서 대화가 생성하거나 업로드한 파일을 한데 모아 이미지, PDF, Office, Markdown, 오디오/비디오 및 주요 3D 모델을 로컬 오프라인으로 미리 봅니다. 자세한 내용은 [docs/ko/LIBRARY.md](docs/ko/LIBRARY.md)를 참고하십시오.
- **원본 알려진 문제 임시 수정**: **설정 → 플러그인 → 원본 호환성 및 수정**에서 되돌릴 수 있는 스위치를 제공합니다. macOS 미리보기 상단 바 드래그 가림, 컨텍스트 메뉴 미번역, 호버 시 「눈송이 숨기기」 오작동, 백그라운드 작업 종료 전 액션 바 조기 노출 등을 보완하며, 공식 수정 후 3개 버전 관찰·4번째 버전 제거 규칙을 따릅니다. 자세한 내용은 [docs/ko/NATIVE_WORKAROUNDS.md](docs/ko/NATIVE_WORKAROUNDS.md)를 참고하십시오.

## 동작 원리 및 경계

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-v2-dark.en.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/images/architecture-v2-light.en.svg" />
    <img src="docs/images/architecture-v2-light.en.svg" alt="이중 프로세스 아키텍처 및 신뢰 경계" width="100%" />
  </picture>
</p>

- **공식 패키지 비수정**: 공식 바이너리, `app.asar`, Electron Fuses, 디지털 서명, 대화 데이터베이스를 읽기 전용 원본 상태로 유지합니다.
- **네트워크 비프록시**: 모든 로그인, 대화, 할당량 요청은 Antigravity가 Google에 직접 연결하며, 플러그인은 프록시를 두거나 트래픽을 중계하지 않습니다.
- **로컬 루프백 한정**: 백그라운드 데몬은 `ELECTRON_RUN_AS_NODE=1`로 실행되어 `127.0.0.1` 디버깅 포트에만 연결하며 검증을 통과한 메인 창에만 인터페이스를 마운트합니다. 내장 Gemini WebView와 미리보기 iframe은 샌드박스 격리를 유지합니다.
- **언제든 원복 가능**: 설정 화면의 「플러그인 활성화」 마스터 스위치와 각 플랫폼의 `disable` 스크립트를 통해 백그라운드 서비스를 완전히 정리하고 원본 아이콘을 복원할 수 있습니다. 개인정보 경계는 [docs/ko/PRIVACY.md](docs/ko/PRIVACY.md)를 참고하십시오.

## 플랫폼 및 서명 현황

| 플랫폼 | 가이드 | 상태 |
| --- | --- | --- |
| macOS (Apple Silicon / Intel) | [macos/README.ko.md](macos/README.ko.md) | 주력 개발 및 실기기 전체 검증 완료. 유니버설 데스크톱 펫과 `.app` 런처 모두 Apple Developer ID 서명 및 공증 완료 |
| Windows 11 (x64 / ARM64) | [windows/README.ko.md](windows/README.ko.md) | 모든 `.ps1` 스크립트, 이중 아키텍처 런처, 네이티브 데스크톱 펫에 Certum 오픈소스 코드 서명 완료. 데스크톱 고급 기능은 실기기 피드백 지속 수집 중 |
| Linux (x86-64 / ARM64) | [linux/README.ko.md](linux/README.ko.md) | 공통 기능 및 이중 아키텍처 네이티브 데스크톱 펫 준비 완료, 자동화 테스트 및 CI 통과 |

> 현재 정식 버전은 `v2.1.0`입니다. 로컬 전체 단위 테스트 실행: `node --test tests/*.test.cjs`.

## 주제별 문서

- 플랫폼 설치: [macOS](macos/README.ko.md) · [Windows](windows/README.ko.md) · [Linux](linux/README.ko.md)
- 구성 및 기능: [구성 레퍼런스](docs/ko/CONFIGURATION.md) · [컨텍스트 및 토큰 예산](docs/ko/CONTEXT_BUDGET.md) · [오프라인 라이브러리](docs/ko/LIBRARY.md)
- 자동화 확장: [컴퓨터 제어 (Computer Use)](docs/ko/COMPUTER_USE.md) · [외부 브라우저](docs/ko/BROWSER_USE.md)
- 호환성 및 보안: [원본 문제 추적 및 종료 규칙](docs/ko/NATIVE_WORKAROUNDS.md) · [호스트 호환성](docs/HOST_COMPATIBILITY.md) · [개인정보 및 데이터 경계](docs/ko/PRIVACY.md) · [플러그인 업데이트 메커니즘](docs/ko/UPDATES.md)
- 개발 참여: [개발 문서](docs/DEVELOPMENT.md) · [기여 가이드](CONTRIBUTING.md)

## 감사 및 라이선스

- [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin)에 감사드립니다. 이 프로젝트는 해당 저장소의 크로스플랫폼 비침습 방식에서 출발해 독립적으로 발전하며 2.0으로 재설계되었습니다.
- 로컬 사용량 대시보드, 컨텍스트 HUD 및 다국어 적용 아이디어를 제공해 준 [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)와 [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style)에 감사드립니다.
- Playwright, Cua Driver 및 각 플랫폼 그래픽 생태계의 오픈소스 메인테이너들에게 감사드립니다.

이 저장소의 코드는 [0BSD](LICENSE) 라이선스로 공개됩니다. Google, Antigravity 및 Gemini의 상표와 공식 소프트웨어는 Google 소유이며 자세한 내용은 [NOTICE.md](NOTICE.md)를 참고하십시오.
