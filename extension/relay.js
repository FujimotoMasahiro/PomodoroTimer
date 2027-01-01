// PomodoroTimer ページ (MAIN world) と拡張の service worker を橋渡しする中継スクリプト。
//
// content.js は world:"MAIN" で走るためページ JS から同期的に見える代わりに
// chrome.runtime.* を触れない。逆にこのファイルは既定の ISOLATED world で走るので
// chrome.runtime.sendMessage が使える。両者を window.postMessage で繋ぐ。
//
// ページ側 → 拡張:
//   window.postMessage({ __pomodoroYt: true, type: 'TIMER_STATE',
//                        phase, paused, endTime, remainingSeconds }, '*')

window.addEventListener('message', (ev) => {
    // 同一ウィンドウ発の自前メッセージだけを受ける (他オリジンの iframe を無視)
    if (ev.source !== window) return;
    const data = ev.data;
    if (!data || data.__pomodoroYt !== true) return;
    if (data.type !== 'TIMER_STATE') return;

    try {
        chrome.runtime.sendMessage({
            type: 'TIMER_STATE',
            phase: data.phase,
            paused: !!data.paused,
            endTime: data.endTime,
            remainingSeconds: data.remainingSeconds,
        }).catch(() => { /* service worker 起動中などは次の tick で送り直される */ });
    } catch (_) { /* 拡張の更新直後は同期 throw する */ }
});
