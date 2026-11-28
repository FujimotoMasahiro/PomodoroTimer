// 音源切替・ワイプの spec で共有する、フェイクの YouTube IFrame API と Document PiP のスタブ。

// フェイク IFrame API。top.__ytApiHold = true の間は onYouTubeIframeAPIReady を呼ばず、
// top.__ytApiRelease() で呼ぶ (読み込みが遅い状況の再現用)。
export const FAKE_IFRAME_API = `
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

export function stubDocumentPip() {
  window.__pipRequests = 0;
  const stub = {
    window: null,
    async requestWindow() {
      window.__pipRequests++;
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
