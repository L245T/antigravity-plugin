<p align="center">
  <a href="../CONTEXT_BUDGET.md">简体中文</a> · <a href="../en/CONTEXT_BUDGET.md">English</a> · <a href="../zh-TW/CONTEXT_BUDGET.md">繁體中文</a> · <a href="../ja/CONTEXT_BUDGET.md">日本語</a> · <strong>한국어</strong> · <a href="../es/CONTEXT_BUDGET.md">Español</a> · <a href="../fr/CONTEXT_BUDGET.md">Français</a> · <a href="../de/CONTEXT_BUDGET.md">Deutsch</a>
</p>

# 컨텍스트 윈도우 및 토큰 예산

입력창 좌측 하단 상태 영역에는 두 가지 실시간 지표가 표시됩니다. 컨텍스트 점유율 링(`<70%` 회색, `70%–89%` 노랑, `≥90%` 빨강)과 바로 옆의 `tok/s` 순간 속도계입니다. 새 빈 대화에서는 자동으로 숨겨지며 데이터가 생기면 나타납니다.

- **링에 마우스 올리기**: 현재 점유율과 사용한 토큰 수를 빠르게 확인합니다.
- **링 클릭**: 세부 내역을 펼쳐 시스템 지침/도구, 대화 점유량, 잔여 공간, 캐시 적중률, 압축 턴 `#N` 이동 칩을 확인하고, 버튼 한 번으로 `/compact`를 입력창 초안에 채워 넣습니다(자동 전송하지 않음).
- **속도계 클릭**: 마지막 활성 턴을 기준으로 3초마다 실시간 생성 속도를 계산하며(이전 기록 스크롤 및 타이머 지터 자동 차단), 전체 세션의 턴별 가로 스크롤 처리량 꺾은선 그래프, 실제 백엔드 라우팅 모델 ID(예: `gemini-4-neon-r`), 타임스탬프를 표시합니다.
- **모든 응답의 턴 번호**: 어시스턴트 응답 하단 바의 타임스탬프 옆에 정확한 현재 턴 번호(예: `#75`)를 표시합니다. 긴 대화의 가상 리스트를 지원하며 컨텍스트 대체 스위치 설정에 영향받지 않습니다.

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top"><img src="../images/context-window.png" width="290" alt="컨텍스트 윈도우 세부 팝오버" /><br /><sub>컨텍스트 윈도우 세부 정보</sub></td>
    <td width="50%" align="center" valign="top"><img src="../images/session-stats.png" width="290" alt="세션 통계 및 실시간 속도 그래프" /><br /><sub>세션 통계 및 실시간 속도</sub></td>
  </tr>
</table>

## 원본 데이터 대체 및 상한 보정

**설정 → 모양 → 고급 설정 → 대화 레이아웃**의 기본 「컨텍스트 및 할당량 표시기」 아래에 **기본 컨텍스트 표시기 대체** 옵션이 제공됩니다(기본 활성화).

- **활성화 시**: Antigravity 원본 `ContextWindowUsage`, `TrajectoriesContextProvider` 및 Redux `clientModelConfigs`의 실시간 데이터를 직접 읽어 모델과 사고 단계에 따라 상한을 자동 보정하고(`Gemini Neon` / `Gemini Helium` / `Carbon` / `Hydrogen` 등 신구 명칭 모두 호환), 중복되는 원본 아이콘을 숨깁니다. 동시에 53주 사용량 대시보드의 **모델 상태 타임라인**이 최신 사용 가능 모델을 따라 동적으로 갱신됩니다.
- **비활성화 시**: 플러그인 링을 즉시 숨기고 자리를 원본 `context-usage-indicator`에 돌려줍니다(응답 하단 바의 `#N` 턴 번호는 유지).
- 공식 기능 플래그나 계정 설정은 일절 수정하지 않습니다.

원본 실시간 데이터를 가져올 수 없을 때의 폴백 추정 기준은 다음과 같습니다.

- 모델명에서 추론한 용량과 시스템 프롬프트/도구 오버헤드는 참고용 근사치입니다.
- 캐시된 토큰은 중복 합산하지 않습니다.
- 누락된 지침 통계는 0으로 꾸미지 않고 사용 불가로 그대로 표시합니다.

압축 임계값이 알려진 모델은 링 진행률을 압축 임계값 기준으로 계산하고, 팝오버에 압축까지 남은 용량과 모델 전체 용량 추정치를 함께 표시합니다. 그 외 모델은 전체 용량 기준으로 계산합니다.

- **Gemini Argon / Carbon / Hydrogen**: 추정 압축 임계값 **512,000 tokens**([Antigravity 공식 안내](https://x.com/_mohansolo/status/2122119826575646918) 참고).
- **Gemini 3.8 Flash, Claude Opus / Sonnet 5.5 및 일부 Orchestrator 모델**: 과거 카탈로그 관측 기준 추정치 **256,000 tokens**.
- **Gemini Neon**: 공식 발표 용량은 **[100만(1M) tokens](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/)**이며, 전용 압축 임계값이 확정되기 전까지 폴백 보기는 1M 기준으로 표시합니다.

## 구현 방식

- `common/transcript-reader.cjs`: 로컬 대화 전사 파일을 읽기 전용·제한 크기로 읽으며(32MB+ 초대형 대화의 자동 경량 폴백 파싱 지원으로 긴 세션 속도 누락 방지), 내장 `node:sqlite`를 통해 `~/.gemini/antigravity/conversations/<uuid>.db`의 `gen_metadata`(실제 라우팅 모델 ID, `time_to_first_token`, `streaming_duration`)를 읽기 전용으로 파싱합니다. 변경되지 않은 파일은 캐시를 사용하며 UI를 임의로 스크롤하지 않습니다.
- `common/context-budget.cjs`: 전역 대화 통계와 이중 앵커 보정을 유지하며 구버전 턴별 텔레메트리는 자동 무시합니다.
- `common/context-budget.js`: 링과 상세 팝오버를 렌더링하며 `Esc` 닫기 및 뷰포트 경계 자동 대응을 지원합니다.
- 플러그인이 비활성화되었거나 바쁠 때 데몬은 전사 읽기를 거부하며, 언마운트 시 DOM과 리스너를 완전히 정리합니다.

## 테스트 범위

회귀 테스트는 전역 카운트 유지, 구형 텔레메트리 폐기, 빈 대화 자동 숨김, 원본 컨트롤 양보, 하단 바 배치, 세부 정보 렌더링, 압축 턴 마커 및 뷰포트 자동 위치 조정을 검증합니다.
