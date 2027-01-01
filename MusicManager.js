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
        // そのため別の動画などの速度を変えると、休憩 BGM の <audio> まで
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
