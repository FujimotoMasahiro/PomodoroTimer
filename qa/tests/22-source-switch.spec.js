// 再生中に音源プルダウンを切り替えたときの検証 (#38)。
//  - 再生中: 旧音源 (YouTube・BGM など) を止め、新しい音源をすぐ鳴らす
//  - 一時停止中・待機中: 何も鳴らさず、再開時に新しい音源で始まる
//  - YouTube から外したらワイプ (小窓) も閉じる
//  - IFrame API の読み込み中に切り替えても、読み込み後に YouTube が鳴り出さない
// 実 YouTube は使えないため iframe_api をフェイクに差し替える。
import { test, expect, gotoApp, audioState } from './fixtures.js';

const ID_A = 'aaaaaaaaaaa';
const URL_A = `https://www.youtube.com/watch?v=${ID_A}`;

// フェイク IFrame API。top.__ytApiHold = true の間は onYouTubeIframeAPIReady を呼ばず、
// top.__ytApiRelease() で呼ぶ (読み込みが遅い状況の再現用)。
const FAKE_IFRAME_API = `
(function () {
  var top = window.top;
  top.__ytPlayers = top.__ytPlayers || [];
  function Player(el, opts) {
    this.opts = opts || {};
    this.inPip = window !== top;
    this.videoId = this.opts.videoId || null;
    this.state = -1; this.calls = []; this.t = 0; this.muted = false;
    top.__ytPlayers.push(this);
    var self = this;
    setTimeout(function () { var ev = self.opts.events || {}; ev.onReady && ev.onReady({ target: self }); }, 0);
  }
  Player.prototype._set = function (s) { this.state = s; var ev = this.opts.events || {}; ev.onStateChange && ev.onStateChange({ data: s, target: this }); };
  Player.prototype.playVideo = function () { this.calls.push('play'); this._set(1); };
  Player.prototype.pauseVideo = function () { this.calls.push('pause'); this._set(2); };
  Player.prototype.loadVideoById = function (a) { var o = typeof a === 'object' ? a : { videoId: a }; this.videoId = o.videoId; this._set(1); };
  Player.prototype.cueVideoById = function (a) { var o = typeof a === 'object' ? a : { videoId: a }; this.videoId = o.videoId; this._set(5); };
  Player.prototype.getCurrentTime = function () { return this.t; };
  Player.prototype.seekTo = function (t) { this.t = t; };
  Player.prototype.getPlaybackRate = function () { return 1; };
  Player.prototype.setPlaybackRate = function () {};
  Player.prototype.getAvailablePlaybackRates = function () { return [1]; };
  Player.prototype.getVideoData = function () { return { video_id: this.videoId }; };
  Player.prototype.getPlayerState = function () { return this.state; };
  Player.prototype.getDuration = function () { return 300; };
  Player.prototype.getVolume = function () { return 100; };
  Player.prototype.setVolume = function () {};
  Player.prototype.isMuted = function () { return this.muted; };
  Player.prototype.mute = function () { this.muted = true; };
  Player.prototype.destroy = function () {};
  window.YT = { Player: Player, PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 } };
  var ready = function () { window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(); };
  if (window === top && top.__ytApiHold) top.__ytApiRelease = ready;
  else setTimeout(ready, 0);
})();
`;

function stubDocumentPip() {
  const stub = {
    window: null,
    async requestWindow() {
      const f = document.createElement('iframe');
      f.id = '__fake-pip';
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:320px;height:180px;z-index:99999';
      document.body.appendChild(f);
      const w = f.contentWindow;
      w.close = () => { try { w.dispatchEvent(new Event('pagehide')); } catch (_) {} f.remove(); };
      this.window = w;
      return w;
    },
  };
  Object.defineProperty(window, 'documentPictureInPicture', { configurable: true, value: stub });
}

