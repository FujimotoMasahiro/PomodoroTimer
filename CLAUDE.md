# CLAUDE.md

ポモドーロタイマー（静的サイト）の開発ガイド。

## 構成
- `index.html` … 画面。Bootstrap 5（CDN）。
- `PomodoroTimerController.js` … 状態機械（`STATUS_ENUM`）・ボタン制御・音源切替・YouTube 再生リスト・Wake Lock・拡張モーダル。
- `MusicManager.js` … `MusicManager`（audio 要素）/ `VoicyManager`（iframe）/ `YouTubeManager`（IFrame API）/ `LocalMediaManager`（ローカルの音源・動画。先頭を再生し終わったら末尾へ回す「ロケットえんぴつ式」）。
- `pip.html` … YouTube のワイプ表示 (Document Picture-in-Picture) の小窓に読み込む中継ページ。小窓は about:blank 扱いで YouTube を直接埋め込むとエラー 153 になるため、同一オリジンのこのページの中で再生する。
- `extension/` … Chrome 拡張。YouTube タブの一括追加と、見終わった動画の再生履歴への記録 (履歴書き込み API は存在しないため、バックグラウンドタブで実再生する)。
- `qa/` … QA / Playwright 一式（**アプリ本体ではない**）。`qa/README.md` 参照。

## 🔁 QAルール（必須・このリポジトリの取り決め）

**アプリのソース（`index.html` / `PomodoroTimerController.js` / `MusicManager.js` / `extension/` 配下）を修正したら、修正完了後に必ず再検証する。ただし範囲は「今回の変更に影響する spec」に限る（下記）。**

### 実行範囲: 変更箇所に影響する spec だけ（2026-08-29 決定）

**全件実行（`npx playwright test` の引数なし）はしない。** 工数削減のため、既存機能の
回帰テストは回さず、**今回いじった箇所に影響する spec だけ**をファイル指定で実行する。

```bash
cd qa && npx playwright test tests/13-local-media.spec.js   # 例: ローカル再生を直したとき
```

対象 spec の選び方:
- 変更した機能に対応する spec（下の対応表）。
- 変更で**壊れうる** spec（同じ DOM / localStorage キー / 共通 fixture を触る場合）。
  例: `index.html` のレイアウトを変えた → `_explore-newfeatures.spec.js`。
  `tests/fixtures.js` を変えた → その fixture を使う spec は影響範囲なので回す。
- 新しい挙動を足したら、**その挙動の spec を新規に足す**（既存 spec の素通りを防ぐ）。
  可能なら「入れた実装を一時的に外すと落ちるか」を 1 回だけ確かめて検出力を確認する。

spec 対応表:
| 変更した場所 | 回す spec |
| --- | --- |
| タイマーの状態機械・ボタン | `01-timer-buttons` / `04-timer-drift` |
| 音源切替・BGM | `02-audio-sources` / `10-bgm-playback-rate-lock` / `22-source-switch`（再生中の音源プルダウン切替） |
| YouTube 再生リスト・モード | `03-youtube-queue` / `05-youtube-mode-progress` |
| ワイプ全般（`openWipe` / `autoOpenWipe` / 出すタイミング `#wipe-mode`・`openTimerPip` / `renderTimerPips`・YouTube ワイプへの残り時間の重ね表示） | `22-timer-pip` / `15-youtube-pip` / `23-youtube-pip-break`（YouTube を止めたら動画のワイプをタイマー表示に切替） |
| YouTube のワイプ表示 (PiP)・`pip.html` | `15-youtube-pip`（再生キューも触るなら `03-youtube-queue` / `05-youtube-mode-progress`） |
| ローカルファイル再生・一覧 | `13-local-media`（音源切替も触るなら `02-audio-sources`） |
| 画面レイアウト・サイドバー | `_explore-newfeatures` / `17-gcal-removed` |
| `<head>` のメタ情報・Voicy の既定 URL | `18-public-defaults`（Voicy 再生も触るなら `02-audio-sources`） |
| デスクトップ通知（設定スイッチ・フェーズ切替時の通知） | `19-desktop-notifications`（状態機械も触るなら `01-timer-buttons` / `04-timer-drift`） |
| 状態ごとの色・リング・次のフェーズの案内・タブ名・Space キー（`updatePhaseUI` / `body[data-phase]`） | `21-phase-ui`（状態機械も触るなら `01-timer-buttons` / `04-timer-drift`） |
| 動画まわりのレイアウト（設定の引き出し・再生リストのサムネイル列 `#yt-strip`・シアター表示 `body.theater` / `pomodoro_theater` / t キー） | `25-video-layout` / `26-yt-strip-reorder`（サムネイル列のドラッグ並べ替え）/ `_explore-newfeatures`（ローカルの一覧も触るなら `13-local-media`） |
| SEO（title / OGP / 構造化データ・`robots.txt` / `sitemap.xml`・画面下の説明文と FAQ）・GA4 イベント（`trackEvent`） | `24-seo`（`<head>` も触るなら `18-public-defaults`） |
| 拡張アイコンの残り時間表示（`TIMER_STATE` 送信・`extension/timer-icon.js`） | `20-extension-timer-icon`（状態機械も触るなら `01-timer-buttons` / `04-timer-drift`） |
| 拡張アイコンの YouTube タブ取り込み（`extension/background.js` の `collectYouTubeTabs`・全ウィンドウ / アプリ窓のタイマー探索） | `27-extension-all-windows`（実際の `extension/` を読み込む。ページ側フックも触るなら `03-youtube-queue`） |

