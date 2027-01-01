// MusicManager.js

/**
 * MusicManagerクラス
 * 
 * このクラスは、ポモドーロタイマーにおける音楽の再生機能を管理します。
 * 作業中、休憩中、長時間休憩中の各状態に対して異なる音楽を設定し、
 * 状態が切り替わるたびに自動的に音楽を再生する仕組みを提供します。
 * 
 * 主な機能:
 * - 各状態ごとに異なる音楽を設定可能。
 * - 音楽の音量を個別に調整可能。
 * - 設定をlocalStorageに保存し、次回ロード時に復元。
 * - 状態の切り替えに応じた自動再生と停止。
 */
export class MusicManager {
    constructor(audioPlayerElement) {
        this.state = {
            work: { audio: null, volume: 1.0 },
            shortBreak: { audio: null, volume: 1.0 },
            longBreak: { audio: null, volume: 1.0 },
        };
        this.currentState = null;
        this.localStorageKey = "pomodoro_music_settings";
        this.loadSettings();

        // <audio>要素を取得
        this.audioPlayer = audioPlayerElement;

        // 一部のブラウザ拡張 (再生速度コントローラ = Global Speed / Video Speed
        // Controller 等) は、ページ上の全メディア要素に同じ再生速度を一括適用する。
        // そのため作業中に YouTube の速度を変えると、休憩 BGM の <audio> まで
        // 同じ速度になってしまう。BGM は常に等速で流したいので、再生速度を 1.0 に
        // ロックし、外部から書き換えられても即座に 1.0 へ戻す。
        this._lockPlaybackRate();
    }

    // BGM の再生速度を常に等速 (1.0) に固定する。
    // preservesPitch も true にしておき、万一速度が変わってもピッチは保つ。
    _lockPlaybackRate() {
        const el = this.audioPlayer;
        if (!el) return;
        const enforce = () => {
            try {
                if ('preservesPitch' in el) el.preservesPitch = true;
                if (el.playbackRate !== 1) el.playbackRate = 1;
            } catch (_) { /* 未対応環境は無視 */ }
        };
        enforce();
        // 外部 (拡張機能等) が速度を書き換えると ratechange が飛ぶので、その場で戻す。
        // 自分で 1.0 に戻したときは playbackRate===1 なので再設定されず、無限ループしない。
        el.addEventListener('ratechange', enforce);
    }

    /**
     * localStorageから設定を読み込むメソッド。
     * 
     * 目的:
     * 保存された音楽設定（音量や音楽ソース）をlocalStorageから取得し、
     * 現在の状態に反映させます。
     * 
     * 引数:
     * なし。
     * 
     * 戻り値:
     * なし。
     */
    loadSettings() {
        const savedSettings = localStorage.getItem(this.localStorageKey);
        if (savedSettings) {
            const parsedSettings = JSON.parse(savedSettings);
            for (const state in this.state) {
                if (parsedSettings[state]) {
                    this.state[state] = {
                        audio: this.createAudio(parsedSettings[state].audioSrc),
                        volume: parsedSettings[state].volume
                    };
                    if (this.state[state].audio) {
                        this.state[state].audio.volume = this.state[state].volume;
                    }
                }
            }
        }
    }

    /**
     * 設定をlocalStorageに保存するメソッド。
     * 
     * 目的:
     * 現在の音楽設定（音楽のソースと音量）をlocalStorageに保存します。
     * この保存により、次回アプリケーションを起動した際に、
     * ユーザーが設定した状態を復元することが可能です。
     * 
     * 引数:
     * なし。
     * 
     * 戻り値:
     * なし。
     */
    saveSettings() {
        const settingsToSave = {};
        for (const state in this.state) {
            settingsToSave[state] = {
                audioSrc: this.state[state].audio ? this.state[state].audio.src : null,
                volume: this.state[state].volume
            };
        }
        localStorage.setItem(this.localStorageKey, JSON.stringify(settingsToSave));
    }

    // Create audio object
    createAudio(src) {
        if (!src) return null;
        const audio = new Audio(src);
        audio.loop = true;
        return audio;
    }

    // Set music for a specific state
    setMusic(state, src) {
        if (!this.state[state]) return;
        if (this.state[state].audio) {
            this.state[state].audio.pause();
        }
        this.state[state].audio = this.createAudio(src);
        this.saveSettings();
    }

    // Set volume for a specific state
    setVolume(state, volume) {
        if (!this.state[state]) return;
        this.state[state].volume = volume;
        if (this.state[state].audio) {
            this.state[state].audio.volume = volume;
        }
        this.saveSettings();
    }

    /**
     * 現在の状態に基づいて音楽を再生するメソッド。
     * 
     * 目的:
     * 指定された状態に対応する音楽を再生します。他の状態で音楽が再生中の場合、
     * それを停止し、新しい状態の音楽を再生します。
     * 
     * 引数:
     * @param {string} state - 再生する音楽の状態名（例: "work", "shortBreak", "longBreak"）。
     * 
     * 動作フロー:
     * 1. 指定された状態に対応するaudioオブジェクトを確認。
     * 2. 現在の状態で音楽が再生中であれば停止。
     * 3. 指定された状態の音楽を再生し、currentStateを更新。
     * 
     * 戻り値:
     * なし。
     */
    play(state) {
        // if (!this.state[state] || !this.state[state].audio) return;
        // if (this.currentState && this.state[this.currentState].audio) {
        //     this.state[this.currentState].audio.pause();
        // }
        // this.currentState = state;
        // this.state[state].audio.play();
        // 拡張機能が付けた再生速度が残っていることがあるため、再生開始時に等速へ戻す。
        if (this.audioPlayer) {
            try {
                if ('preservesPitch' in this.audioPlayer) this.audioPlayer.preservesPitch = true;
                this.audioPlayer.playbackRate = 1;
            } catch (_) { /* 未対応環境は無視 */ }
        }
        this.audioPlayer.play(); // 再生
    }

