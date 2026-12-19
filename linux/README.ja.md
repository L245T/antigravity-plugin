<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <strong>日本語</strong> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Linux インストール・利用ガイド（x86-64 & ARM64）

クイックスタートは [メイン README](../README.ja.md)、全設定項目は [設定リファレンス](../docs/ja/CONFIGURATION.md) を参照してください。

## 検証済み環境と依存関係

- 公式 Antigravity Linux `x86-64` / `ARM64` AppImage。
- 実機検証ベースライン：Zorin OS（GNOME Shell 46、Wayland、Zorin タスクバーおよび AppIndicator）。
- Node.js **22+**（組み込みの `fetch` と `WebSocket` が必要）。
- Python 3（PyGObject/Gio 付き）、ユーザーレベル `systemd` セッション、`update-desktop-database`、`gtk-update-icon-cache`。ネイティブデスクトップペットは X11 + EGL/GLES3 + Cairo/Pango を使用します。

プラグインはローカルループバックのデバッグポート経由でレンダリング層に接続し、検出されたアプリランチャーと管理対象の自動起動エントリにローカルデバッグ引数を明示的に付与します。トレイアイコンはデスクトップ環境に応じて自動判定されますが、すべての Linux トレイ実装での動作を保証するものではありません。

## インストール

あらかじめ最新版の公式 Antigravity AppImage を配置してください。自動検出ではまず XDG のユーザー／システムディレクトリ内の `.desktop` ランチャーを確認します（システム側ランチャーは直接書き換えず、ユーザーレベルのオーバーライドのみ生成します）。見つからない場合は `~/.local/opt`、`~/.local/bin`、`~/Applications`、`~/AppImages`、ダウンロードフォルダを探索します（候補が一意の場合のみランチャーを自動生成し、複数バージョンが混在する場合は推測しません）。

パスを明示的に指定する場合は `systemctl --user edit antigravity-plugin.service` を実行して以下を追記します。

```ini
[Service]
Environment="AGPA_APPIMAGE=/absolute/path/Antigravity.AppImage"
Environment="AGPA_DESKTOP_FILE=/absolute/path/antigravity.desktop"
```

保存後、`systemctl --user restart antigravity-plugin.service` を実行します。ランチャーにデバッグ引数がまだ含まれていない場合、プラグインが `--remote-debugging-address=127.0.0.1 --remote-debugging-port=0` を自動追加し、無効化時に元へ戻します。

> 注意：公式 AppImage の自動更新による再起動時にローカルデバッグ引数が抜けることがあります。プラグインからデスクトップ通知が出た場合は作業内容を保存し、メニューから **終了（Quit）** したうえでアプリメニューから再起動すると再接続されます。

リポジトリをクローンしてインストールします。

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

起動ごとにローカルリポジトリの変更を自動同期する場合：

```bash
./linux/install.sh --source-sync
~/.local/share/antigravity-plugin/linux/start.sh
```

リポジトリから `./linux/start.sh` を直接実行した場合も初回自動インストールが走り、ファイル変更がなければスキップされます。アプリ内で更新済みの新しいバージョンをダウングレードすることはありません。インストールに `root` 権限や追加の npm 依存関係は不要です。バックグラウンドサービスの状態確認は次のとおりです。

```bash
systemctl --user status antigravity-plugin.service
journalctl --user -u antigravity-plugin.service -n 30 --no-pager
```

インストール後はアプリランチャーから Antigravity を起動してください（デバッグ引数なしで起動していた場合は一度完全に終了してから開き直します）。

## 主な設定エントリー

- **設定 → 外観**：アプリ／トレイアイコンモード、8 言語 UI（システム追従および 8 言語）、Agent 計画言語同期と思考プロセス展開時のレート制限対策付き段落翻訳、ホーム画面のローカル利用状況カードと純正コンテキスト表示の置換。
- **設定 → プラグイン**：プラグイン更新、ホットリロードとマスタースイッチ、Gemini 統合（実験的機能）とバックグラウンド予熱、UI 拡張、**省電力設定**（バッテリー駆動時のすりガラス縮退・2.2Hz ステップドットと三点リーダー・ポーリング間引き）、純正版互換と修正スイッチ。
- **設定 → デスクトップペット**：独立した C++20 + X11/EGL/GLES3 + Cairo/Pango ネイティブ多言語右クリックメニュー付きデスクトップペット。全画面時の自動退避、ドロップダウンによる 4 形態・電源モード切替、バッテリー駆動時の 8fps ピクセル 2D 降格に対応します。
- **設定 → コンピュータ操作**：公式 Linux `x86-64`/`ARM64` 向け Cua Driver `0.77.0` をオンデマンドで導入します。詳細は [docs/ja/COMPUTER_USE.md](../docs/ja/COMPUTER_USE.md) を参照してください。
- **設定 → ショートカット**：ビュー切替ショートカットのカスタマイズ（既定は `Ctrl+Alt+G`）。

## 動的アイコンの仕組み

プラグインは純正アプリの識別子と安定したアイコンパスを維持しつつ、元のアイコンをバックアップして復元可能にしています。GNOME のアイコンキャッシュ問題に対しては、バックグラウンドヘルパーが現在のテーマを継承する空の一時テーマへ一瞬切り替えて戻すことで、Shell を再起動せずにキャッシュを透過更新します。トレイアイコンは Zorin/GNOME AppIndicator の `custom-icons` 経由で Antigravity のインジケーター ID に一致する項目のみ差し替え、他アプリのインジケーターを保持します。

## ローカルファイルパス

```text
~/.local/share/antigravity-plugin/       プラグインランタイムとアイコンリソース
~/.config/antigravity-plugin/projects.json
~/.config/antigravity-plugin/app.json
~/.config/antigravity-plugin/session.json  前回のビュー状態
~/.config/antigravity-plugin/icon-originals/
~/.config/antigravity-plugin/asset-originals/
~/.config/antigravity-plugin/tray-settings-original.json
~/.config/antigravity-plugin/installation.json
~/.config/antigravity-plugin/bootstrap-state.json
~/.config/systemd/user/antigravity-plugin.service
~/.config/autostart/antigravity-plugin.desktop  自動起動有効時のみ存在
~/.config/Antigravity/Partitions/agpa-gemini/   独立した Gemini Web セッション
```

公式 AppImage、プロジェクトファイル、会話データベースは一切変更されません。元のアイコンを正確に復元できるよう、`icon-originals/` は手動削除しないでください。

## 更新と無効化

最新コードを取得後、`./linux/install.sh` を再実行するだけで更新できます。無効化とアイコン復元は次を実行します。

```bash
./linux/disable.sh
```

無効化によりバックグラウンドサービスが停止し、自動起動エントリが削除されます。環境設定・アイコンバックアップ・Gemini のログイン状態は保持されます。実行前に未送信の Gemini 下書きを保存しておいてください。
