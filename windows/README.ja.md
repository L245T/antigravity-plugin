<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <strong>日本語</strong> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Windows インストール・利用ガイド（x64 & ARM64）

[Antigravity Plugin](../README.ja.md) の Windows 向けコンパニオンプログラムです。フロントエンドコードは macOS・Linux と完全に共通で、公式アプリ、`app.asar`、Electron セキュリティスイッチ、アカウントデータ、会話データベースはすべて読み取り専用のまま維持されます。

**現在のステータス**：Windows 版の全 PowerShell インストール／起動スクリプト、両アーキテクチャの GUI ランチャー（`x64` / `arm64`）、およびネイティブ C++20 D3D11 デスクトップペットはいずれも **Certum オープンソースコード署名**を取得済みです。通常のインストール・ショートカット作成・起動・アンインストールは Windows 11 で検証済みであり、コンピュータ操作などの高度機能は引き続きコミュニティから実機フィードバックを収集しています。

## 動作要件

- Windows 11（`x64` または `ARM64`）。
- [Google 公式サイト](https://antigravity.google/download) から最新の公式 Antigravity Windows クライアントをインストール済みであること。
- Windows 標準の PowerShell 5.1 以上。
- 通常の対話型ユーザーセッション（管理者権限は不要）。

初期の公式 Windows ビルドの一部で未署名（`NotSigned`）のケースがあったため、インストールスクリプトは未署名ビルドも許容しますが、デジタル署名が検出された場合は署名の有効性と Google LLC への帰属を厳格に検証します。必ず公式配布元からクライアントを入手してください。また、インストーラーはランタイム前提条件を検証し、将来の公式バージョンで依存機能が閉じられた場合は原プログラムを改変せず非互換である旨を明示します。

## インストールと起動

リポジトリのルートディレクトリで以下を実行します。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

ローカルリポジトリからの自動差分同期を有効にする場合（コード更新後はスタートメニューから再起動するだけで同期され、インストールスクリプトの再実行は不要です）：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -SourceSync -Launch
```

`.\windows\start.ps1 -Launch` を直接実行したポータブル初回自動導入にも対応しています。ファイル変更がなければ自動でスキップし、アプリ内で更新済みの新しいバージョンをダウングレードすることはありません。公式クライアントがカスタムフォルダにある場合はパスを指定します。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -AppExe 'D:\Apps\Antigravity\Antigravity.exe' -Launch
```

ここでの `-ExecutionPolicy Bypass` は現在のプロセスにのみ適用され、システム全体の実行ポリシーは変更しません。スクリプトは既定でスタートメニューとデスクトップに `Antigravity (customized)` ショートカットを作成します（デスクトップアイコンが不要な場合は `-NoDesktopShortcut` を付与）。

インストール後は `Antigravity (customized)` から起動してください。ランチャーはランダムなローカルループバックポートでレンダラーデバッグを有効にします（2.40+ の `http://127.0.0.1:<port>` と旧バージョンの `https://` の双方に対応）。事前に純正ショートカットから起動していた場合は一度完全に終了してからカスタムショートカットで再起動してください。すでに起動中の場合は既存ウィンドウをフォーカスするだけで、強制再起動によって下書きが失われることはありません。

## 主な設定エントリー

- **設定 → 外観**：アプリ／トレイアイコンのモード切替、8 言語 UI（システム追従、English、简体中文、繁體中文、日本語、한국어、Español、Français、Deutsch）、Agent 計画言語の同期（CRLF 対応）、思考プロセス展開時のレート制限対策付き段落翻訳、ホーム画面のローカル利用状況カードと純正コンテキスト表示の置換。
- **設定 → プラグイン**：プラグイン更新、ワンクリックホットリロードとマスタースイッチ、Gemini 統合（実験的機能の注記とバックグラウンド予熱付き）、UI 拡張、**省電力設定**（バッテリー駆動時のすりガラス縮退・2.2Hz ステップドットと三点リーダー・ポーリング間引き）、純正版互換と修正スイッチ。
- **設定 → デスクトップペット**：独立した C++20 + D3D11 + DirectComposition ネイティブペット（WARP ソフトウェアフォールバックおよび高 DPI 自動対応）。ドロップダウンから 4 形態と電源モードを切り替えられます。デフォルト有効で、未導入時は起動時に導入ガイドが表示されます。
- **設定 → コンピュータ操作**：検証済みの Cua Driver `0.85.0` をオンデマンドで取得しアクセス範囲を設定します。詳細は [docs/ja/COMPUTER_USE.md](../docs/ja/COMPUTER_USE.md) を参照してください。
- **設定 → ショートカット**：ビュー切替ショートカットのカスタマイズ（既定は `Ctrl+Alt+G`）。再設定や無効化に対応します。

## ネイティブウィンドウとトレイアイコン

ランチャーは起動直後にランダムな `127.0.0.1` ポートでメインプロセス Inspector を開き、軽量なアイコンコントローラーを接続した直後に閉じます（タイムアウト保護付き）。コントローラーはホワイトリスト化されたアイコン列挙値のみを受け取り Electron ネイティブ API を呼び出すため、純正のトレイとメニューは維持されます。埋め込み Gemini ページはこのチャネルから完全に隔離されています。

注意：Windows はタスクバーにピン留めされたショートカットアイコンをキャッシュすることがあります。`Antigravity (customized)` から直接起動し、タスクバー上の実表示を確認することを推奨します。

## ログイン時自動起動について

- 現在のユーザーのレジストリ Run キー `AntigravityLocalCustomizations` は、サインイン時に待機状態のバックグラウンドヘルパーのみを起動し、Antigravity のメインウィンドウを自動で開くことはありません。
- 設定画面の「デスクトップログイン時に起動」は、ユーザーのスタートアップフォルダ内の `Antigravity Customizations.lnk` のみを個別に管理し、他のスタートアップ項目には影響しません。

## ローカルファイルパス

```text
%LOCALAPPDATA%\antigravity-plugin\          プラグインランタイムとアイコンリソース
%APPDATA%\antigravity-plugin\app.json       アプリ環境設定
%APPDATA%\antigravity-plugin\projects.json  プロジェクト別カスタムアイコンと配色
%APPDATA%\antigravity-plugin\session.json   前回のビュー状態
%APPDATA%\antigravity-plugin\installation.json
%APPDATA%\antigravity-plugin\bootstrap-state.json
%APPDATA%\antigravity-plugin\windows-icon-request.json
%APPDATA%\antigravity-plugin\windows-native-status.json
%APPDATA%\antigravity-plugin\helper.log
%APPDATA%\antigravity-plugin\launcher.log
```

公式設定は引き続き `%APPDATA%\Antigravity` に保存されます。埋め込み Gemini セッションは純正ログイン状態やシステムブラウザと完全に分離されているため、必要に応じてページ内でログインしてください。

## 更新と無効化

コード取得後、リポジトリディレクトリで `.\windows\install.ps1` を再実行するだけで更新できます（実行中のメインウィンドウを強制終了しません）。無効化と復元は次を実行します。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\antigravity-plugin\windows\disable.ps1"
```

これにより純正アイコンが復元され、プラグイン作成のショートカットとバックグラウンドヘルパーの Run キーが削除されてヘルパーが停止します。通常どおり Antigravity を再起動すれば純粋な純正状態に戻ります。個人設定とログインセッションはローカルに残ります。

## 検証境界

- 共通ロジック、Windows のパス／状態アダプター、ローカルループバック Inspector の接続・終了、PowerShell 構文チェックは CI の自動回帰テストでカバーされています。
- コンピュータ操作（Computer Use）は Windows x64 ドライバの展開と UI Automation ブリッジを実装済みですが、管理者昇格ウィンドウ・高 DPI マルチディスプレイ・画面ロック／リモートデスクトップ環境については引き続き実機フィードバックを募集中であり、現在は実験的機能として位置づけています。