    // Stop current music
    stop() {
        // if (this.currentState && this.state[this.currentState].audio) {
        //     this.state[this.currentState].audio.pause();
        //     this.currentState = null;
        // }
        this.audioPlayer.pause(); // 一時停止
        this.audioPlayer.currentTime = 0; // 再生位置をリセット
    }
}

// Example Usage:
// const musicManager = new MusicManager();
// musicManager.setMusic("work", "work-music.mp3");
// musicManager.setVolume("work", 0.8);
// musicManager.play("work");

/**
 * VoicyManagerクラス
 *
 * Voicy の埋め込み iframe を動的に挿入し、再生位置を保ったまま表示制御する。
 * Voicy はクロスオリジン埋め込みで postMessage API を公開していないため、
 * 再生位置をブラウザ側から操作できない。
 * フェーズ切替 (作業中⇔休憩中) のたびに iframe を破棄すると、その都度先頭から
 * 読み込み直しになって途中から聴けなくなるため、stop() では iframe を DOM に残し、
 * 表示側 (wrapper) の display:none で視覚的にのみ隠す方針とする。
 * URL が切り替わった場合だけ play() 内で iframe を差し替える。
 *
 * Voicy プレイヤーの内部コンテンツは固定幅 (デスクトップレイアウト) で、
 * iframe を width=100% にしても中身が横スクロールしてしまう。
 * そこで iframe に「自然幅」を物理的に与え、CSS zoom でコンテナ幅にフィットさせる。
 */
export class VoicyManager {
    constructor(containerElement) {
        this.container = containerElement;
        this.currentUrl = null;
        // iframe は Voicy デスクトップレイアウトが余裕で収まる物理幅を与え、
        // CSS zoom でコンテナ幅に合わせて縮小表示する。
        this.naturalWidth = 1200;
        this.naturalHeight = 400;
        this._resizeHandler = () => this.rescale();
        if (typeof window !== 'undefined') {
            window.addEventListener('resize', this._resizeHandler);
        }
    }

    play(url) {
        if (!this.container) return;
        if (!url) {
            // URL 未設定: iframe を出さず、設定欄への案内だけ表示する
            this.container.style.overflow = '';
            this.container.innerHTML = '<p class="text-muted mb-0 py-3 text-center voicy-empty-note">設定の「Voicy URL」に聴きたいチャンネルの URL を入力してください。</p>';
            this.currentUrl = null;
            return;
        }
        if (this.currentUrl === url && this.container.querySelector('iframe')) return;
        this.container.style.overflow = 'hidden';
        this.container.innerHTML = `<iframe src="${url}" allow="autoplay; encrypted-media" frameborder="0" title="Voicy Player" style="border:0; display:block;"></iframe>`;
        this.currentUrl = url;
        this.rescale();
    }

    rescale() {
        if (!this.container) return;
        const iframe = this.container.querySelector('iframe');
        if (!iframe) return;
        const containerWidth = this.container.clientWidth || this.naturalWidth;
        const zoomLevel = containerWidth / this.naturalWidth;
        iframe.style.width = this.naturalWidth + 'px';
        iframe.style.height = this.naturalHeight + 'px';
        iframe.style.zoom = zoomLevel;
    }

    stop() {
        // iframe を DOM から取り除くとフェーズ切替時に毎回読み込み直され、
        // 途中から再生できなくなる。そのため stop() では iframe を保持し、
        // 表示/非表示は呼び出し側 (wrapper の display:none) に任せる。
        // URL が変わった場合は play() 側で iframe が差し替えられる。
        // 別音源へ切替えるなど物理的に止めたい場合は destroy() を使う。
    }

    destroy() {
        if (!this.container) return;
        this.container.innerHTML = '';
        this.container.style.overflow = '';
        this.currentUrl = null;
    }
}

/**
 * YouTubeManagerクラス
 *
 * YouTube IFrame Player API を用いて作業 BGM などとして YouTube 動画を埋め込み、
 * フェーズ切替に応じて再生/一時停止を JS から制御する。
 *
 * Voicy と異なり postMessage API (= 公式の Player API) が利用できるため、
 * iframe を破棄せずに playVideo() / pauseVideo() / loadVideoById() で制御し、
 * 再生位置を保ったまま作業中 ⇔ 休憩中 を行き来できる。
 *
 * - API スクリプトは最初の play() 呼び出し時に遅延ロードする。
 * - 同一 videoId のときは playVideo() のみで再開し、URL が変わったら
 *   loadVideoById() で動画を差し替える (iframe 自体は再生成しない)。
 * - ループは指定しない (ユーザー指定: loop=OFF)。
 */