async function openWithYouTube(page, { hold = false } = {}) {
  await page.addInitScript(stubDocumentPip);
  if (hold) await page.addInitScript(() => { window.__ytApiHold = true; });
  await gotoApp(page, {
    localStorage: {
      pomodoro_audio_source_settings: JSON.stringify({
        workSource: 'youtube',
        youtubeUrls: [{ url: URL_A, study: false }],
      }),
    },
  });
  await page.route('**/iframe_api*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_IFRAME_API }));
}

const mainYt = (page) => page.evaluate(() => {
  const p = (window.__ytPlayers || []).find((x) => !x.inPip);
  return p ? { state: p.state, calls: p.calls.slice() } : null;
});

async function startYouTube(page) {
  await openWithYouTube(page);
  await page.click('#start-btn');
  await expect.poll(async () => (await mainYt(page))?.state).toBe(1);
}

test.describe('音源プルダウンの切り替え (#38)', () => {
  test('再生中に YouTube → BGM: YouTube が止まり、作業中BGM がすぐ鳴る', async ({ page }) => {
    await startYouTube(page);
    await page.selectOption('#work-source', 'bgm');
    await expect.poll(async () => (await mainYt(page)).state).toBe(2);
    await expect.poll(async () => (await audioState(page, 'audioPlayer')).paused).toBe(false);
    await expect(page.locator('#active-source-label')).toHaveText('作業中BGM');
  });

  test('再生中に YouTube → 音なし: YouTube が止まる', async ({ page }) => {
    await startYouTube(page);
    await page.selectOption('#work-source', 'none');
    await expect.poll(async () => (await mainYt(page)).state).toBe(2);
    expect((await audioState(page, 'audioPlayer')).paused).toBe(true);
  });

  test('YouTube から外すとワイプ (小窓) も閉じる', async ({ page }) => {
    await startYouTube(page);
    await page.click('#yt-pip-btn');
    await expect(page.locator('#__fake-pip')).toHaveCount(1);
    await expect(page.locator('#yt-pip-btn')).toHaveText('ワイプを閉じる');
    await page.selectOption('#work-source', 'bgm');
    await expect(page.locator('#__fake-pip')).toHaveCount(0);
    await expect.poll(async () => (await mainYt(page)).state).toBe(2);
    await expect(page.locator('#yt-pip-btn')).toHaveText('ワイプで表示');
  });

  test('再生中に BGM → YouTube: BGM が止まり YouTube が鳴る', async ({ page }) => {
    await openWithYouTube(page);
    await page.selectOption('#work-source', 'bgm');
    await page.click('#start-btn');
    await expect.poll(async () => (await audioState(page, 'audioPlayer')).paused).toBe(false);
    await page.selectOption('#work-source', 'youtube');
    await expect.poll(async () => (await audioState(page, 'audioPlayer')).paused).toBe(true);
    await expect.poll(async () => (await mainYt(page))?.state).toBe(1);
  });

  test('一時停止中に切り替えても鳴らさず、再開時に新しい音源で始まる', async ({ page }) => {
    await startYouTube(page);
    await page.click('#pause-btn');
    await expect.poll(async () => (await mainYt(page)).state).toBe(2);
    await page.selectOption('#work-source', 'bgm');
    await page.waitForTimeout(400);
    expect((await audioState(page, 'audioPlayer')).paused).toBe(true);
    expect((await mainYt(page)).state).toBe(2);
    await page.click('#restart-btn');
    await expect.poll(async () => (await audioState(page, 'audioPlayer')).paused).toBe(false);
    expect((await mainYt(page)).state).toBe(2);
  });

  test('休憩中の音源を変えても、作業中の再生には影響しない', async ({ page }) => {
    await startYouTube(page);
    await page.selectOption('#break-source', 'none');
    await page.waitForTimeout(400);
    const yt = await mainYt(page);
    expect(yt.state).toBe(1);
    expect(yt.calls).not.toContain('pause');
  });

  test('YouTube の読み込み中に BGM へ切り替えたら、読み込み後も YouTube は鳴らない', async ({ page }) => {
    await openWithYouTube(page, { hold: true });
    await page.click('#start-btn');
    await expect.poll(() => page.evaluate(() => typeof window.__ytApiRelease)).toBe('function');
    await page.selectOption('#work-source', 'bgm');
    await expect.poll(async () => (await audioState(page, 'audioPlayer')).paused).toBe(false);
    await page.evaluate(() => window.__ytApiRelease());
    await page.waitForTimeout(400);
    const yt = await mainYt(page);
    expect(yt === null || yt.state !== 1).toBe(true);
  });

  test('YouTube の読み込み中に一時停止したら、読み込み後も鳴らない', async ({ page }) => {
    await openWithYouTube(page, { hold: true });
    await page.click('#start-btn');
    await expect.poll(() => page.evaluate(() => typeof window.__ytApiRelease)).toBe('function');
    await page.click('#pause-btn');
    await page.evaluate(() => window.__ytApiRelease());
    await page.waitForTimeout(400);
    const yt = await mainYt(page);
    expect(yt === null || yt.state !== 1).toBe(true);
    // 再開すれば鳴る
    await page.click('#restart-btn');
    await expect.poll(async () => (await mainYt(page))?.state).toBe(1);
  });
});
