<p align="center">
  <img src="assets/logos/antigravity.svg" width="72" alt="Antigravity Plugin" />
</p>

<h1 align="center">Antigravity Plugin</h1>

<p align="center">
  Google Antigravity デスクトップ版に日常の使い勝手を補う拡張ツールです。公式インストールパッケージ・署名・ローカルデータベースには一切手を加えません。
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <strong>日本語</strong> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-2.1.0-2563eb?style=flat-square" alt="Version 2.1.0" /></a>
  <a href="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml"><img src="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main" alt="Checks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-0BSD-16a34a?style=flat-square" alt="License 0BSD" /></a>
  <a href="NOTICE.md"><img src="https://img.shields.io/badge/unofficial-Google%20Antigravity-64748b?style=flat-square" alt="Unofficial" /></a>
</p>

<p align="center">
  <a href="#インストール">インストール</a> ·
  <a href="#主な機能">主な機能</a> ·
  <a href="#デスクトップペット">デスクトップペット</a> ·
  <a href="#動作の仕組みと境界">動作の仕組み</a> ·
  <a href="#詳細ドキュメント">詳細ドキュメント</a>
</p>

---

Antigravity 自体は非常に完成度の高いツールですが、日常的にヘビーユースしていると細かな不足が見えてきます。UI の多言語非対応、長い会話でコンテキスト使用率やリアルタイム生成速度が見えないこと、バッテリー駆動時に全画面のすりガラス効果やアニメーションで電力消費が激しいこと、複数ウィンドウでタスクを並行実行している際に承認待ちのウィンドウを見落としやすいことなどが挙げられます。

本プロジェクトは、ローカルループバックのデバッグチャネル（`127.0.0.1`）経由で実行時にこれらの拡張機能を接続します。公式の `app.asar`、Electron のセキュリティスイッチ、会話データベースには一切触れません。設定画面のマスタースイッチからいつでも無効化し、元の状態に戻せます。