export class YouTubeManager {
    constructor(containerElement, options = {}) {
        this.container = containerElement;
        this.player = null;
        this.currentVideoId = null;
        this._apiPromise = null;
        // 再生キュー: 動画 ID の配列。先頭から順に再生し、ENDED イベントで次へ進む。
        this.queue = [];
        this.currentIndex = -1;
        this._queueSignature = null;
        // 動画が最後まで再生されたときに呼ばれるコールバック。
        // 引数は再生終了した videoId。UI からの URL 行削除などに使う。
        this.onVideoEnded = typeof options.onVideoEnded === 'function' ? options.onVideoEnded : null;
        // 再生位置の永続化: videoId -> 再生秒数 のマップを localStorage に保存し、
        // リロード後に各動画を途中(保存位置)から再開できるようにする。
        this.progressKey = options.progressKey || 'pomodoro_youtube_progress';
        this._progressIntervalMs = 10000; // 10 秒ごとに現在位置を記録
        this._progressTimer = null;
        // ワイプ (Document Picture-in-Picture) 表示。
        // 再生 (音・キュー・一時停止) はあくまでメインのプレイヤーが担い、小窓は
        // 「表示だけ」。小窓側にはミュート・操作不可のプレイヤーを置き、メイン側の
        // 動画・再生位置・再生/一時停止に定期的に追従させる。
        this.pipPageUrl = options.pipPageUrl || 'pip.html';
        this.onPipChange = typeof options.onPipChange === 'function' ? options.onPipChange : null;
        // 小窓の中身を作った直後に呼ぶ (呼び出し側がタイマー表示を重ねるのに使う)。
        this.onPipWindow = typeof options.onPipWindow === 'function' ? options.onPipWindow : null;
        this._pipWindow = null;
        this._pipPlayer = null;
        this._pipSyncTimer = null;
        // 追従の調整値 (#36)。小窓側は「別のミュートのプレイヤー」なので、
        // 小さなずれは再生速度を少し上げ下げして滑らかに追いつかせ、大きなずれだけ seek する。
        this._pipSyncIntervalMs = 250;
        this._pipSeekDriftSec = 2;      // これ以上ずれたら seek して合わせる
        this._pipNudgeStartSec = 0.12;  // これ以上ずれたら速度調整を始める
        this._pipNudgeStopSec = 0.05;   // ここまで縮んだら速度を元に戻す
        this._pipSeekLeadSec = 0.6;     // seek 後の読み込み時間ぶん先へ飛ばす (実測で学習)
        this._pipSeekAt = 0;            // 直前に seek / 読み込みした時刻 (ms)
        this._pipSeekPending = false;   // seek 後、再生が再開したら着地のずれで lead を学習する
        this._pipRateApplied = null;    // 小窓側に設定中の再生速度
        this._pipClock = { main: null, pip: null }; // 再生位置の補間用 { t, wall }
        this._pipOpening = false;
        this._pipBuildId = 0;           // 小窓の組み立ての世代 (古い組み立ての打ち切り用)
        this._pipAutoOpened = false;
        // 呼び出し側が「鳴らしたい」状態か。IFrame API の読み込み待ちの間に
        // pause() された (音源切替・一時停止) 場合、読み込み後に再生を始めない (#38)。
        this._wantPlaying = false;
    }

    // ---- ワイプ (Document Picture-in-Picture) ----------------------------------
    // YouTube の埋め込み iframe は親ページから標準の動画 PiP を使えないため、
    // Document PiP の小窓に同一オリジンの pip.html を読み込み、そこで同じ動画を
    // 続きから再生する。小窓を開けるのは Chrome / Edge / Brave 116 以降のみ。
    // また小窓を開くにはユーザー操作 (クリック等) が必要 (ブラウザの仕様)。

    static isPipSupported() {
        return typeof window !== 'undefined' && 'documentPictureInPicture' in window;
    }

    isPipOpen() {
        return !!this._pipWindow;
    }

    // 開いている小窓の window (なければ null)。
    getPipWindow() {
        return this._pipWindow;
    }

    // 再生中 (または読み込み中) か。タブ切替時の自動ワイプ判定に使う。
    isPlaying() {
        try {
            const s = this.player && typeof this.player.getPlayerState === 'function'
                ? this.player.getPlayerState() : null;
            return s === 1 || s === 3; // PLAYING / BUFFERING
        } catch (_) { return false; }
    }

    async togglePip() {
        if (this.isPipOpen()) { this.closePip(); return false; }
        return this.openPip();
    }

    /**
     * ワイプを開く。成功したら true。
     * @param {object} opts { auto: タブ切替などで自動的に開いた場合 true (戻ったら自動で閉じる) }
     */
    async openPip(opts = {}) {
        if (this._pipWindow || this._pipOpening) return !!this._pipWindow;
        if (!YouTubeManager.isPipSupported()) return false;
        if (!this.player || !this.currentVideoId) return false;

        // requestWindow はユーザー操作の直後にしか成功しないので、await より前に呼ぶ。
        this._pipOpening = true;
        let pipWindow;
        try {
            pipWindow = await window.documentPictureInPicture.requestWindow({ width: 480, height: 270 });
        } catch (_) {
            this._pipOpening = false;
            return false;
        }
        return this._buildPip(pipWindow, opts);
    }

    // ワイプに出せる状態か (メインのプレイヤーで動画を読み込み済み)。
    canShowPip() {
        return YouTubeManager.isPipSupported() && !!this.player && !!this.currentVideoId;
    }

    /**
     * 既に開いている小窓 (タイマーのワイプなど) を引き取って YouTube のワイプにする。
     * requestWindow を呼ばないので、ユーザー操作がなくても切り替えられる。成功したら true。
     */
    async adoptPip(pipWindow, opts = {}) {
        if (!pipWindow || this._pipWindow || this._pipOpening) return false;
        if (!this.canShowPip()) return false;
        this._pipOpening = true;
        try {
            pipWindow.document.head.replaceChildren();
            pipWindow.document.body.replaceChildren();
        } catch (_) { /* 閉じかけの窓などは _buildPip 側で失敗扱い */ }
        return this._buildPip(pipWindow, opts);
    }