ハマりどころ:
- 設定は**選んでいる音源の分だけ**表示する。spec で Voicy URL / YouTube 一覧 /
  ローカル一覧を触るときは、先に `#work-source` などでその音源を選ぶこと。
- 設定パネル（`#panel-settings`、ヘッダーの「設定」で開閉）は既定で畳まれ、畳んでいる間は `.settings-col` ごと非表示。`gotoApp` が `pomodoro_sidebar_panels` を
  seed して開いた状態から始める（`openSettings: false` で素の状態にできる）。
- ローカルファイルの一覧は IndexedDB (`pomodoro-local-media`) に保存する。
  書き込みは非同期なので、リロードを挟む spec は保存完了を待ってから reload する。
- Playwright の Chromium は `showOpenFilePicker` を**実装している**。フォールバック経路
  （`<input type="file">`）を試すときは `delete window.showOpenFilePicker` してから開く。

手順:
1. 開発エージェント（メイン）が修正を実装し、自分でビルド/起動の最低限確認をする。
2. **修正完了次第**、上の基準で選んだ spec だけを実行する。
   - テスター（`pomodoro-tester`）に依頼する場合も**範囲を明示して**渡す（対話では `@pomodoro-tester`）。
3. テスターは**バグを直さず**構造化レポート（`qa/reports/REPORT-YYYY-MM-DD.md`）で返す。
4. レポートを受けて開発エージェントが修正 → 再びテスターへ。**緑になるまでこのループを回す。**

全件実行してよいのは、本人から明示的に依頼されたときだけ。

役割分担（厳守）:
- **テスターはアプリのソースを絶対に修正しない**（読み取り＋テストのみ。書き込みは `qa/` 配下だけ）。アプリの修正はすべて開発エージェントが行う。
- 仕様が曖昧な指摘は、テスターが「要・認識合わせ」として質問 → 開発エージェントが期待挙動を確定してからテストに反映。
- 判断軸は常に **UX 体験の最適化**。

詳細なエージェント定義は `.claude/agents/pomodoro-tester.md`、テスト手順・連携テンプレは `qa/README.md`。

## テスト実行メモ
- 静的サーバはポート 5500（`qa/playwright.config.js` の webServer が `python3 -m http.server 5500` を起動、既存の Live Server があれば再利用）。
- Google カレンダー連携は 2026-11-23 に廃止した（issue #21）。起動時に旧 `pomodoro_gcal_*` キーを削除する。
- 外部依存（gtag / YouTube IFrame API・サムネ / Voicy）は `qa/tests/fixtures.js` でブロックして決定論化。実 YouTube/Voicy・Wake Lock は `cd qa && npm run test:headed` で手動確認。