> 本プロジェクトは独立したオープンソースプロジェクトであり、Google との提携・公認関係はありません（詳細は [NOTICE.md](NOTICE.md) を参照）。利用には公式の [Google Antigravity デスクトップクライアント](https://antigravity.google/download) の事前インストールが必要です。

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/home-overview.png" width="460" alt="ホーム画面のローカル利用状況概要カードと入力欄" /><br /><sub>ホーム画面のローカル利用状況概要と入力欄</sub></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/settings-plugin.png" width="460" alt="設定 → プラグイン概要ページ" /><br /><sub>独立した「設定 → プラグイン」ページ</sub></td>
  </tr>
</table>

## インストール

macOS と Windows では Antigravity に同梱されている Electron の Node ランタイムをそのまま流用するため、Node.js を別途インストールする必要はありません。Linux のみローカル環境に Node.js 22+ が必要です。詳細な手順とオプションは各プラットフォームガイドを参照してください：[macOS](macos/README.ja.md) · [Windows](windows/README.ja.md) · [Linux](linux/README.ja.md)。

<details>
<summary>macOS / Windows 11 / Linux のインストール・無効化コマンドを表示</summary>

<br />

### macOS（Apple Silicon & Intel）

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

インストール後は `Antigravity (Customized).app` から起動してください（純正の `Antigravity.app` を直接開くとローカルデバッグポートが開かず、プラグインは接続されません）。ソースコードの更新に追従する場合はインストール時に `--source-sync` を付けると、コード取得後に再起動または「ホットリロード」を押すだけで自動同期されます。無効化は `./macos/disable.sh` を実行します。詳細は [macos/README.ja.md](macos/README.ja.md) を参照してください。

### Windows 11（x64 & ARM64）

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

インストール後はスタートメニューまたはデスクトップの `Antigravity (customized)` から起動してください。ソース同期を有効にする場合は `-SourceSync` を追加します。無効化は `%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1` を実行します。詳細は [windows/README.ja.md](windows/README.ja.md) を参照してください。

### Linux（x86-64 & ARM64）

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

無効化は `./linux/disable.sh` を実行します。詳細は [linux/README.ja.md](linux/README.ja.md) を参照してください。

</details>

## デスクトップペット

デスクトップペットは完全に独立したネイティブプロセス（macOS は Swift + Metal、Windows は C++20 + D3D11、Linux は C++20 + X11/EGL/GLES3）として動作し、メインウィンドウのレンダリングスレッドを占有しません。以下の 4 つのアニメーションは、実機の Metal エンジンからフレーム単位で収録したものです。

<table width="100%">
  <tr>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-prism-live.png" width="150" alt="Prism 実機 Metal レンダリング" /><br />
      <strong>Prism（反重力アーチ）</strong><br />
      <sub>思考状態 + Subagent 四芒星サテライト</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-gemini-live.png" width="150" alt="Gemini Spark 実機 Metal レンダリング" /><br />
      <strong>Gemini Spark（双子星）</strong><br />
      <sub>高速出力（&gt;60 tok/s）時の時計回り回転</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-ferro-live.png" width="150" alt="Ferro 実機 Metal レンダリング" /><br />
      <strong>Ferro（磁性流体オーブ）</strong><br />
      <sub>出力時の磁性流体リップル</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-mobius-live.png" width="150" alt="Mobius 実機 Metal レンダリング" /><br />
      <strong>Mobius（メビウスの輪）</strong><br />
      <sub>浮遊回転と脈動するコア</sub>
    </td>
  </tr>
</table>

- **状態を追従し、ウィンドウ切替を削減**：待機時はデスクトップ隅に静止して `0 Draw/s` でスリープします。思考・高速出力・承認待ち・完了・エラー発生時にアニメーションと吹き出しを自動で切り替えます。承認待ち・完了・エラーの常駐吹き出しが出ているときは、**ペットをシングルクリック**するだけで該当ウィンドウを最前面へ呼び出して通知を消去します。通常時は**ダブルクリック**でアクティブな会話を呼び出せます。
- **サブエージェント伴星**：Subagent の実行中は小さな四芒星が本体から飛び出して周回します（最大 10 個、それぞれ独立した軌道傾斜と速度を持ちます）。タスク完了時に本体へ戻り、バウンド演出が発生します。
- **バッテリー駆動時の自動 2D 化**：AC 電源接続時は 3D で描画し、バッテリー駆動に切り替わると自動で 8fps のピクセル 2D 表示へ移行します。動画の全画面再生やプレゼンテーション時は自動で退避します。外観や電源モードは **設定 → デスクトップペット** から手動指定も可能です。
- **初回ガイド**：デフォルトで有効です。ローカルにペット本体が未導入の場合、起動完了時に一度だけ導入ダイアログが表示され、ワンクリックで対応アーキテクチャの署名済みバイナリを取得できます。

## 主な機能

### 8 言語 UI と思考プロセスの翻訳

- **設定 → 外観 → 言語** でシステム設定への追従に加え、`English`、`简体中文`、`繁體中文`、`日本語`、`한국어`、`Español`、`Français`、`Deutsch` の 8 言語に対応しています。
- UI 翻訳はレンダリング層で `WeakMap` に原文を保持するため、英語への切り戻しやプラグイン無効化時に即座に復元されます。公式のネイティブ i18n を検出した場合は自動で譲歩し、二重翻訳を防ぎます。
- 任意設定として `~/.gemini/GEMINI.md` にマーカー付きルールブロックを挿入し、Agent の計画やステップ要約を UI 言語に合わせることができます（無効化すれば自動削除され、既存のユーザー記述には触れません）。
- 思考プロセスを展開した際、Google Translate による段落単位の自動翻訳を利用でき、Gemini モデルのクォータを消費しません。メインプロセス側に並列キュー・段落結合・429/403 バックオフを内蔵しているため長い思考でもレート制限にかかりにくく、各ブロックの「訳」ボタンからいつでも原文を確認できます。

### コンテキスト・生成速度・ローカル利用状況

- **入力欄 HUD**：入力ボックスの左側にコンテキスト使用率リング（`70%` で黄、`90%` で赤、クリックで内訳表示および `/compact` のワンクリック入力）と、3 秒間の瞬間 `tok/s` メーター（32MB 超の長文会話でも縮退パースに対応、クリックでセッション全体のターン別折れ線グラフを表示）を追加します。
- **狭幅ウィンドウでのモデル名省略**：旧名称だけでなく改称後の `Gemini Neon` や `Gemini Helium` でも、ウィンドウ幅が狭くなった際にベンダー接頭辞を優先的に省いてモデル名とグレードを維持し、`Gem... High` のような途中切れを防ぎます。
- **モデルピッカーと思考レベルスライダー**：純正のモデル並び順と更新ボタン位置を維持したまま、ベンダーアイコン・グループ区切り線・**Orchestrator + Executor の 2 系統**思考レベルスライダーを追加します。
- **ローカル利用状況ダッシュボード**：新規タブ画面にコンパクトな概要カードを配置し（ウィンドウ高さ 550px 未満で自動収納）、サイドバーの **利用状況を見る** から 53 週間分の詳細ダッシュボードを開けます。モデル稼働タイムラインは新登場モデルにも自動追従します。詳細は [docs/ja/CONTEXT_BUDGET.md](docs/ja/CONTEXT_BUDGET.md) を参照してください。

<table width="100%">
  <tr>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/model-picker.png" width="240" alt="モデルピッカーと思考レベルスライダー" /><br /><sub>モデルピッカーと思考レベル</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/context-window.png" width="240" alt="コンテキストウィンドウ内訳ポップオーバー" /><br /><sub>コンテキストウィンドウ内訳</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/session-stats.png" width="240" alt="セッション統計とリアルタイム速度グラフ" /><br /><sub>セッション統計とリアルタイム速度</sub></td>
  </tr>
</table>

### バッテリー駆動時の省電力モード

ノート PC が AC 電源から外れると、**設定 → プラグイン → 省電力設定**（デフォルト有効）により次の 3 点が自動適用されます。

1. アプリ全体の重い `backdrop-filter` すりガラス効果をネイティブの単色カード背景へ置換し、GPU コンポジット負荷を軽減します。
2. 60fps のシマー掃光や連続パルスアニメーションを停止し、サイドバーおよびステップ一覧の 2×2 ドットと「作業中」ラベルを **2.2Hz の純 CSS ステップアニメーションと三点リーダー** へ切り替え、省電力化しつつフリーズと誤認されない視認性を保ちます。
3. 30fps・非フォーカス時一時停止の降雪キャンバス制御を再利用し、デスクトップペットの待機ポーリングや各種バックグラウンドチェックの間隔を延長します。

### Gemini 統合（実験的機能）

- **設定 → プラグイン → Gemini 統合**（実験的機能として明記。Gemini Web 側の変更に応じて追従調整が入る場合があります）を有効にすると、左サイドバーに自身の Gemini 会話履歴が同期されます。ローカル暗号化キャッシュによる即時表示、ドラッグによる高さ調整、無限スクロール、右クリックからのピン留め・名前変更・削除に対応し、権限のあるアカウントでは **Gemini Agent** エントリーも自動表示されます。
- 統合 2 ペイン表示と右上の全画面 Gemini は同じバックグラウンド予熱ウィンドウと独立ログインセッションを共有するため、切り替え時の待ち時間がほとんどなく、Antigravity 本体のライト／ダークテーマにも自動追従します。

### Google Flow 2K 画像生成

- **設定 → プラグイン → 拡張機能** で有効化すると、ローカルの `antigravity-plugin-google-flow` MCP と画像生成 Skill が自動登録されます。共有された Web 側ログイン状態を用いて Google Flow（Nano Banana）から 2K 原寸画像を生成し、劣化なしでローカル保存できるため、Antigravity 純正の画像生成クォータ消費を抑えられます。

### コンピュータ操作・外部ブラウザ・ライブラリ・純正版修正

- **コンピュータ操作（Computer Use）**：**設定 → コンピュータ操作** から SHA-256 検証済みの Cua Driver `0.85.0` をワンクリック取得でき、「デスクトップ全体」または「選択アプリのみ（ホワイトリスト）」を指定できます。詳細は [docs/ja/COMPUTER_USE.md](docs/ja/COMPUTER_USE.md) を参照してください。
- **外部ブラウザ**：Playwright 拡張モード（タスク別に色分けしたタブグループ）とリモートデバッグ（CDP）モードの 2 方式に対応し、普段ログイン済みのブラウザをそのまま利用できます。詳細は [docs/ja/BROWSER_USE.md](docs/ja/BROWSER_USE.md) を参照してください。
- **オフラインライブラリ（Library）**：会話で生成・アップロードされたファイルをサイドバーに集約し、画像・PDF・Office・Markdown・音声／動画・主要 3D モデルをローカルでオフラインプレビューできます。詳細は [docs/ja/LIBRARY.md](docs/ja/LIBRARY.md) を参照してください。
- **純正版の既知問題に対する一時修正**：**設定 → プラグイン → 純正版互換と修正** に可逆スイッチを備え、macOS プレビュー上部バーのドラッグ干渉、右クリックメニューの翻訳漏れ、ホバー時の「降雪を隠す」誤爆、バックグラウンドタスク未完了時の操作バー早期表示などを補完します。公式修正後に 3 バージョン観察し第 4 バージョンで撤去する退場ルールに従います。詳細は [docs/ja/NATIVE_WORKAROUNDS.md](docs/ja/NATIVE_WORKAROUNDS.md) を参照してください。

## 動作の仕組みと境界

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-v2-dark.en.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/images/architecture-v2-light.en.svg" />
    <img src="docs/images/architecture-v2-light.en.svg" alt="デュアルプロセス構成と信頼境界" width="100%" />
  </picture>
</p>

- **公式パッケージ不改変**：公式バイナリ、`app.asar`、Electron Fuses、コード署名、会話データベースはすべて読み取り専用のまま維持します。
- **ネットワーク非中継**：ログイン・会話・クォータ取得などの通信はすべて Antigravity から Google へ直接接続され、プラグインはプロキシやトラフィック中継を行いません。
- **ローカルループバック限定**：バックグラウンドデーモンは `ELECTRON_RUN_AS_NODE=1` で動作し、`127.0.0.1` のデバッグポートのみに接続して検証済みのメインウィンドウにのみインターフェースをマウントします。埋め込み Gemini WebView やプレビュー iframe はサンドボックスで隔離されます。
- **いつでも撤去可能**：設定画面の「プラグインを有効にする」マスタースイッチに加え、各プラットフォームの `disable` スクリプトでバックグラウンドサービスを完全停止し、純正アイコンへ戻せます。プライバシー詳細は [docs/ja/PRIVACY.md](docs/ja/PRIVACY.md) を参照してください。

## プラットフォーム対応と署名状況

| プラットフォーム | ガイド | 状況 |
| --- | --- | --- |
| macOS（Apple Silicon / Intel） | [macos/README.ja.md](macos/README.ja.md) | 主力開発・実機での全機能検証済み。ユニバーサル版デスクトップペットと `.app` ランチャーはいずれも Apple Developer ID で署名・公証済み |
| Windows 11（x64 / ARM64） | [windows/README.ja.md](windows/README.ja.md) | すべての `.ps1` スクリプト、両アーキテクチャのランチャーおよびネイティブデスクトップペットは Certum オープンソースコード署名済み。デスクトップ高度機能は引き続き実機フィードバックを収集中 |
| Linux（x86-64 / ARM64） | [linux/README.ja.md](linux/README.ja.md) | 共通機能および両アーキテクチャ向けネイティブデスクトップペットを実装済み。自動テストと CI 通過済み |

> 現在の正式バージョンは `v2.1.0` です。ローカルで全ユニットテストを実行するには `node --test tests/*.test.cjs` を実行します。

## 詳細ドキュメント

- プラットフォーム別導入：[macOS](macos/README.ja.md) · [Windows](windows/README.ja.md) · [Linux](linux/README.ja.md)
- 設定と機能：[設定リファレンス](docs/ja/CONFIGURATION.md) · [コンテキストとトークン予算](docs/ja/CONTEXT_BUDGET.md) · [オフラインライブラリ](docs/ja/LIBRARY.md)
- 自動化拡張：[コンピュータ操作 (Computer Use)](docs/ja/COMPUTER_USE.md) · [外部ブラウザ](docs/ja/BROWSER_USE.md)
- 互換性とセキュリティ：[純正版既知問題の追跡と撤去](docs/ja/NATIVE_WORKAROUNDS.md) · [ホスト互換性](docs/HOST_COMPATIBILITY.md) · [プライバシーとデータ境界](docs/ja/PRIVACY.md) · [プラグイン更新の仕組み](docs/ja/UPDATES.md)
- 開発への参加：[開発ドキュメント](docs/DEVELOPMENT.md) · [コントリビュートガイド](CONTRIBUTING.md)

## 謝辞とライセンス

- [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin) に感謝します。本プロジェクトは同リポジトリのクロスプラットフォーム・非侵襲アプローチから出発し、独自に発展・再設計して 2.0 へ至りました。
- ローカル利用状況ダッシュボード、コンテキスト HUD、ローカライズ設計の着想を得た [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) および [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style) に感謝します。
- Playwright、Cua Driver、および各プラットフォームのグラフィックスエコシステムのオープンソースメンテナ各位に感謝します。

本リポジトリのコードは [0BSD](LICENSE) ライセンスで公開されています。Google、Antigravity、Gemini の商標および公式ソフトウェアは Google に帰属します。詳細は [NOTICE.md](NOTICE.md) を参照してください。