    /**
     * YouTube のワイプをやめ、小窓は閉じずに中身を空にして返す
     * (休憩などで YouTube を止めたとき、同じ小窓をタイマー表示に使い回すため)。
     * @returns {{window: Window, auto: boolean} | null}
     */
    releasePip() {
        const w = this._pipWindow;
        if (!w) return null;
        const auto = this._pipAutoOpened;
        this._onPipClosed(w);
        try {
            w.document.head.replaceChildren();
            w.document.body.replaceChildren();
        } catch (_) { /* 無視 */ }
        return { window: w, auto };
    }

    // 小窓の中に YouTube (pip.html) を組み立てる。呼ぶ前に _pipOpening = true にしておく。
    async _buildPip(pipWindow, opts = {}) {
        this._pipWindow = pipWindow;
        this._pipAutoOpened = !!opts.auto;
        // 読み込み中に一時停止 → 再開されると、同じ小窓のまま組み立て直しになる。
        // 窓の比較では古い組み立てを見分けられないので、世代番号で打ち切る。
        const build = ++this._pipBuildId;
        const stale = () => this._pipBuildId !== build;

        try {
            const doc = pipWindow.document;
            doc.title = 'YouTube ワイプ';
            const style = doc.createElement('style');
            // 小窓は表示専用。クリックで小窓側だけ止まる等のずれを防ぐため操作を受け付けない。
            style.textContent = 'html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{width:100%;height:100%;border:0;display:block;pointer-events:none}';
            doc.head.appendChild(style);
            const frame = doc.createElement('iframe');
            frame.allow = 'autoplay; encrypted-media';
            frame.src = new URL(this.pipPageUrl, document.baseURI).href;
            doc.body.appendChild(frame);
            pipWindow.addEventListener('pagehide', () => this._onPipClosed(pipWindow), { once: true });
            if (this.onPipWindow) { try { this.onPipWindow(pipWindow); } catch (_) {} }

            await new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
            if (stale()) return false; // 読み込み中に閉じられた
            const fw = frame.contentWindow;
            const YTp = await fw.ytReady;
            if (stale()) return false;

            const m = this._mainSnapshot();
            const target = fw.document.getElementById('pip-player');
            this._pipPlayer = new YTp.Player(target, {
                height: '100%',
                width: '100%',
                videoId: m.videoId,
                playerVars: {
                    rel: 0, modestbranding: 1, playsinline: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3,
                    mute: 1, autoplay: m.playing ? 1 : 0, start: Math.floor(m.time),
                },
                events: {
                    onReady: (e) => {
                        const p = e && e.target;
                        if (!p) return;
                        try { if (p.mute) p.mute(); } catch (_) {}
                        this._syncPip();
                    },
                },
            });
            this._pipSyncTimer = setInterval(() => this._syncPip(), this._pipSyncIntervalMs);
        } catch (err) {
            if (stale()) return false;
            console.warn('[YouTubeManager] ワイプの表示に失敗しました:', err);
            this.closePip();
            return false;
        } finally {
            if (!stale()) this._pipOpening = false;
        }
        if (this.onPipChange) { try { this.onPipChange(true); } catch (_) {} }
        return true;
    }

    // メイン側プレイヤーの今の状態 (動画・位置・再生中か・再生速度)。
    _mainSnapshot() {
        const snap = { videoId: this.currentVideoId, time: 0, playing: false, rate: 1 };
        const p = this.player;
        if (!p) return snap;
        try {
            const st = p.getPlayerState();
            snap.playing = (st === 1 || st === 3);
            snap.rate = this._rateOf(p);
            const t = this._estimateTime('main', p, st === 1, snap.rate);
            if (Number.isFinite(t) && t > 0) snap.time = t;
        } catch (_) { /* API 未準備 */ }
        return snap;
    }

    _rateOf(p) {
        try {
            const r = typeof p.getPlaybackRate === 'function' ? Number(p.getPlaybackRate()) : 1;
            return (Number.isFinite(r) && r > 0) ? r : 1;
        } catch (_) { return 1; }
    }

    // IFrame API の getCurrentTime() はプレイヤーから定期的に届く値のキャッシュで、
    // 数百 ms 単位でしか更新されない。値が変わった時刻を覚えておき、再生中は
    // そこからの経過時間で補間した「今の位置」を返す (補間は最大 1 秒まで)。
    _estimateTime(key, p, playing, rate) {
        const t = p.getCurrentTime();
        if (!Number.isFinite(t)) return t;
        const now = Date.now();
        const c = this._pipClock[key];
        if (!c || c.t !== t || !playing) {
            this._pipClock[key] = { t, wall: now };
            return t;
        }
        const elapsed = Math.min(1, (now - c.wall) / 1000);
        return t + elapsed * rate;
    }

    _setPipRate(pip, rate) {
        if (this._pipRateApplied === rate) return;
        if (typeof pip.setPlaybackRate !== 'function') return;
        try { pip.setPlaybackRate(rate); this._pipRateApplied = rate; } catch (_) {}
    }

