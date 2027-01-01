# PomodoroTimer 拡張機能

PomodoroTimer の残り時間を、ツールバーのアイコンに表示する Chrome 拡張機能 (Manifest V3)。

対象 PomodoroTimer: <https://pomodorotimer.manabicodelab.com/>（旧 URL <https://fujimotomasahiro.github.io/PomodoroTimer/> も対象）

## インストール (開発者モード)

1. Chrome (または Edge / Brave 等の Chromium 系) で `chrome://extensions/` を開く
2. 右上の **「デベロッパーモード」** を ON
3. **「パッケージ化されていない拡張機能を読み込む」** をクリック
4. このリポジトリの `extension/` ディレクトリを選択
5. PomodoroTimer を開いていた場合は、ページをリロードする

ツールバーにアイコンが出ていない場合は、パズルアイコン (拡張機能メニュー) からピン留めする。

## 動作仕様

PomodoroTimer のタイマーが動いている間、ツールバーの拡張アイコンを残り時間の表示に差し替える。

- アイコンの上段に「分」、下段に「秒」を 2 段で描く (例: `24` / `59` → 24:59)。
  Chrome のバッジ (`setBadgeText`) は 4 文字程度しか入らず `24:59` が切れるため、
  アイコン画像そのものを `OffscreenCanvas` で描いて `chrome.action.setIcon` で差し替えている。
- 背景色でフェーズを区別する: 作業中 = 青 / 休憩中・長時間休憩中 = 緑 / 一時停止中 = 黄。
- マウスを乗せると「作業中 残り 24:59」のように 1 行のツールチップが出る。
- 待機中に戻したとき・PomodoroTimer タブを閉じた / リロードしたときは元のアイコンに戻る。
- 仕組み: ページ (`PomodoroTimerController.js`) が状態変化時と毎秒 `TIMER_STATE` を
  `postMessage` → `relay.js` → service worker (`timer-icon.js`) へ中継。動作中は終了時刻から
  service worker 側でも毎秒計算し直すため、ページがバックグラウンドで間引かれても表示は進む。
  一時停止中の状態は `chrome.storage.session` に残し、service worker の休止後も復元する。
- `content.js` が PomodoroTimer ページの MAIN world で `window.__POMODORO_YT_EXTENSION__` を立て、
  ページはこれがあるときだけ状態を送る。

YouTube タブの一括追加と再生履歴への記録は 0.5.0 で廃止した (issue #74)。

## ファイル構成

```
extension/
├── manifest.json  # MV3 マニフェスト
├── timer-icon.js  # service worker (残り時間のアイコン表示)
├── content.js     # PomodoroTimer ページに注入されるインストールマーカー (MAIN world)
├── relay.js       # ページ → service worker の橋渡し (ISOLATED world)
├── icons/         # 拡張アイコン (16/48/128)
└── README.md      # このファイル
```

## プライバシー

外部サーバーへの通信は一切なく、個人情報・利用データの収集もしません。
すべての処理はブラウザ内で完結します。
