<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <strong>한국어</strong> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Linux 설치 및 사용 가이드 (x86-64 & ARM64)

빠른 시작은 [메인 README](../README.ko.md)를, 전체 설정 항목은 [구성 레퍼런스](../docs/ko/CONFIGURATION.md)를 참고하십시오.

## 테스트된 환경 및 의존성

- 공식 Antigravity Linux `x86-64` / `ARM64` AppImage.
- 실기기 검증 기준 환경: Zorin OS(GNOME Shell 46, Wayland, Zorin 작업 표시줄 및 AppIndicator).
- Node.js **22+**(내장 `fetch` 및 `WebSocket` 필요).
- Python 3(PyGObject/Gio 포함), 사용자 수준 `systemd` 세션, `update-desktop-database`, `gtk-update-icon-cache`. 네이티브 데스크톱 펫은 X11 + EGL/GLES3 + Cairo/Pango 기반입니다.

플러그인은 로컬 루프백 디버깅 포트를 통해 렌더러 계층에 연결하며, 감지된 앱 런처와 자체 관리 시작 항목에 로컬 디버깅 인자를 명시적으로 추가합니다. 트레이 아이콘은 데스크톱 환경에 따라 자동 감지되며 모든 Linux 트레이 구현을 보장하지는 않습니다.

## 설치

먼저 최신 공식 Antigravity AppImage를 설치하십시오. 자동 탐지는 XDG 사용자 및 시스템 디렉터리의 `.desktop` 런처를 우선 확인하며(시스템 런처의 경우 시스템 디렉터리를 건드리지 않고 사용자 수준 오버라이드만 생성), 찾지 못하면 `~/.local/opt`, `~/.local/bin`, `~/Applications`, `~/AppImages` 및 다운로드 디렉터리를 스캔합니다(단일 이미지일 때만 런처를 자동 생성하며 여러 버전이 혼재할 때는 임의로 추측하지 않습니다).

경로를 명시적으로 지정하려면 `systemctl --user edit antigravity-plugin.service`를 실행해 아래 내용을 추가하십시오.

```ini
[Service]
Environment="AGPA_APPIMAGE=/absolute/path/Antigravity.AppImage"
Environment="AGPA_DESKTOP_FILE=/absolute/path/antigravity.desktop"
```

저장 후 `systemctl --user restart antigravity-plugin.service`를 실행합니다. 런처에 디버깅 인자가 없으면 플러그인이 `--remote-debugging-address=127.0.0.1 --remote-debugging-port=0`을 자동으로 추가하며, 비활성화 시 원복합니다.

> 참고: 공식 AppImage 자동 업데이트 후 재시작 시 로컬 디버깅 인자가 누락될 수 있습니다. 플러그인 데스크톱 알림을 받으면 작업을 저장한 뒤 메뉴에서 **종료(Quit)**를 선택하고 앱 메뉴에서 다시 실행해 재연결하십시오.

저장소 복제 및 설치:

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

실행할 때마다 로컬 저장소 변경 사항을 자동 동기화하려면:

```bash
./linux/install.sh --source-sync
~/.local/share/antigravity-plugin/linux/start.sh
```

저장소에서 `./linux/start.sh`를 직접 실행해도 최초 자동 설치가 진행되며, 파일 변경이 없으면 건너뛰고 앱 내에서 업데이트된 상위 버전을 다운그레이드하지 않습니다. 설치 과정에는 `root` 권한이나 추가 npm 패키지가 필요하지 않습니다. 백그라운드 서비스 상태 확인:

```bash
systemctl --user status antigravity-plugin.service
journalctl --user -u antigravity-plugin.service -n 30 --no-pager
```

설치 후 앱 런처에서 Antigravity를 실행하십시오(이전에 디버깅 인자 없이 실행 중이었다면 완전히 종료 후 다시 실행).

## 주요 진입점

- **설정 → 모양**: 앱 및 트레이 아이콘 모드, 8개 언어 UI(시스템 따르기 및 8개 언어), Agent 계획 언어 동기화 및 사고 과정 펼침 시 속도 제한 대응 문단 번역, 홈 화면 로컬 사용량 카드 및 기본 컨텍스트 표시기 대체.
- **설정 → 플러그인**: 플러그인 업데이트, 핫 리로드 및 마스터 스위치, Gemini 통합(실험적) 및 백그라운드 예열, UI 보강, **절전 설정**(배터리 시 블러 다운그레이드, 2.2Hz 스텝 도트·말줄임표, 폴링 주기 완화), 원본 호환성 및 수정 스위치.
- **설정 → 데스크톱 펫**: 독립 C++20 + X11/EGL/GLES3 + Cairo/Pango 네이티브 다국어 우클릭 메뉴 데스크톱 펫. 전체 화면 회피, 4종 형태 및 전원 모드 드롭다운 전환, 배터리 시 8fps 픽셀 2D 다운그레이드를 지원합니다.
- **설정 → 컴퓨터 제어**: 공식 Linux `x86-64`/`ARM64` Cua Driver `0.85.0`을 온디맨드로 설치합니다. 자세한 내용은 [docs/ko/COMPUTER_USE.md](../docs/ko/COMPUTER_USE.md)를 참고하십시오.
- **설정 → 단축키**: 화면 전환 단축키를 사용자 지정합니다(기본값 `Ctrl+Alt+G`).

## 동적 아이콘 동작 방식

플러그인은 원본 앱 식별자와 고정 아이콘 경로를 유지하며 복원을 위해 원본 아이콘을 백업합니다. GNOME 아이콘 캐시 문제를 해결하기 위해 백그라운드 헬퍼는 현재 테마를 상속하는 빈 임시 테마로 잠시 전환했다가 즉시 복귀함으로써 Shell 재시작 없이 아이콘 캐시를 갱신합니다. 트레이 아이콘은 Zorin/GNOME AppIndicator의 `custom-icons`로 Antigravity 표시기 ID만 매칭하며 다른 앱의 표시기는 보존합니다.

## 로컬 파일 경로

```text
~/.local/share/antigravity-plugin/       플러그인 런타임 및 아이콘 리소스
~/.config/antigravity-plugin/projects.json
~/.config/antigravity-plugin/app.json
~/.config/antigravity-plugin/session.json  마지막 화면 기록
~/.config/antigravity-plugin/icon-originals/
~/.config/antigravity-plugin/asset-originals/
~/.config/antigravity-plugin/tray-settings-original.json
~/.config/antigravity-plugin/installation.json
~/.config/antigravity-plugin/bootstrap-state.json
~/.config/systemd/user/antigravity-plugin.service
~/.config/autostart/antigravity-plugin.desktop  자동 실행 활성화 시에만 존재
~/.config/Antigravity/Partitions/agpa-gemini/   독립된 Gemini 웹 세션
```

공식 AppImage, 프로젝트 파일 및 대화 데이터베이스는 수정하지 않습니다. 원본 아이콘을 언제든 정확히 복원할 수 있도록 `icon-originals/`를 수동으로 삭제하지 마십시오.

## 업데이트 및 비활성화

새 코드를 받은 뒤 `./linux/install.sh`를 다시 실행하면 됩니다. 비활성화 및 아이콘 복원:

```bash
./linux/disable.sh
```

비활성화는 백그라운드 서비스를 중지하고 자동 실행 항목을 제거하며, 환경설정·아이콘 백업·Gemini 로그인 세션은 보존합니다. 실행 전 미전송 Gemini 초안을 먼저 저장하십시오.