    // 速度調整に使う倍率。YouTube が受け付ける速度 (getAvailablePlaybackRates) の中から
    // 基準速度のすぐ上 / すぐ下を選ぶ。一覧が取れなければ 1.25 倍 / 0.75 倍相当。
    _nudgeRate(pip, base, faster) {
        let rates = null;
        try { rates = typeof pip.getAvailablePlaybackRates === 'function' ? pip.getAvailablePlaybackRates() : null; } catch (_) {}
        if (Array.isArray(rates) && rates.length) {
            const sorted = rates.map(Number).filter((r) => Number.isFinite(r) && r > 0).sort((a, b) => a - b);
            const pick = faster ? sorted.find((r) => r > base + 1e-6) : sorted.slice().reverse().find((r) => r < base - 1e-6);
            if (pick) return pick;
            return base;
        }
        return faster ? base + 0.25 : Math.max(0.25, base - 0.25);
    }

    // 小窓側をメイン側に合わせる: 動画の差し替え・再生/一時停止・位置ずれの補正。
    _syncPip() {
        const pip = this._pipPlayer;
        if (!pip || !this._pipWindow) return;
        const m = this._mainSnapshot();
        if (!m.videoId) return;
        try {
            if (typeof pip.getPlayerState !== 'function') return; // 小窓側の準備中
            let pipVideoId = null;
            try {
                const data = typeof pip.getVideoData === 'function' ? pip.getVideoData() : null;
                pipVideoId = (data && data.video_id) || null;
            } catch (_) {}
            if (pipVideoId && pipVideoId !== m.videoId) {
                // メイン側が次の動画へ進んだ
                const lead = m.playing ? this._pipSeekLeadSec : 0;
                if (m.playing) pip.loadVideoById({ videoId: m.videoId, startSeconds: m.time + lead });
                else pip.cueVideoById({ videoId: m.videoId, startSeconds: m.time });
                this._pipSeekAt = Date.now();
                this._pipSeekPending = false;
                this._pipRateApplied = null;
                this._pipClock.pip = null;
                return;
            }
            if (typeof pip.isMuted === 'function' && !pip.isMuted()) pip.mute();
            const st = pip.getPlayerState();
            const pipPlaying = (st === 1 || st === 3);
            if (m.playing && !pipPlaying) pip.playVideo();
            if (!m.playing && pipPlaying) pip.pauseVideo();

            // 位置合わせは両方が実際に再生中 (PLAYING) のときだけ。
            // バッファ中・一時停止中は大きなずれだけ seek で直す。
            const mainState = this.player.getPlayerState();
            const bothPlaying = m.playing && mainState === 1 && st === 1;
            const pipRate = this._pipRateApplied || m.rate;
            const pt = this._estimateTime('pip', pip, st === 1, pipRate);
            if (!Number.isFinite(pt)) return;
            const drift = m.time - pt; // 正: 小窓が遅れている
            const sinceSeek = Date.now() - this._pipSeekAt;

            if (this._pipSeekPending && bothPlaying && sinceSeek > 400) {
                // seek 後の着地のずれから、次回の先読み量を学習する (0〜3 秒)
                this._pipSeekPending = false;
                if (Math.abs(drift) < this._pipSeekDriftSec) {
                    this._pipSeekLeadSec = Math.min(3, Math.max(0, this._pipSeekLeadSec + drift * 0.7));
                }
            }

            if (Math.abs(drift) > this._pipSeekDriftSec) {
                if (sinceSeek < 1500) return; // 直前の seek の読み込み待ち
                const lead = (m.playing && mainState === 1) ? this._pipSeekLeadSec : 0;
                this._setPipRate(pip, m.rate);
                pip.seekTo(m.time + lead, true);
                this._pipSeekAt = Date.now();
                this._pipSeekPending = lead > 0;
                this._pipClock.pip = null;
                return;
            }
            if (!bothPlaying) { this._setPipRate(pip, m.rate); return; }

            const nudging = this._pipRateApplied !== null && Math.abs(this._pipRateApplied - m.rate) > 1e-6;
            if (Math.abs(drift) > this._pipNudgeStartSec || (nudging && Math.abs(drift) > this._pipNudgeStopSec)) {
                this._setPipRate(pip, this._nudgeRate(pip, m.rate, drift > 0));
            } else {
                this._setPipRate(pip, m.rate);
            }
        } catch (_) { /* 小窓側 API 未準備などは次回に持ち越し */ }
    }

    closePip() {
        const w = this._pipWindow;
        if (!w) return;
        try { w.close(); } catch (_) {}
        // pagehide が来ない環境に備えて直接後始末する (二重実行は _onPipClosed 側で無視)
        this._onPipClosed(w);
    }

    // タブに戻ってきたとき、自動で開いたワイプだけを閉じる。
    closeAutoOpenedPip() {
        if (this._pipWindow && this._pipAutoOpened) this.closePip();
    }

    // 小窓が閉じられた (×ボタン・タブに戻るボタン・closePip) ときの後始末。
    // 再生はメイン側が続けているので、小窓側を片付けるだけ。
    _onPipClosed(pipWindow) {
        if (!pipWindow || this._pipWindow !== pipWindow) return;
        this._pipWindow = null;
        this._pipAutoOpened = false;
        // 読み込みの途中なら打ち切る (外した iframe の load は来ないので、ここで解除しないと二度と開けない)
        this._pipBuildId++;
        this._pipOpening = false;
        if (this._pipSyncTimer) { clearInterval(this._pipSyncTimer); this._pipSyncTimer = null; }
        this._pipRateApplied = null;
        this._pipSeekPending = false;
        this._pipClock = { main: null, pip: null };
        const pip = this._pipPlayer;
        this._pipPlayer = null;
        if (pip) { try { if (typeof pip.destroy === 'function') pip.destroy(); } catch (_) {} }
        if (this.onPipChange) { try { this.onPipChange(false); } catch (_) {} }
    }

