<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <strong>日本語</strong> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# macOS インストール・利用ガイド

Apple Silicon（`arm64`）および Intel（`x64`）Mac 向けの [Antigravity Plugin](../README.ja.md) ガイドです。

## 事前準備

- 公式の **Google Antigravity** macOS クライアントがインストール済みであること（既定は `/Applications/Antigravity.app` または `~/Applications/Antigravity.app`）。
- Node.js の個別インストールは不要です。バックグラウンドプロセスは Antigravity に同梱された Electron の Node ランタイム（`ELECTRON_RUN_AS_NODE=1`）を直接利用します。
- 公式の `Antigravity.app`、`app.asar`、コード署名、会話データベースは一貫して読み取り専用のまま保たれます。

## インストール

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh macos/build-app.sh
./macos/install.sh --launch
```

主なオプション：

- `--app-path "/path/to/Antigravity.app"`：カスタム配置した公式クライアントのパスを指定します。
- `--source-sync`：`~/Applications/Antigravity (Customized).app` を現在のローカルリポジトリに紐付けます。以降、ソースコードを取得・編集した際はアプリを再起動するか「ホットリロード」を押すだけで差分同期され、`install.sh` を再実行する必要はありません。
- `--no-app-wrapper` / `--no-launchd`：ラッパー `.app` またはバックグラウンド LaunchAgent の作成をスキップします。

### 独立した `.app` / `.dmg` のセルフビルド

`Antigravity (Customized).app` はランタイムと `macos/bootstrap.cjs` を内蔵しており、初回起動時やファイル更新時に `~/Library/Application Support/antigravity-plugin/runtime` へ自動同期されます。アプリ内で既に更新された新しいバージョンを上書きしないダウングレード防止機能も備えています。

```bash
./macos/build-app.sh --output ./dist --dmg
# Apple Developer ID で署名する場合：
./macos/build-app.sh --output ./dist --sign "Developer ID Application: Your Name (TEAMID)" --dmg
```

## 日常の起動方法

インストール完了後は、次のいずれかの方法で **Antigravity (Customized)** を起動してください。

- Spotlight（`Cmd+Space`）で `Antigravity (Customized)` と入力
- Finder から `~/Applications/Antigravity (Customized).app` を開く
- ターミナルで `./macos/start.sh` を実行

> 純正の `/Applications/Antigravity.app` を直接開くとローカルデバッグ引数（`--remote-debugging-port=0`）が付与されず、プラグインは接続されません。純正版が起動中の場合は、一度 `Cmd+Q` で完全に終了してから `Antigravity (Customized)` を起動してください。

## macOS 固有の仕様

- **8 言語 UI と思考プロセスの翻訳**：システム追従および 8 言語の UI 表示に加え、Agent の計画言語同期と、思考プロセス展開時の Google Translate レート制限対策付き段落翻訳をサポートします。
- **ネイティブ 3D/2D デスクトップペット**：独立した Swift + Metal 4×MSAA ユニバーサルバイナリ（`arm64` & `x64`、Apple Developer ID 署名・公証済み）で動作します。Prism・Gemini Spark・Ferro・Mobius の 4 形態、四芒星 Subagent 伴星、バッテリー駆動時の 8fps ピクセル 2D 自動切替、吹き出しのシングルクリックによるメインウィンドウ呼び出しに対応しています。デフォルトで有効であり、未導入の場合は起動時にガイドダイアログが表示されます。
- **アプリ全体のバッテリー省電力モード**：**設定 → プラグイン → 省電力設定** から独立して切り替えられます。`pmset` でバッテリー駆動を検知すると、アプリ全体のすりガラス効果を単色カード背景へ置換し、60fps シマーを 2.2Hz ステップドットと三点リーダーに切り替え、降雪描画とバックグラウンドポーリングの頻度を下げます。
- **動的 Dock アイコンとメニューバートレイアイコン**：起動直後にローカル一時 Inspector（`--inspect=127.0.0.1:0`、接続後ただちに終了）を経由してカラーの Dock アイコンと単色テンプレートのメニューバーアイコンを同期します。
- **Gemini 統合（実験的機能）**：**設定 → プラグイン → Gemini 統合** で管理します。デフォルトで埋め込み Gemini ページをバックグラウンド予熱し、メイン画面に戻ると右上のボタンが自動で **Antigravity** に切り替わります。
- **バックグラウンド常駐とログイン時自動起動**：標準のユーザーレベル LaunchAgent で管理されます。
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **コンピュータ操作（Computer Use）**：公式の macOS ユニバーサルバイナリ `cua-driver-rs-0.85.0-darwin-universal-binary.tar.gz` を自動取得・検証して直接実行します。設定画面には**アクセシビリティ**と**画面収録とシステムオーディオ録音**のシステム設定ショートカットボタンを備えています。詳細は [docs/ja/COMPUTER_USE.md](../docs/ja/COMPUTER_USE.md) を参照してください。
- **外部ブラウザ**：`/Applications` と `~/Applications` 内の Chrome、Brave、Edge、Vivaldi、Opera、Chromium を自動検出し、Playwright 拡張モードとリモートデバッグモードの両方に対応します。詳細は [docs/ja/BROWSER_USE.md](../docs/ja/BROWSER_USE.md) を参照してください。
- **プラグイン更新**：`L245T/antigravity-plugin` の `darwin-universal` リリースパッケージに基づく更新確認と安全なロールバックに対応しています。詳細は [docs/ja/UPDATES.md](../docs/ja/UPDATES.md) を参照してください。

## ローカルデータディレクトリ

- プラグイン設定・状態：`~/Library/Application Support/antigravity-plugin/`
- プラグインランタイム：`~/Library/Application Support/antigravity-plugin/runtime/`
- 公式 Antigravity データ（読み取り専用・無改変）：`~/Library/Application Support/Antigravity/`

## 無効化と復元

```bash
./macos/disable.sh
```

このスクリプトはバックグラウンドデーモンを停止し、LaunchAgent を削除して純正アイコンを復元します。個人の環境設定と Gemini のログイン状態は保持されます。