    // ---- 再生位置の永続化 (localStorage) --------------------------------------
    _loadProgressMap() {
        try {
            const raw = localStorage.getItem(this.progressKey);
            const obj = raw ? JSON.parse(raw) : null;
            return (obj && typeof obj === 'object') ? obj : {};
        } catch (_) {
            return {};
        }
    }

    _writeProgressMap(map) {
        try { localStorage.setItem(this.progressKey, JSON.stringify(map)); } catch (_) { /* 保存不可は無視 */ }
    }

    // 指定動画の保存済み再生秒数を返す (未保存・不正値は 0)。
    getSavedSeconds(videoId) {
        if (!videoId) return 0;
        const v = this._loadProgressMap()[videoId];
        return (typeof v === 'number' && isFinite(v) && v > 0) ? Math.floor(v) : 0;
    }

    _saveSeconds(videoId, seconds) {
        if (!videoId) return;
        const map = this._loadProgressMap();
        if (typeof seconds === 'number' && isFinite(seconds) && seconds > 0) {
            map[videoId] = Math.floor(seconds);
        } else {
            delete map[videoId];
        }
        this._writeProgressMap(map);
    }

    _clearSaved(videoId) {
        if (!videoId) return;
        const map = this._loadProgressMap();
        if (videoId in map) {
            delete map[videoId];
            this._writeProgressMap(map);
        }
    }

    // 現在再生中の動画位置を 10 秒間隔で記録するインターバルを開始する。
    // player 生成後に一度だけ起動し、以後は常駐 (記録対象が無ければ no-op)。
    _startProgressTracking() {
        if (this._progressTimer) return;
        this._progressTimer = setInterval(() => this._recordProgress(), this._progressIntervalMs);
    }

    _recordProgress() {
        if (!this.player || !this.currentVideoId) return;
        try {
            if (typeof this.player.getCurrentTime !== 'function') return;
            const t = this.player.getCurrentTime();
            if (typeof t === 'number' && isFinite(t) && t > 0) {
                this._saveSeconds(this.currentVideoId, t);
            }
        } catch (_) { /* API 未準備等は無視 */ }
    }

    extractVideoId(url) {
        if (!url) return null;
        const raw = String(url).trim();
        if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
        try {
            const u = new URL(raw);
            if (u.hostname === 'youtu.be' || u.hostname.endsWith('.youtu.be')) {
                return (u.pathname.slice(1).split('/')[0]) || null;
            }
            if (u.hostname.includes('youtube.com')) {
                if (u.pathname === '/watch' && u.searchParams.has('v')) {
                    return u.searchParams.get('v');
                }
                const m = u.pathname.match(/^\/(?:embed|shorts|v)\/([^/?]+)/);
                if (m) return m[1];
            }
        } catch (_) { /* invalid URL */ }
        return null;
    }

    ensureApiLoaded() {
        if (window.YT && window.YT.Player) return Promise.resolve();
        if (this._apiPromise) return this._apiPromise;
        this._apiPromise = new Promise((resolve) => {
            const prev = window.onYouTubeIframeAPIReady;
            window.onYouTubeIframeAPIReady = () => {
                if (typeof prev === 'function') {
                    try { prev(); } catch (_) {}
                }
                resolve();
            };
            if (!document.querySelector('script[data-yt-iframe-api]')) {
                const tag = document.createElement('script');
                tag.src = 'https://www.youtube.com/iframe_api';
                tag.setAttribute('data-yt-iframe-api', '1');
                document.head.appendChild(tag);
            }
        });
        return this._apiPromise;
    }

    async play(input) {
        if (!this.container) return;
        const newIds = (Array.isArray(input) ? input : [input])
            .map((u) => this.extractVideoId(u))
            .filter((id) => !!id);
        if (newIds.length === 0) {
            console.warn('[YouTubeManager] No valid videos in queue:', input);
            return;
        }
        const newSignature = newIds.join(',');
        this._wantPlaying = true;

        // 再生中の動画 ID が新しいキューにも含まれているなら、その位置に
        // index を寄せて動画を継続再生する (キュー編集中に頭出しさせない)。
        // 含まれない (削除された / 未再生) なら新キューの先頭から開始。
        let targetIndex, targetVideoId;
        if (this.currentVideoId && newIds.includes(this.currentVideoId)) {
            targetIndex = newIds.indexOf(this.currentVideoId);
            targetVideoId = this.currentVideoId;
        } else {
            targetIndex = 0;
            targetVideoId = newIds[0];
        }

        this.queue = newIds;
        this._queueSignature = newSignature;
        this.currentIndex = targetIndex;

        await this.ensureApiLoaded();
        // 読み込み待ちの間に pause() されていたら鳴らさない (#38)
        if (!this._wantPlaying) return;

        if (!this.player) {
            // 初回生成。保存済み再生位置があれば start で途中から開始する
            // (リロード後に続きから再生)。
            this.currentVideoId = targetVideoId;
            this.container.innerHTML = '<div id="youtube-iframe-target"></div>';
            const startSeconds = this.getSavedSeconds(targetVideoId);
            this.player = new YT.Player('youtube-iframe-target', {
                // 実寸はコンテナ (#youtubeContainer の 16:9) を CSS で埋める。
                // ここは 100% を渡してレスポンシブに最大化する。
                height: '100%',
                width: '100%',
                videoId: targetVideoId,
                playerVars: { rel: 0, modestbranding: 1, playsinline: 1, start: startSeconds },
                events: {
                    onReady: (e) => {
                        // 準備中に音源切替・一時停止されていたら再生しない (#38)
                        if (!this._wantPlaying) return;
                        if (e && e.target && typeof e.target.playVideo === 'function') {
                            e.target.playVideo();
                        }
                    },
                    onStateChange: (e) => this._onStateChange(e),
                },
            });
            this._startProgressTracking();
            return;
        }

        if (this.currentVideoId === targetVideoId) {
            // 同じ動画を継続: playVideo() で再生開始/再開 (再生中なら no-op)
            if (typeof this.player.playVideo === 'function') this.player.playVideo();
        } else {
            // 別の動画へ切替: loadVideoById で iframe 再生成せず動画だけ差し替え。
            // 保存済み位置があれば startSeconds で途中から再開する。
            if (typeof this.player.loadVideoById === 'function') {
                this._loadVideoWithResume(targetVideoId);
            }
        }
    }

    // 保存済み再生位置を考慮して loadVideoById を呼ぶ。
    _loadVideoWithResume(videoId) {
        const startSeconds = this.getSavedSeconds(videoId);
        if (startSeconds > 0) {
            this.player.loadVideoById({ videoId, startSeconds });
        } else {
            this.player.loadVideoById(videoId);
        }
        this.currentVideoId = videoId;
    }

    _onStateChange(event) {
        // YT.PlayerState.ENDED === 0 (動画が最後まで再生されたとき)
        if (event && event.data === 0) {
            const endedId = this.currentVideoId;
            // 尺は _advance() で次の動画に差し替わる前に読んでおく
            // (視聴済みマークで「終端の何秒手前から再生するか」の算出に使う)。
            let endedDuration = null;
            try {
                if (this.player && typeof this.player.getDuration === 'function') {
                    const d = this.player.getDuration();
                    if (Number.isFinite(d) && d > 0) endedDuration = d;
                }
            } catch (_) { /* プレイヤー未準備時は null のまま */ }
            // 最後まで再生し切ったので保存位置は破棄 (次回は頭から再生)。
            this._clearSaved(endedId);
            this._advance();
            if (this.onVideoEnded && endedId) {
                try { this.onVideoEnded(endedId, endedDuration); } catch (_) { /* UI 側エラーは握りつぶす */ }
            }
        }
    }

    _advance() {
        const next = this.currentIndex + 1;
        if (next >= this.queue.length) {
            // キュー末尾: 何もせず ENDED 状態で停止
            return;
        }
        this.currentIndex = next;
        const videoId = this.queue[next];
        if (this.player && typeof this.player.loadVideoById === 'function') {
            this._loadVideoWithResume(videoId);
        } else {
            this.currentVideoId = videoId;
        }
    }

    /**
     * 再生リストの中の指定の動画へ切り替える (動画の下のサムネイル列から, #60)。
     * キューの順番は変えず、そこから先へ順に進む。鳴らしていない間は頭出しだけして、
     * 次に play() されたときその動画から始まる。
     */
    jumpTo(videoId) {
        if (!videoId) return;
        const i = this.queue.indexOf(videoId);
        if (i !== -1) this.currentIndex = i;
        if (this.currentVideoId === videoId) {
            if (this._wantPlaying && this.player && typeof this.player.playVideo === 'function') this.player.playVideo();
            return;
        }
        if (this.player && this._wantPlaying && typeof this.player.loadVideoById === 'function') {
            this._loadVideoWithResume(videoId);
            return;
        }
        if (this.player && typeof this.player.cueVideoById === 'function') {
            const startSeconds = this.getSavedSeconds(videoId);
            this.player.cueVideoById(startSeconds > 0 ? { videoId, startSeconds } : videoId);
        }
        this.currentVideoId = videoId;
    }

    pause() {
        this._wantPlaying = false;
        if (this.player && typeof this.player.pauseVideo === 'function') {
            this.player.pauseVideo();
        }
    }

    /**
     * 次回 play() 呼び出し時に新キューの先頭から再生し直すよう、
     * 現在の再生位置情報をリセットする。並び替え時のトリガー用。
     */
    resetPosition() {
        this.currentVideoId = null;
        this.currentIndex = -1;
    }

    stop() {
        // Voicy と同じく iframe を破棄せず、pauseVideo() で一時停止のみ。
        // (再生位置を維持してフェーズ往復で同じ場所から再開できる)
        this.pause();
    }
}


/**
 * LocalMediaManager クラス
 *
 * ローカルの音源 / 動画ファイルを再生キューとして扱う。
 *
 * ブラウザは「パス文字列」からローカルファイルを読めないため、ファイルの実体は
 * 外部（コントローラ側）から resolveFile(id) で受け取る。ここではキューの位置管理と
 * <audio>/<video> の出し分け・再生だけを担う。
 *
 * 再生の進み方は「ロケットえんぴつ式」= 常にキューの先頭を再生し、1 本終わるたびに
 * その項目を末尾へ回す。実際の並び替えは onEnded を受けたコントローラが行い、
 * 新しい順序で play() を呼び直す。
 */
export class LocalMediaManager {
    /**
     * @param {object} els { audio: HTMLAudioElement, video: HTMLVideoElement, videoContainer: HTMLElement }
     * @param {object} options { resolveFile(id): Promise<File|null>, onEnded(id), onError(id, message) }
     */
    constructor(els = {}, options = {}) {
        this.audioEl = els.audio || null;
        this.videoEl = els.video || null;
        this.videoContainer = els.videoContainer || null;
        this.resolveFile = typeof options.resolveFile === 'function' ? options.resolveFile : null;
        this.onEnded = typeof options.onEnded === 'function' ? options.onEnded : null;
        this.onError = typeof options.onError === 'function' ? options.onError : null;

        // 現在再生中の項目 id と、そのために作った ObjectURL（解放用に持つ）
        this.currentId = null;
        this._objectUrl = null;
        // play() の多重実行で ObjectURL が入れ違いになるのを防ぐ世代番号
        this._loadSeq = 0;

        [this.audioEl, this.videoEl].forEach((el) => {
            if (!el) return;
            // BGM と同じく、再生速度を変える拡張機能に引きずられないよう等速へ固定する
            this._lockPlaybackRate(el);
            el.addEventListener('ended', () => this._handleEnded(el));
        });
    }

    _lockPlaybackRate(el) {
        const enforce = () => {
            try {
                if ('preservesPitch' in el) el.preservesPitch = true;
                if (el.playbackRate !== 1) el.playbackRate = 1;
            } catch (_) { /* 未対応環境は無視 */ }
        };
        enforce();
        el.addEventListener('ratechange', enforce);
    }

    _handleEnded(el) {
        // 表示していない方の要素の ended は無視する
        if (this._activeEl() !== el) return;
        const endedId = this.currentId;
        if (this.onEnded && endedId) {
            try { this.onEnded(endedId); } catch (_) { /* UI 側のエラーは握りつぶす */ }
        }
    }

    _activeEl() {
        if (!this.currentId) return null;
        return this._usingVideo ? this.videoEl : this.audioEl;
    }

    // ファイル名 / MIME から動画かどうかを判定する。
    // MIME が空のこともある（拡張子だけで判断せざるを得ない環境）ため両方見る。
    static isVideoFile(name, type) {
        if (typeof type === 'string' && type.startsWith('video/')) return true;
        if (typeof type === 'string' && type.startsWith('audio/')) return false;
        return /\.(mp4|m4v|mov|webm|ogv|mkv|avi)$/i.test(String(name || ''));
    }

    _revokeUrl() {
        if (this._objectUrl) {
            try { URL.revokeObjectURL(this._objectUrl); } catch (_) { /* 無視 */ }
            this._objectUrl = null;
        }
    }

    _showElement(useVideo) {
        this._usingVideo = useVideo;
        if (this.audioEl) this.audioEl.style.display = useVideo ? 'none' : '';
        if (this.videoContainer) this.videoContainer.style.display = useVideo ? '' : 'none';
        else if (this.videoEl) this.videoEl.style.display = useVideo ? '' : 'none';
    }

    /**
     * キューの先頭を再生する。
     * @param {Array<{id:string,name:string}>} items 再生キュー（先頭が再生対象）
     */
    async play(items) {
        const queue = Array.isArray(items) ? items.filter((it) => it && it.id) : [];
        if (queue.length === 0) { this.stop(); return; }

        const head = queue[0];
        // 同じファイルを再生中なら、頭出しせずそのまま続ける（キュー編集中の音飛び防止）
        if (this.currentId === head.id) {
            const el = this._activeEl();
            if (el && el.paused) { try { await el.play(); } catch (_) { /* 自動再生拒否は無視 */ } }
            return;
        }
        if (!this.resolveFile) return;

        const seq = ++this._loadSeq;
        let file = null;
        try {
            file = await this.resolveFile(head.id);
        } catch (_) {
            file = null;
        }
        // 待っている間に別の play() が走っていたら、この結果は捨てる
        if (seq !== this._loadSeq) return;
        if (!file) {
            if (this.onError) {
                try { this.onError(head.id, 'ファイルを読み込めませんでした'); } catch (_) { /* 無視 */ }
            }
            return;
        }

        const useVideo = LocalMediaManager.isVideoFile(file.name || head.name, file.type);
        const el = useVideo ? this.videoEl : this.audioEl;
        if (!el) return;

        // 直前のファイルを止めてから差し替える
        const prev = this._activeEl();
        if (prev && prev !== el) { try { prev.pause(); } catch (_) { /* 無視 */ } }

        this._revokeUrl();
        this._objectUrl = URL.createObjectURL(file);
        this.currentId = head.id;
        this._showElement(useVideo);
        el.src = this._objectUrl;
        try { el.load(); } catch (_) { /* 無視 */ }
        try { await el.play(); } catch (_) { /* 自動再生拒否は無視（ユーザー操作後に再開） */ }
    }

    pause() {
        // 読み込み中の play() があれば、その結果を捨てて鳴らさない (#38)
        this._loadSeq++;
        const el = this._activeEl();
        if (el) { try { el.pause(); } catch (_) { /* 無視 */ } }
    }

    /** 次の play() で先頭から読み直すよう、現在の再生対象を忘れる */
    resetPosition() {
        this.currentId = null;
    }

    /** 再生を止めて要素と ObjectURL を解放する */
    stop() {
        [this.audioEl, this.videoEl].forEach((el) => {
            if (!el) return;
            try { el.pause(); el.removeAttribute('src'); el.load(); } catch (_) { /* 無視 */ }
        });
        this._revokeUrl();
        this.currentId = null;
        this._showElement(false);
        if (this.audioEl) this.audioEl.style.display = 'none';
    }
}
