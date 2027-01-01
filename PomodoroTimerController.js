import { MusicManager, VoicyManager, YouTubeManager, LocalMediaManager } from "./MusicManager.js";

// 定義 なので、constを用いる
const STATUS_ENUM = {
    INITIAL: {
        rawValue: 1,
        string: "待機中",
    },
    WORKING: {
        rawValue: 2,
        string: "作業中",
    },
    WORKING_POSE: {
        rawValue: 21,
        string: "一時停止中",
    },
    BREAKING: {
        rawValue: 3,
        string: "休憩中"
    },
    BREAKING_POSE: {
        rawValue: 31,
        string: "一時停止中"
    },
    LONGBREAKING: {
        rawValue: 4,
        string: "長時間休憩中"
    },
    LONGBREAKING_POSE: {
        rawValue: 41,
        string: "一時停止中"
    },
};

// 音楽プレイヤーのnode取得
const MUSIC_MANAGER = new MusicManager(document.getElementById('audioPlayer'));
const MUSIC_MANAGER2 = new MusicManager(document.getElementById('audioPlayer2'));
const MUSIC_MANAGER3 = new MusicManager(document.getElementById('audioPlayer3'));
const VOICY_MANAGER = new VoicyManager(document.getElementById('voicyContainer'));
const YOUTUBE_MANAGER = new YouTubeManager(
    document.getElementById('youtubeContainer'),
    {
        onVideoEnded: (videoId, durationSeconds) => {
            removeYouTubeUrlByVideoId(videoId);
            markYouTubeVideoWatched(videoId, durationSeconds);
        },
        onPipChange: (open) => updateYouTubePipButton(open),
        // YouTube のワイプにもタイマー (残り時間) を重ねて出す
        onPipWindow: (w) => { mountTimerPip(w.document, 'overlay'); renderTimerPips(); },
    }
);

// 音源設定 UI
const workSourceSelect = document.getElementById('work-source');
const breakSourceSelect = document.getElementById('break-source');
const voicyUrlInput = document.getElementById('voicy-url');
const youtubeListContainer = document.getElementById('youtube-url-list');

// Voicy は聴くチャンネルが人それぞれなので既定値を持たない (未入力なら案内を出す)。

// 音源設定の localStorage 永続化
const AUDIO_SETTINGS_KEY = 'pomodoro_audio_source_settings';
const VALID_SOURCES = ['bgm', 'voicy', 'youtube', 'local', 'none'];

function loadAudioSourceSettings() {
    // restoredEntries: { url: string, study: boolean }[]
    let restoredEntries = [];
    try {
        const raw = localStorage.getItem(AUDIO_SETTINGS_KEY);
        if (raw) {
            const s = JSON.parse(raw);
            if (workSourceSelect && VALID_SOURCES.includes(s.workSource)) {
                workSourceSelect.value = s.workSource;
            }
            if (breakSourceSelect && VALID_SOURCES.includes(s.breakSource)) {
                breakSourceSelect.value = s.breakSource;
            }
            if (voicyUrlInput && typeof s.voicyUrl === 'string' && s.voicyUrl.trim()) {
                voicyUrlInput.value = s.voicyUrl;
            }
            if (Array.isArray(s.youtubeUrls)) {
                // 新形式 ({url, study}) と旧形式 (文字列) の両方を受け付ける
                restoredEntries = s.youtubeUrls
                    .map((item) => {
                        if (typeof item === 'string') return { url: item, study: false };
                        if (item && typeof item.url === 'string') return { url: item.url, study: !!item.study };
                        return null;
                    })
                    .filter(Boolean);
            } else if (typeof s.youtubeUrl === 'string' && s.youtubeUrl) {
                // 旧データ (単一文字列) からの移行
                restoredEntries = [{ url: s.youtubeUrl, study: false }];
            }
            if (s.youtubeMode === 'study' || s.youtubeMode === 'work') {
                setYouTubeMode(s.youtubeMode);
            }
        }
    } catch (_) { /* localStorage 不可・JSON 不正は既定値で続行 */ }
    // YouTube URL 入力欄を復元。末尾には常に空欄を 1 つ保持する
    if (youtubeListContainer) {
        youtubeListContainer.innerHTML = '';
        restoredEntries.forEach((e) => addYouTubeUrlInput(e.url, e.study));
        addYouTubeUrlInput('');
        // 復元後、現在モードに合わせて一覧を絞り込む
        applyYouTubeModeFilter();
    }
}

function saveAudioSourceSettings() {
    queueMicrotask(renderYouTubeStrip);
    try {
        const data = {
            workSource: workSourceSelect ? workSourceSelect.value : 'bgm',
            breakSource: breakSourceSelect ? breakSourceSelect.value : 'bgm',
            voicyUrl: voicyUrlInput ? voicyUrlInput.value : '',
            youtubeUrls: getYouTubeEntries(),
            youtubeMode: currentYouTubeMode(),
        };
        localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(data));
    } catch (_) { /* localStorage 不可は無視 */ }
}

// ----------------------------------------------------------------------------
// YouTube 再生モード (勉強 / 作業) の管理
// ----------------------------------------------------------------------------
// 'study' … チェック済み(勉強用)動画だけを再生対象にする
// 'work'  … 未チェック(垂れ流し用)動画だけを再生対象にする
function currentYouTubeMode() {
    const checked = document.querySelector('input[name="yt-mode"]:checked');
    return checked && checked.value === 'study' ? 'study' : 'work';
}

function setYouTubeMode(mode) {
    const el = document.getElementById(mode === 'study' ? 'yt-mode-study' : 'yt-mode-work');
    if (el) el.checked = true;
}

// ----------------------------------------------------------------------------
// YouTube URL 入力欄の動的管理 (キュー入力)
// ----------------------------------------------------------------------------
// 各行を { url, study } として取り出す (空 URL 行は除外)。
function getYouTubeEntries() {
    if (!youtubeListContainer) return [];
    return Array.from(youtubeListContainer.querySelectorAll('.yt-url-row'))
        .map((row) => {
            const input = row.querySelector('input[type="url"]');
            const check = row.querySelector('.yt-study-check');
            return {
                url: input ? input.value.trim() : '',
                study: check ? check.checked : false,
            };
        })
        .filter((e) => e.url.length > 0);
}

// すべての URL (モード非依存)。拡張フックの重複判定などに使う。
function getYouTubeUrls() {
    return getYouTubeEntries().map((e) => e.url);
}

// 現在のモードで実際に再生対象となる URL のみを上から順に返す。
function getActiveYouTubeUrls() {
    const study = currentYouTubeMode() === 'study';
    return getYouTubeEntries()
        .filter((e) => (study ? e.study : !e.study))
        .map((e) => e.url);
}

// 現在モードに合わせて一覧の各行の表示/非表示を切り替える。
// ・勉強モード … チェック済み(勉強用)の行だけ表示
// ・作業モード … 未チェック(垂れ流し用)の行だけ表示
// 空行(主に末尾の追加用)はどちらのモードでも常に表示し、チェック状態を現在モードに
// 合わせておく。こうすると、その行に URL を入れた瞬間から現在モードの一覧に残る。
function applyYouTubeModeFilter() {
    if (!youtubeListContainer) return;
    const study = currentYouTubeMode() === 'study';
    youtubeListContainer.querySelectorAll('.yt-url-row').forEach((row) => {
        const input = row.querySelector('input[type="url"]');
        const check = row.querySelector('.yt-study-check');
        const isEmpty = !input || input.value.trim() === '';
        if (isEmpty) {
            if (check) check.checked = study;
            row.style.display = '';
            return;
        }
        const matches = check ? (study ? check.checked : !check.checked) : !study;
        row.style.display = matches ? '' : 'none';
    });
}

// 新規行の既定チェック状態は現在モードに従う (勉強モードで足した動画は勉強用)。
// 復元時は呼び出し側が明示的に study を渡すため、保存値が優先される。
function addYouTubeUrlInput(initialValue = '', study = (currentYouTubeMode() === 'study')) {
    if (!youtubeListContainer) return;
    const row = document.createElement('div');
    row.className = 'yt-url-row mb-2';
    row.innerHTML = `
        <div class="input-group input-group-sm">
            <span class="input-group-text drag-handle" style="cursor: grab; user-select: none;" title="ドラッグで並び替え">≡</span>
            <span class="input-group-text yt-study-cell" title="チェックすると勉強用（しっかり見る）として扱います">
                <input class="form-check-input mt-0 yt-study-check" type="checkbox" aria-label="勉強用">
            </span>
            <span class="input-group-text p-0 yt-thumb-cell" style="display:none;">
                <img class="yt-thumb" alt="" style="width: 60px; height: 45px; object-fit: cover; display: block;">
            </span>
            <input type="url" class="form-control" placeholder="https://www.youtube.com/watch?v=...">
            <button type="button" class="btn btn-outline-danger" aria-label="削除">×</button>
        </div>
        <div class="form-text text-danger yt-url-warning mt-1" style="display:none;">
            動画 URL を解析できませんでした。YouTube の URL を入力してください。
        </div>
    `;
    const input = row.querySelector('input[type="url"]');
    const removeBtn = row.querySelector('button');
    const handle = row.querySelector('.drag-handle');
    const thumbCell = row.querySelector('.yt-thumb-cell');
    const thumbImg = row.querySelector('.yt-thumb');
    const warningEl = row.querySelector('.yt-url-warning');
    const studyCheck = row.querySelector('.yt-study-check');

    // 勉強用フラグ: チェック変更で保存し、現在モードの再生対象が変わるので
    // 再生中なら反映する (現在再生中の動画が対象に残っていれば中断しない)。
    studyCheck.checked = !!study;
    studyCheck.addEventListener('change', () => {
        saveAudioSourceSettings();
        scheduleUrlRefresh();
        // 区分が変わると現在モードの一覧から外れる場合があるので再フィルタ
        applyYouTubeModeFilter();
    });

    // 入力値からサムネ表示・警告表示を更新し、有効な videoId なら true を返す
    function updateValidation() {
        const trimmed = input.value.trim();
        const id = YOUTUBE_MANAGER.extractVideoId(trimmed);
        if (id) {
            thumbImg.src = `https://img.youtube.com/vi/${id}/default.jpg`;
            thumbCell.style.display = '';
            warningEl.style.display = 'none';
            return true;
        }
        thumbImg.removeAttribute('src');
        thumbCell.style.display = 'none';
        // 空欄は警告対象外 (空のままの行は常に許容)
        warningEl.style.display = trimmed ? '' : 'none';
        return false;
    }

    input.value = initialValue;
    updateValidation();
    input.addEventListener('input', () => {
        const isValid = updateValidation();
        saveAudioSourceSettings();
        scheduleUrlRefresh();
        // 末尾の行が有効 URL になったら、新しい空欄を末尾に追加
        if (isValid && row === youtubeListContainer.lastElementChild) {
            addYouTubeUrlInput('');
        }
        // URL の入力/消去で空行判定が変わるため表示を更新
        applyYouTubeModeFilter();
    });
    removeBtn.addEventListener('click', () => {
        row.remove();
        ensureTrailingEmpty();
        saveAudioSourceSettings();
        scheduleUrlRefresh();
    });

    // ハンドル上で押下したときだけ draggable=true にし、input 内のテキスト選択と
    // ドラッグ操作が競合しないようにする。
    handle.addEventListener('mousedown', () => row.setAttribute('draggable', 'true'));
    handle.addEventListener('mouseup', () => row.removeAttribute('draggable'));
    row.addEventListener('dragstart', (e) => {
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        // Firefox は dataTransfer に何か入れないと drag が始まらない
        e.dataTransfer.setData('text/plain', '');
        // 並び替え検知用に、ドラッグ開始時点の「再生対象(アクティブ)」順序を控えておく
        _dragStartActiveIds = youtubeQueueIds();
    });
    row.addEventListener('dragend', () => {
        row.classList.remove('dragging');
        row.removeAttribute('draggable');
        ensureTrailingEmpty();
        saveAudioSourceSettings();
        // アクティブ(再生対象)リストの変化だけを見る。
        // ・順序に変化なし            → 何もしない
        // ・先頭が変わった            → 新トップから再生し直す (再読み込み)
        // ・先頭は同じで順序だけ変化  → 再生は止めずキュー順だけ更新 (再読み込みしない)
        const before = _dragStartActiveIds || [];
        const after = youtubeQueueIds();
        _dragStartActiveIds = null;
        if (after.join(',') === before.join(',')) return;
        const firstChanged = (after[0] || null) !== (before[0] || null);
        reorderYouTubeQueue(firstChanged);
    });

    youtubeListContainer.appendChild(row);
    // 追加直後の行も現在モードに合わせて表示/非表示を整える
    applyYouTubeModeFilter();
}

// 末尾に空の入力欄が無ければ追加して、常に「末尾は空欄」の状態を保つ
function ensureTrailingEmpty() {
    if (!youtubeListContainer) return;
    const last = youtubeListContainer.lastElementChild;
    if (!last) {
        addYouTubeUrlInput('');
        return;
    }
    const lastInput = last.querySelector('input[type="url"]');
    if (lastInput && lastInput.value.trim() !== '') {
        addYouTubeUrlInput('');
    }
}

// ドラッグ開始時点のアクティブ(再生対象)動画 ID 列。dragend で比較し並び替え検知に使う
let _dragStartActiveIds = null;

// 並び替えを再生に反映する。
// restartFromTop=true (先頭が変わった) のときは内部位置をリセットし、
// 新リストの先頭から再生し直す (= 再読み込み)。
// restartFromTop=false (先頭は同じ) のときは位置をリセットせず、現在の動画を
// 止めずにキュー順だけ更新する (= 再読み込みしない)。
// いずれも一時停止中・別音源フェーズなら、次に YouTube がアクティブになった
// 時点で新しい順序が反映される。
function reorderYouTubeQueue(restartFromTop) {
    if (restartFromTop) YOUTUBE_MANAGER.resetPosition();
    if (!isPlayingState()) return;
    const phaseKey = sourceKeyFor(currentPhase());
    if (!phaseKey.startsWith('youtube:')) return;
    currentSourceKey = phaseKey;
    YOUTUBE_MANAGER.play(getActiveYouTubeUrls());
}

// 並び替え時に、ドラッグ中の行を挿入すべき次兄弟要素を返す
function getDragAfterElement(container, y) {
    const rows = [...container.querySelectorAll('.yt-url-row:not(.dragging)')];
    return rows.reduce((closest, row) => {
        const box = row.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) {
            return { offset, element: row };
        }
        return closest;
    }, { offset: -Infinity, element: null }).element;
}

if (youtubeListContainer) {
    youtubeListContainer.addEventListener('dragover', (e) => {
        e.preventDefault();
        const dragging = youtubeListContainer.querySelector('.yt-url-row.dragging');
        if (!dragging) return;
        const after = getDragAfterElement(youtubeListContainer, e.clientY);
        if (after == null) {
            youtubeListContainer.appendChild(dragging);
        } else {
            youtubeListContainer.insertBefore(dragging, after);
        }
    });
}

// 見終わった動画を YouTube の再生履歴に「視聴済み」として記録する。
//
// YouTube Data API には再生履歴へ書き込む手段が無く、このページの IFrame 埋め込み
// 再生はサードパーティ扱いのため履歴に残らない (実測済み)。そこで拡張機能に依頼し、
// ログイン済みの youtube.com をバックグラウンドタブで開いて終盤だけミュート再生させ、
// 終わったらタブを閉じる。これで本物の再生履歴に載り、サムネイルの赤い進捗バーも
// 満タン (= 見終わった表示) になる。
//
// 拡張機能が未インストールなら何もしない (再生リストからの削除は従来どおり動く)。
function markYouTubeVideoWatched(videoId, durationSeconds) {
    if (!videoId) return;
    if (!window.__POMODORO_YT_EXTENSION__) return;

    const requestId = 'pomodoro-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    // 応答が返らないまま listener が残り続けないよう、上限時間で必ず外す。
    const timeoutId = setTimeout(() => {
        window.removeEventListener('message', onReply);
        console.warn('[PomodoroTimer] 視聴済みマークの応答がありませんでした:', videoId);
    }, 90000);

    function onReply(ev) {
        if (ev.source !== window) return;
        const d = ev.data;
        if (!d || d.__pomodoroYtResult !== true || d.requestId !== requestId) return;
        clearTimeout(timeoutId);
        window.removeEventListener('message', onReply);
        if (d.ok) {
            console.info('[PomodoroTimer] 再生履歴に記録しました:', videoId, d.detail);
        } else {
            console.warn('[PomodoroTimer] 再生履歴への記録に失敗しました:', videoId, d);
        }
    }

    window.addEventListener('message', onReply);
    window.postMessage(
        {
            __pomodoroYt: true,
            type: 'MARK_WATCHED',
            videoId,
            durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : null,
            requestId,
        },
        '*'
    );
}

// 動画再生終了時に該当 URL 行を入力欄から取り除く。
// YouTubeManager 側で _advance() が既に次の動画を読み込んでいるため、
// scheduleUrlRefresh は呼ばない (キュー編集中の再ロードを避ける)。
function removeYouTubeUrlByVideoId(videoId) {
    if (!youtubeListContainer || !videoId) return;
    const inputs = youtubeListContainer.querySelectorAll('input[type="url"]');
    for (const input of inputs) {
        if (YOUTUBE_MANAGER.extractVideoId(input.value.trim()) === videoId) {
            const row = input.closest('.yt-url-row');
            if (row) row.remove();
            break;
        }
    }
    ensureTrailingEmpty();
    saveAudioSourceSettings();
}

// ----------------------------------------------------------------------------
// ローカルファイル (音源 / 動画) の再生リスト
// ----------------------------------------------------------------------------
// ブラウザは「パス文字列」からローカルファイルを読めない (https のページから
// file:// は参照できない)。そこでファイルはユーザーに選んでもらい、
//   - File System Access API がある環境: FileSystemFileHandle を IndexedDB に保存し、
//     次回起動時は「読み込みを許可」を 1 回押すだけで同じ一覧をそのまま使える。
//   - 無い環境 (Safari / Firefox 等): <input type="file"> で選んだ File をメモリに持つ。
//     一覧はリロードで消えるため、その旨を画面に出す。
// 再生は「ロケットえんぴつ式」: 常にリスト先頭を再生し、終わったらその行を末尾へ回す。
const LOCAL_DB_NAME = 'pomodoro-local-media';
const LOCAL_DB_STORE = 'items';
const LOCAL_DB_VERSION = 1;

const localFileListContainer = document.getElementById('local-file-list');
const localAddBtn = document.getElementById('local-add-btn');
const localGrantBtn = document.getElementById('local-grant-btn');
const localClearBtn = document.getElementById('local-clear-btn');
const localFileInput = document.getElementById('local-file-input');
const localFileNote = document.getElementById('local-file-note');
const localNowPlaying = document.getElementById('local-now-playing');

// 一覧の実体。UI の並び順がそのまま再生順。
// { id, name, kind: 'audio'|'video', handle: FileSystemFileHandle|null }
let localItems = [];
// <input type="file"> 経由で選んだ File (ハンドルを保存できない環境用・メモリのみ)
const localFileCache = new Map();

const supportsFileSystemAccess = () => typeof window.showOpenFilePicker === 'function';

function newLocalId() {
    try {
        if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    } catch (_) { /* 無視 */ }
    return `lf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---- IndexedDB (ハンドルの永続化) ------------------------------------------
// ハンドルは JSON にできないので localStorage ではなく IndexedDB に置く。
function openLocalDb() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) { reject(new Error('no indexedDB')); return; }
        const req = indexedDB.open(LOCAL_DB_NAME, LOCAL_DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(LOCAL_DB_STORE)) {
                db.createObjectStore(LOCAL_DB_STORE, { keyPath: 'id' });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('indexedDB open failed'));
    });
}

async function readLocalItemsFromDb() {
    try {
        const db = await openLocalDb();
        const rows = await new Promise((resolve, reject) => {
            const tx = db.transaction(LOCAL_DB_STORE, 'readonly');
            const req = tx.objectStore(LOCAL_DB_STORE).getAll();
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => reject(req.error);
        });
        db.close();
        return rows
            .filter((r) => r && r.id)
            .sort((a, b) => (a.order || 0) - (b.order || 0))
            .map((r) => ({ id: r.id, name: r.name || '', kind: r.kind === 'video' ? 'video' : 'audio', handle: r.handle || null }));
    } catch (_) {
        return [];
    }
}

// 一覧をまるごと書き直す。並び順は order で保存する。
async function writeLocalItemsToDb() {
    try {
        const db = await openLocalDb();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(LOCAL_DB_STORE, 'readwrite');
            const store = tx.objectStore(LOCAL_DB_STORE);
            store.clear();
            localItems.forEach((it, i) => {
                // ハンドルが無い (= <input type="file"> 経由) 項目も、名前と並び順は
                // 残しておく。次に開いたとき一覧をそのまま再表示し、行ごとに
                // 「選び直す」でファイルを紐付け直せるようにするため。
                store.put({ id: it.id, name: it.name, kind: it.kind, order: i, handle: it.handle || null });
            });
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error);
        });
        db.close();
    } catch (_) { /* 保存できなくても再生自体は続けられる */ }
}

// ---- ファイルの取り出し ------------------------------------------------------
// 再生直前に呼ばれる。ハンドルがあれば毎回 getFile() で読み直す
// (ファイルが差し替えられていても最新が読める)。
async function resolveLocalFile(id) {
    const cached = localFileCache.get(id);
    if (cached) return cached;
    const item = localItems.find((it) => it.id === id);
    if (!item) return null;
    if (!item.handle) {
        // 一覧は残っているがファイルの実体がまだ無い状態
        setLocalNote(`「${item.name}」は行の「選び直す」からファイルを指定してください。`);
        return null;
    }
    try {
        const perm = await queryLocalPermission(item.handle);
        if (perm !== 'granted') { showLocalGrantButton(true); return null; }
        return await item.handle.getFile();
    } catch (_) {
        return null;
    }
}

// その項目が今すぐ再生できるか (ハンドルがある / この画面でファイルを選び直した)
function isLocalItemReady(item) {
    return !!(item && (item.handle || localFileCache.has(item.id)));
}

async function queryLocalPermission(handle) {
    if (!handle || typeof handle.queryPermission !== 'function') return 'granted';
    try { return await handle.queryPermission({ mode: 'read' }); } catch (_) { return 'denied'; }
}

// 保存済みハンドルの読み取り許可をまとめて求める (ユーザー操作の中でのみ通る)
async function requestLocalPermissions() {
    let ok = true;
    for (const it of localItems) {
        if (!it.handle || typeof it.handle.requestPermission !== 'function') continue;
        try {
            const res = await it.handle.requestPermission({ mode: 'read' });
            if (res !== 'granted') ok = false;
        } catch (_) { ok = false; }
    }
    showLocalGrantButton(!ok);
    if (ok) {
        setLocalNote('');
        refreshActiveSourceIfPlaying();
    } else {
        setLocalNote('読み込みが許可されなかったファイルがあります。もう一度お試しください。');
    }
    return ok;
}

function showLocalGrantButton(show) {
    if (localGrantBtn) localGrantBtn.style.display = show ? '' : 'none';
}

function setLocalNote(msg) {
    if (!localFileNote) return;
    localFileNote.textContent = msg || '';
    localFileNote.style.display = msg ? '' : 'none';
}

function setLocalNowPlaying(msg) {
    if (localNowPlaying) localNowPlaying.textContent = msg;
}

// ---- 一覧 UI ----------------------------------------------------------------
function renderLocalFileList() {
    if (!localFileListContainer) return;
    localFileListContainer.innerHTML = '';

    // 空のときは何も出さない (「ファイルを追加」ボタンだけで伝わるため, #48)
    if (localItems.length === 0) {
        updateLocalNowPlayingLabel();
        return;
    }

    localItems.forEach((item, i) => {
        const row = document.createElement('div');
        row.className = 'local-file-row d-flex align-items-center gap-2 mb-1';
        row.draggable = true;
        row.dataset.id = item.id;

        const handle = document.createElement('span');
        handle.className = 'drag-handle text-muted';
        handle.textContent = '⋮⋮';
        handle.title = 'ドラッグで並び替え';

        const order = document.createElement('span');
        order.className = 'badge bg-secondary flex-shrink-0';
        order.textContent = String(i + 1);

        const name = document.createElement('span');
        name.className = 'flex-grow-1 text-truncate small';
        name.textContent = item.name;
        name.title = item.name;

        const kind = document.createElement('span');
        kind.className = 'badge bg-light text-dark flex-shrink-0';
        kind.textContent = item.kind === 'video' ? '動画' : '音源';

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-sm btn-outline-danger flex-shrink-0';
        del.textContent = '削除';
        del.addEventListener('click', () => removeLocalItem(item.id));

        row.append(handle, order, name, kind);

        // 一覧は覚えていても、ファイルの実体を持てていない項目がある
        // (<input type="file"> 経由で追加し、ページを開き直したときなど)。
        // その行だけ選び直せるようにする。
        if (!isLocalItemReady(item)) {
            row.classList.add('local-file-row-unlinked');
            const warn = document.createElement('span');
            warn.className = 'badge bg-warning text-dark flex-shrink-0';
            warn.textContent = '要再選択';
            row.append(warn, buildRelinkControl(item.id));
            name.classList.add('text-muted');
        }

        row.append(del);
        localFileListContainer.appendChild(row);
    });
    updateLocalNowPlayingLabel();
}

function updateLocalNowPlayingLabel() {
    if (localItems.length === 0) {
        // 空のときは「ファイルを追加」ボタンだけで伝わるので、案内文は出さない (#48)
        setLocalNowPlaying('');
        return;
    }
    const queue = getLocalQueue();
    if (queue.length === 0) {
        setLocalNowPlaying('一覧は残っていますが、ファイルが選ばれていません。一覧の「選び直す」から指定してください。');
        return;
    }
    setLocalNowPlaying(`再生中: ${queue[0].name}（終わると一番下へ回ります）`);
}

// ドラッグ並び替え (YouTube 一覧と同じ操作感)
if (localFileListContainer) {
    localFileListContainer.addEventListener('dragstart', (e) => {
        const row = e.target.closest('.local-file-row');
        if (!row) return;
        row.classList.add('dragging');
    });
    localFileListContainer.addEventListener('dragend', (e) => {
        const row = e.target.closest('.local-file-row');
        if (!row) return;
        row.classList.remove('dragging');
        syncLocalItemsFromDom();
    });
    localFileListContainer.addEventListener('dragover', (e) => {
        e.preventDefault();
        const dragging = localFileListContainer.querySelector('.local-file-row.dragging');
        if (!dragging) return;
        const after = getLocalDragAfterElement(localFileListContainer, e.clientY);
        if (after == null) localFileListContainer.appendChild(dragging);
        else localFileListContainer.insertBefore(dragging, after);
    });
}

function getLocalDragAfterElement(container, y) {
    const rows = [...container.querySelectorAll('.local-file-row:not(.dragging)')];
    return rows.reduce((closest, row) => {
        const box = row.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) return { offset, element: row };
        return closest;
    }, { offset: -Infinity, element: null }).element;
}

// DOM の並びを localItems に反映して保存・再生へ反映する
function syncLocalItemsFromDom() {
    if (!localFileListContainer) return;
    const ids = [...localFileListContainer.querySelectorAll('.local-file-row')].map((r) => r.dataset.id);
    const byId = new Map(localItems.map((it) => [it.id, it]));
    const next = ids.map((id) => byId.get(id)).filter(Boolean);
    if (next.length !== localItems.length) return;
    localItems = next;
    renderLocalFileList();
    writeLocalItemsToDb();
    refreshActiveSourceIfPlaying();
}

// ---- 追加 / 削除 -------------------------------------------------------------
async function addLocalFilesViaPicker() {
    try {
        const handles = await window.showOpenFilePicker({
            multiple: true,
            types: [{
                description: '音源・動画',
                accept: {
                    'audio/*': ['.mp3', '.m4a', '.aac', '.wav', '.ogg', '.flac'],
                    'video/*': ['.mp4', '.m4v', '.mov', '.webm', '.mkv'],
                },
            }],
        });
        for (const handle of handles) {
            let file = null;
            try { file = await handle.getFile(); } catch (_) { /* 無視 */ }
            const name = (file && file.name) || handle.name || '';
            const kind = LocalMediaManager.isVideoFile(name, file && file.type) ? 'video' : 'audio';
            localItems.push({ id: newLocalId(), name, kind, handle });
        }
        setLocalNote('');
        renderLocalFileList();
        await writeLocalItemsToDb();
        refreshActiveSourceIfPlaying();
    } catch (_) {
        // ユーザーがキャンセルした場合もここに来る。何もしない。
    }
}

function addLocalFilesFromInput(files) {
    const list = [...(files || [])];
    if (list.length === 0) return;
    list.forEach((file) => {
        const id = newLocalId();
        const kind = LocalMediaManager.isVideoFile(file.name, file.type) ? 'video' : 'audio';
        localFileCache.set(id, file);
        localItems.push({ id, name: file.name, kind, handle: null });
    });
    // 一覧は次回も残るが、ファイルの実体までは覚えられない経路
    setLocalNote('このブラウザでは一覧は覚えますが、ファイルの中身までは覚えられません。'
        + '次に開いたときは各行の「選び直す」でファイルを指定してください。');
    renderLocalFileList();
    writeLocalItemsToDb();   // 名前と並び順は残して次回に一覧を再表示する
    refreshActiveSourceIfPlaying();
}

// 「選び直す」の操作部品を作る。
// File System Access API がある環境ではピッカーを開いてハンドルごと覚え直す
// (次回からは選び直しが不要になる)。無い環境では行に <input type="file"> を
// 直接置く: 隠し input を script から click しても環境によってはダイアログが
// 開かないため、label で包んだ実物のほうが確実。
function buildRelinkControl(id) {
    if (supportsFileSystemAccess()) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm btn-outline-secondary flex-shrink-0 local-relink-btn';
        btn.textContent = '選び直す';
        btn.addEventListener('click', () => relinkLocalItem(id));
        return btn;
    }
    const label = document.createElement('label');
    label.className = 'btn btn-sm btn-outline-secondary flex-shrink-0 mb-0 local-relink-btn';
    label.textContent = '選び直す';
    const input = document.createElement('input');
    input.type = 'file';
    input.className = 'd-none local-relink-input';
    input.accept = 'audio/*,video/*';
    input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (file) attachFileToLocalItem(id, file);
        input.value = '';
    });
    label.appendChild(input);
    return label;
}

// ピッカーで選び直してハンドルを覚え直す (File System Access API 環境のみ)
async function relinkLocalItem(id) {
    if (!localItems.some((it) => it.id === id)) return;
    try {
        const [handle] = await window.showOpenFilePicker({ multiple: false });
        if (handle) await attachHandleToLocalItem(id, handle);
    } catch (_) { /* キャンセルは何もしない */ }
}

async function attachHandleToLocalItem(id, handle) {
    const item = localItems.find((it) => it.id === id);
    if (!item) return;
    let file = null;
    try { file = await handle.getFile(); } catch (_) { /* 無視 */ }
    item.handle = handle;
    item.name = (file && file.name) || handle.name || item.name;
    item.kind = LocalMediaManager.isVideoFile(item.name, file && file.type) ? 'video' : 'audio';
    localFileCache.delete(id);
    setLocalNote('');
    renderLocalFileList();
    await writeLocalItemsToDb();
    refreshActiveSourceIfPlaying();
}

function attachFileToLocalItem(id, file) {
    const item = localItems.find((it) => it.id === id);
    if (!item || !file) return;
    localFileCache.set(id, file);
    item.name = file.name;
    item.kind = LocalMediaManager.isVideoFile(file.name, file.type) ? 'video' : 'audio';
    setLocalNote(localUnlinkedNote());
    renderLocalFileList();
    writeLocalItemsToDb();
    refreshActiveSourceIfPlaying();
}

// 実体を持てていない行がいくつあるかに応じた案内文
function localUnlinkedNote() {
    const unlinked = localItems.filter((it) => !isLocalItemReady(it)).length;
    if (unlinked === 0) return '';
    return `このブラウザではファイルの中身までは覚えられません。${unlinked} 件は「選び直す」でファイルを指定してください。`;
}

function removeLocalItem(id) {
    const before = localItems.length;
    localItems = localItems.filter((it) => it.id !== id);
    localFileCache.delete(id);
    if (localItems.length === before) return;
    renderLocalFileList();
    writeLocalItemsToDb();
    refreshActiveSourceIfPlaying();
}

function clearLocalItems() {
    localItems = [];
    localFileCache.clear();
    LOCAL_MANAGER.stop();
    setLocalNote('');
    showLocalGrantButton(false);
    renderLocalFileList();
    writeLocalItemsToDb();
    refreshActiveSourceIfPlaying();
}

// ---- 再生キュー / ロケットえんぴつ -------------------------------------------
// 再生キューは一覧の並び順のまま。ただし実体を持てていない行 (要再選択) は
// 鳴らせないので飛ばす。並び替え / ロケットえんぴつの回転は一覧全体で行うため、
// 選び直せばそのままの位置で再生対象に戻る。
function getLocalQueue() {
    return localItems.filter(isLocalItemReady).map((it) => ({ id: it.id, name: it.name }));
}

function localQueueIds() {
    return localItems.filter(isLocalItemReady).map((it) => it.id);
}

// 1 本再生し終わったら、その行を一番下へ回して次を再生する。
function rotateLocalItemToEnd(id) {
    const idx = localItems.findIndex((it) => it.id === id);
    if (idx === -1) return;
    const [item] = localItems.splice(idx, 1);
    localItems.push(item);
    renderLocalFileList();
    writeLocalItemsToDb();
    // 並びが変わった = sourceKey が変わるので、再生中なら新しい先頭へ進む
    refreshActiveSourceIfPlaying();
}

const LOCAL_MANAGER = new LocalMediaManager(
    {
        audio: document.getElementById('localAudioPlayer'),
        video: document.getElementById('localVideoPlayer'),
        videoContainer: document.getElementById('localVideoContainer'),
    },
    {
        resolveFile: resolveLocalFile,
        onEnded: (id) => rotateLocalItemToEnd(id),
        onError: (_id, message) => setLocalNote(message),
    }
);

if (localAddBtn) {
    localAddBtn.addEventListener('click', () => {
        if (supportsFileSystemAccess()) addLocalFilesViaPicker();
        else if (localFileInput) localFileInput.click();
    });
}
if (localFileInput) {
    localFileInput.addEventListener('change', () => {
        addLocalFilesFromInput(localFileInput.files);
        localFileInput.value = '';
    });
}
if (localGrantBtn) localGrantBtn.addEventListener('click', () => requestLocalPermissions());
if (localClearBtn) localClearBtn.addEventListener('click', () => clearLocalItems());

// 起動時: 保存済みハンドルを読み戻す。許可が切れていれば「読み込みを許可」を出す。
async function initLocalMediaList() {
    localItems = await readLocalItemsFromDb();
    renderLocalFileList();
    if (localItems.length === 0) return;
    let needGrant = false;
    for (const it of localItems) {
        if (!it.handle) continue;
        if (await queryLocalPermission(it.handle) !== 'granted') { needGrant = true; break; }
    }
    showLocalGrantButton(needGrant);
    if (needGrant) setLocalNote('前回のファイルを読み込むには「読み込みを許可」を押してください。');
    else setLocalNote(localUnlinkedNote());
}
initLocalMediaList();


loadAudioSourceSettings();

// アクティブ音源カードの表示要素
const activeSourceLabel = document.getElementById('active-source-label');
const activePhaseBadge = document.getElementById('active-phase-badge');
const sourceWrappers = {
    bgmWork: document.getElementById('workBgmWrapper'),
    bgmBreak: document.getElementById('breakBgmWrapper'),
    voicy: document.getElementById('voicyWrapper'),
    youtube: document.getElementById('youtubeWrapper'),
    local: document.getElementById('localWrapper'),
    none: document.getElementById('noneWrapper'),
};

function updateActiveSourceDisplay() {
    let phase, sourceValue;
    switch (status) {
        case STATUS_ENUM.BREAKING.rawValue:
        case STATUS_ENUM.BREAKING_POSE.rawValue:
        case STATUS_ENUM.LONGBREAKING.rawValue:
        case STATUS_ENUM.LONGBREAKING_POSE.rawValue:
            phase = 'break';
            sourceValue = breakSourceSelect ? breakSourceSelect.value : 'bgm';
            break;
        default:
            phase = 'work';
            sourceValue = workSourceSelect ? workSourceSelect.value : 'bgm';
    }

    let activeKey, label;
    if (sourceValue === 'voicy') { activeKey = 'voicy'; label = 'Voicy'; }
    else if (sourceValue === 'youtube') { activeKey = 'youtube'; label = 'YouTube'; }
    else if (sourceValue === 'local') { activeKey = 'local'; label = 'ローカルファイル'; }
    else if (sourceValue === 'none') { activeKey = 'none'; label = '音なし'; }
    else if (phase === 'break') { activeKey = 'bgmBreak'; label = '休憩中BGM'; }
    else { activeKey = 'bgmWork'; label = '作業中BGM'; }

    for (const key in sourceWrappers) {
        if (sourceWrappers[key]) sourceWrappers[key].style.display = (key === activeKey) ? 'block' : 'none';
    }
    placeLocalManager(activeKey === 'local');
    // シアター表示は YouTube を流している間だけ効かせる (#60)
    document.body.dataset.video = activeKey === 'youtube' ? 'youtube' : '';
    if (activeSourceLabel) activeSourceLabel.textContent = label;

    if (activePhaseBadge) {
        const map = {
            [STATUS_ENUM.INITIAL.rawValue]: { text: '待機中', cls: 'bg-secondary' },
            [STATUS_ENUM.WORKING.rawValue]: { text: '作業中', cls: 'bg-primary' },
            [STATUS_ENUM.WORKING_POSE.rawValue]: { text: '一時停止中', cls: 'bg-warning' },
            [STATUS_ENUM.BREAKING.rawValue]: { text: '休憩中', cls: 'bg-success' },
            [STATUS_ENUM.BREAKING_POSE.rawValue]: { text: '一時停止中', cls: 'bg-warning' },
            [STATUS_ENUM.LONGBREAKING.rawValue]: { text: '長時間休憩中', cls: 'bg-success' },
            [STATUS_ENUM.LONGBREAKING_POSE.rawValue]: { text: '一時停止中', cls: 'bg-warning' },
        };
        const m = map[status] || { text: '-', cls: 'bg-secondary' };
        activePhaseBadge.className = `badge ${m.cls}`;
        activePhaseBadge.textContent = m.text;
    }
}

// ローカルファイルの管理 UI (追加・削除・一覧) の置き場所 (#46)。
// 今のフェーズでローカルを流しているときは「いま流れている音」カードの中に、
// そうでないとき (休憩中だけローカル など) は設定パネルに置き、いつでも管理できるようにする。
// DOM ノードごと移すので、イベントや一覧の状態はそのまま引き継がれる。
const localManager = document.getElementById('local-manager');
const localMainSlot = document.getElementById('local-main-slot');
const localSettingsSlot = document.getElementById('local-settings-slot');
const localSettingsSection = document.getElementById('local-settings');
function placeLocalManager(inMain) {
    if (!localManager || !localMainSlot || !localSettingsSlot) return;
    const target = inMain ? localMainSlot : localSettingsSlot;
    if (localManager.parentElement !== target) target.appendChild(localManager);
    // メイン列にあるときは設定パネルのローカル欄ごと隠す (見出しだけ残っても意味がないため, #48)
    if (localSettingsSection) localSettingsSection.classList.toggle('local-in-main', inMain);
}

// 選んでいる音源に関係する設定だけを見せる。
// 作業中 / 休憩中のどちらかで選ばれていれば表示 (両方見比べる必要があるため)。
// BGM と「音なし」は設定項目を持たないので、何も選ばれていなければ全部畳まれる。
function updateSourceSettingVisibility() {
    const selected = new Set([
        workSourceSelect ? workSourceSelect.value : '',
        breakSourceSelect ? breakSourceSelect.value : '',
    ]);
    document.querySelectorAll('.source-setting').forEach((el) => {
        el.style.display = selected.has(el.dataset.source) ? '' : 'none';
    });
}

function onSourceSettingChange() {
    saveAudioSourceSettings();
    updateSourceSettingVisibility();
    updateActiveSourceDisplay();
    // 再生中なら旧音源を止めて新しい音源へすぐ切り替える (#38)。
    // 一時停止中・待機中は鳴らさず、次の再生時に新しい音源で始まる。
    refreshActiveSourceIfPlaying();
    // 今のフェーズの音源から YouTube を外したら、動画のワイプはタイマーだけの表示にする (#42)
    if (sourceKind(sourceKeyFor(currentPhase())) !== 'youtube') swapYouTubePipToTimer();
}

updateSourceSettingVisibility();

if (workSourceSelect) workSourceSelect.addEventListener('change', onSourceSettingChange);
if (breakSourceSelect) breakSourceSelect.addEventListener('change', onSourceSettingChange);
if (voicyUrlInput) voicyUrlInput.addEventListener('input', () => {
    saveAudioSourceSettings();
    scheduleUrlRefresh();
});

// 勉強 / 作業 モード切替: 再生対象が変わるので保存しつつ、再生中なら新モードの
// 対象キューへ即座に差し替える (refreshActiveSourceIfPlaying 経由)。
document.querySelectorAll('input[name="yt-mode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
        // 一覧をモードで絞り込み直してから保存・再生反映
        applyYouTubeModeFilter();
        saveAudioSourceSettings();
        scheduleUrlRefresh();
    });
});

function getVoicyUrl() {
    return (voicyUrlInput && voicyUrlInput.value || '').trim();
}

// ----------------------------------------------------------------------------
// アクティブな音源を 1 つの文字列キーで管理する
// ----------------------------------------------------------------------------
// currentSourceKey の取り得る値:
//   null                       何も再生していない
//   'bgm-work'                 作業中BGM (MUSIC_MANAGER / audioPlayer)
//   'bgm-break'                休憩中BGM (MUSIC_MANAGER3 / audioPlayer3)
//   'voicy:<URL>'              Voicy iframe (URL ごとに別キー)
//   'youtube:<ID,ID,...>'      YouTube キュー (動画 ID 列ごとに別キー)
//   'none'                     「音なし」(stop/start は no-op)
//
// 同じキーのままフェーズ切替する場合は何もしない (位置維持で継続再生)。
// キーが変わる場合は旧キーの停止 + 新キーの開始を行う。
let currentSourceKey = null;

// 現在のモードで実際に再生対象となる動画 ID 列 (sourceKey の一部に使う)。
// モードを切り替えると対象が変わり key も変わるため、再生中なら自動で差し替わる。
function youtubeQueueIds() {
    return getActiveYouTubeUrls()
        .map((u) => YOUTUBE_MANAGER.extractVideoId(u))
        .filter((id) => !!id);
}

function sourceKeyFor(phase) {
    const sel = phase === 'break' ? breakSourceSelect : workSourceSelect;
    const v = sel ? sel.value : 'bgm';
    if (v === 'bgm')     return phase === 'break' ? 'bgm-break' : 'bgm-work';
    if (v === 'voicy')   return `voicy:${getVoicyUrl()}`;
    if (v === 'youtube') return `youtube:${youtubeQueueIds().join(',')}`;
    // ローカルは並び順そのものが再生順なので、順序が変われば key も変わる
    // (= ロケットえんぴつで next へ進む)
    if (v === 'local')   return `local:${localQueueIds().join(',')}`;
    return 'none';
}

function startSource(key) {
    if (!key || key === 'none') return;
    if (key === 'bgm-work')              MUSIC_MANAGER.play();
    else if (key === 'bgm-break')        MUSIC_MANAGER3.play();
    else if (key.startsWith('voicy:'))   VOICY_MANAGER.play(key.slice('voicy:'.length));
    else if (key.startsWith('youtube:')) {
        // 現在のモードで再生対象がある場合のみ再生。対象が空 (例: 勉強モードだが
        // チェック済み動画が無い) なら何も鳴らさず一時停止しておく。
        const urls = getActiveYouTubeUrls();
        if (urls.length) YOUTUBE_MANAGER.play(urls);
        else YOUTUBE_MANAGER.pause();
    }
    else if (key.startsWith('local:')) {
        // 常にリスト先頭を再生する。空なら何も鳴らさない。
        const queue = getLocalQueue();
        if (queue.length) LOCAL_MANAGER.play(queue);
        else LOCAL_MANAGER.pause();
        updateLocalNowPlayingLabel();
    }
}

function stopSource(key) {
    if (!key || key === 'none') return;
    if (key === 'bgm-work')              MUSIC_MANAGER.stop();
    else if (key === 'bgm-break')        MUSIC_MANAGER3.stop();
    else if (key.startsWith('voicy:'))   VOICY_MANAGER.destroy();  // iframe を DOM から削除
    else if (key.startsWith('youtube:')) YOUTUBE_MANAGER.pause();  // iframe は保持し pauseVideo()
    else if (key.startsWith('local:'))   LOCAL_MANAGER.pause();    // 要素は保持し pause()
}

function setActiveSource(phase) {
    const nextKey = sourceKeyFor(phase);
    // キーが変わるときだけ旧 source を停止する (同一キーの音は維持)
    if (currentSourceKey !== nextKey) {
        if (currentSourceKey) stopSource(currentSourceKey);
        currentSourceKey = nextKey;
    }
    // startSource は同一キーでも常に呼ぶ。各 manager の play() は
    // 既に再生中なら no-op / 状態維持なので連続再生時の音飛びはなく、
    // 一時停止後の restart や iframe 破棄後の復帰でも確実に再開できる。
    startSource(nextKey);
    syncPipWithSource(nextKey);
}

// 一時停止: currentSourceKey は維持し、音だけ止める
function pauseAllSources() {
    if (currentSourceKey) stopSource(currentSourceKey);
    swapYouTubePipToTimer();
}

// リセット: 音を止めて currentSourceKey もクリア
function resetSources() {
    if (currentSourceKey) stopSource(currentSourceKey);
    currentSourceKey = null;
    swapYouTubePipToTimer();
}

// ワイプの中身を、いま鳴らしている音源に合わせる (#42)。
// YouTube を再生していない間 (休憩で BGM に変わった・一時停止・リセット・音源切替) は
// 動画のワイプは要らないので、同じ小窓をタイマーだけの表示に切り替える。
// YouTube の再生に戻ったら、その小窓を動画のワイプに戻す。
// (小窓を新しく開くにはユーザー操作が要るため、閉じずに中身だけ差し替える)
function syncPipWithSource(key) {
    const youtubePlaying = sourceKind(key) === 'youtube' && getActiveYouTubeUrls().length > 0;
    if (youtubePlaying) swapTimerPipToYouTube();
    else swapYouTubePipToTimer();
}

// 現在のフェーズを判定 ('work' / 'break')
function currentPhase() {
    switch (status) {
        case STATUS_ENUM.BREAKING.rawValue:
        case STATUS_ENUM.BREAKING_POSE.rawValue:
        case STATUS_ENUM.LONGBREAKING.rawValue:
        case STATUS_ENUM.LONGBREAKING_POSE.rawValue:
            return 'break';
        default:
            return 'work';
    }
}

// 再生中フェーズか (一時停止中・INITIAL を除く)
function isPlayingState() {
    return status === STATUS_ENUM.WORKING.rawValue
        || status === STATUS_ENUM.BREAKING.rawValue
        || status === STATUS_ENUM.LONGBREAKING.rawValue;
}

// URL/キュー変更時に、再生中なら iframe を新内容で差し替える。
// stopSource を経由せず直接 startSource を呼んで音切れを最小化する
// (Voicy.play は innerHTML 上書きで iframe を自然と置換、YouTube.play は
//  キュー更新 + loadVideoById で動画切替を行う)。
// 一時停止中・INITIAL では何もしない (次の start 時に新内容が反映される)。
// 音源の種類 ('youtube' / 'voicy' / 'local' / 'bgm-work' など)。
function sourceKind(key) {
    if (!key) return null;
    const i = key.indexOf(':');
    return i === -1 ? key : key.slice(0, i);
}

function refreshActiveSourceIfPlaying() {
    if (!isPlayingState()) return;
    const nextKey = sourceKeyFor(currentPhase());
    if (nextKey === currentSourceKey) return;
    const prevKey = currentSourceKey;
    // 音源の種類が変わる (例: YouTube → BGM) ときは旧音源を止める (#38)。
    // 同じ種類の中での差し替え (URL・キューの変更) は止めずに上書きする。
    if (prevKey && sourceKind(prevKey) !== sourceKind(nextKey)) {
        stopSource(prevKey);
    }
    currentSourceKey = nextKey;
    startSource(nextKey);
    syncPipWithSource(nextKey);
}

// 連続入力時にリロードが連発しないよう軽い debounce を入れる
let _urlRefreshTimer = null;
function scheduleUrlRefresh() {
    clearTimeout(_urlRefreshTimer);
    _urlRefreshTimer = setTimeout(refreshActiveSourceIfPlaying, 300);
}

// ----------------------------------------------------------------------------
// 画面スリープ防止 (Screen Wake Lock API)
// タイマー再生中 (WORKING / BREAKING / LONGBREAKING) は wake lock を取得し、
// 一時停止 / リセット / 初期状態では解放する。タブが非表示になると wake lock は
// ブラウザにより自動 release されるため、visibilitychange で再取得する。
// ----------------------------------------------------------------------------
let wakeLockSentinel = null;

async function acquireWakeLock() {
    if (!('wakeLock' in navigator)) return;
    if (wakeLockSentinel) return;
    try {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => {
            wakeLockSentinel = null;
        });
    } catch (_) {
        // 取得失敗 (非表示タブ、権限拒否、低電力モード等) は黙殺
        wakeLockSentinel = null;
    }
}

async function releaseWakeLock() {
    if (!wakeLockSentinel) return;
    const s = wakeLockSentinel;
    wakeLockSentinel = null;
    try { await s.release(); } catch (_) { /* 既に release 済みは無視 */ }
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isPlayingState()) {
        acquireWakeLock();
        // 非表示中は setInterval が間引かれ表示が遅れている可能性があるため、
        // 復帰時に実時刻ベースで残り時間を即再計算する (必要なら遷移も走る)。
        timer();
    }
});


// ----------------------------------------------------------------------------
// YouTube のワイプ表示 (Document Picture-in-Picture)
// 別タブで作業中も動画を最前面の小窓で見られるようにする。再生 (音・キュー) は
// このページのプレイヤーのまま、小窓はミュートの表示専用プレイヤーで追従する。
// - 「ワイプで表示」ボタン: 押しておけばタブを切り替えても小窓が残る。
// - タブ切替時の自動表示: ブラウザはユーザー操作なしで小窓を開かせないため、
//   (1) 直前にページ内をクリックしていた場合 (リンクで別タブを開いた等) と
//   (2) Chrome の「自動ピクチャー イン ピクチャー」(mediaSession の
//       enterpictureinpicture) が働く場合だけ自動で開く。自動で開いた小窓は
//   タブに戻ると閉じる。
// ----------------------------------------------------------------------------
const ytPipRow = document.getElementById('yt-pip-row');
const ytPipButton = document.getElementById('yt-pip-btn');

// 動画のワイプが開いた / 閉じたとき。ボタンはタイマー側と共通の表示にする。
function updateYouTubePipButton(_open) {
    updateWipeButtons();
}

if (YouTubeManager.isPipSupported()) {
    if (ytPipRow) ytPipRow.style.removeProperty('display');
    // タイマー下の「ワイプで表示」と同じ動き (動画の再生前に押してもタイマーのワイプで開き、
    // 動画が始まったら同じ小窓が動画に切り替わる)。自動表示はタイマー側でまとめて扱う。
    if (ytPipButton) ytPipButton.addEventListener('click', () => toggleWipe());

    try {
        if ('mediaSession' in navigator) {
            navigator.mediaSession.setActionHandler('enterpictureinpicture', () => autoOpenWipe());
        }
    } catch (_) { /* 未対応ブラウザでは登録できないので無視 */ }
}


// ----------------------------------------------------------------------------
// タイマーのワイプ表示 (Document Picture-in-Picture)
// 別のタブ・アプリで作業していても、残り時間を最前面の小窓に大きく出す。
// ワイプは 1 つ (小窓はページに 1 つまで)。中身は YouTube 再生中なら動画 + 残り時間、
// それ以外は残り時間だけ。動画が始まる / 止まると同じ小窓のまま中身を差し替える。
// - 「ワイプで表示」ボタン (タイマー下と YouTube 欄の 2 か所、同じ動き)。
// - 「画面を離れたら自動で出す」スイッチ (#wipe-auto、localStorage pomodoro_wipe_auto、既定オン):
//   タブの切り替えに加えて、ウィンドウが非アクティブになったとき (別アプリへ切り替え) に開き、
//   戻ったら閉じる。ブラウザの制約で、直前にページを操作していないと開けないことがある。
//   開けなかったときは戻ってきたときに案内を出す。オフならボタンで出すときだけ。
// この節の関数はモジュール読み込みの途中から呼ばれる (updateRingAndTitle 経由) ので、
// 状態は var で持つ (const / let だと TDZ で落ちる)。
// ----------------------------------------------------------------------------
var timerPipWindow = null;
var timerPipAutoOpened = false;
var timerPipOpening = false;
// タイマーのワイプが、YouTube のワイプから切り替えたものか (YouTube に戻ったら動画に戻す)
var timerPipFromYouTube = false;
var TIMER_PIP_AUTO_KEY = 'pomodoro_timer_pip_auto'; // 旧設定 (読み替えて削除する)
var WIPE_MODE_KEY = 'pomodoro_wipe_mode'; // 旧設定 (#44 のプルダウン。読み替えて削除する)
var WIPE_AUTO_KEY = 'pomodoro_wipe_auto';

var TIMER_PIP_CSS = `
html, body { margin: 0; height: 100%; }
#pt-pip-timer {
  --ph: #1b2230;
  font-family: "Inter", "Helvetica Neue", "Hiragino Sans", "Yu Gothic UI", Meiryo, Arial, sans-serif;
  color: #fff; background: var(--ph); box-sizing: border-box;
}
#pt-pip-timer[data-phase="work"] { --ph: #c8401f; }
#pt-pip-timer[data-phase="break"] { --ph: #1a7d52; }
#pt-pip-timer[data-phase="pause"] { --ph: #9a6512; }
#pt-pip-timer .pt-tm { font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1; }
/* タイマー専用の小窓: 全面を状態色にして、残り時間だけを窓いっぱいに出す
   (作業中 / 休憩中 / 一時停止は色でわかるので文字・バーは出さない) */
#pt-pip-timer.pt-full {
  height: 100%; display: grid; place-items: center; text-align: center; user-select: none;
}
#pt-pip-timer.pt-full .pt-tm { font-size: min(72vh, 31vw); }
/* YouTube のワイプに重ねる表示: 左上の小さな札 (クリックは動画側と同じく受け付けない) */
#pt-pip-timer.pt-overlay {
  position: fixed; left: 8px; top: 8px; z-index: 2; pointer-events: none;
  padding: .2em .5em; border-radius: 10px;
  font-size: clamp(15px, 8vmin, 44px); background: color-mix(in srgb, var(--ph) 88%, transparent);
  box-shadow: 0 2px 8px rgba(0,0,0,.35);
}
#pt-pip-timer.pt-overlay[data-phase="idle"] { display: none; }
/* ワイプを閉じるボタン: マウスを乗せたときだけ右上に出す (動画のワイプでも押せる) */
.pt-close {
  position: fixed; right: 8px; top: 8px; z-index: 3;
  display: inline-flex; align-items: center; gap: .35em;
  font: 600 13px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif; color: #fff;
  background: rgba(0,0,0,.62); border: 1px solid rgba(255,255,255,.35); border-radius: 999px;
  padding: 4px 10px 4px 8px; cursor: pointer;
  opacity: 0; pointer-events: none; transition: opacity .15s;
}
.pt-close svg { width: 12px; height: 12px; }
body:hover .pt-close, .pt-close:focus-visible { opacity: 1; pointer-events: auto; }
.pt-close:hover { background: rgba(0,0,0,.8); }
/* 一時停止 / 再開の切り替え: 動画プレーヤーのように中央に大きく、マウスを乗せたときだけ出す */
.pt-toggle {
  position: fixed; inset: 0; margin: auto; z-index: 3;
  width: clamp(48px, 46vmin, 160px); height: clamp(48px, 46vmin, 160px);
  display: grid; place-items: center; padding: 0; box-sizing: border-box;
  color: #fff; background: rgba(0,0,0,.55); border: 0; border-radius: 50%;
  cursor: pointer; opacity: 0; pointer-events: none; transition: opacity .15s, background .15s;
}
.pt-toggle svg { width: 50%; height: 50%; }
body:hover .pt-toggle, .pt-toggle:focus-visible { opacity: 1; pointer-events: auto; }
.pt-toggle:hover { background: rgba(0,0,0,.7); }
.pt-toggle:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
@media (prefers-reduced-motion: reduce) { .pt-close, .pt-toggle { transition: none; } }
`;

var WIPE_ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/></svg>';
var WIPE_ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>';

// 小窓の document にタイマー表示を作る。mode: 'full' (タイマー専用) / 'overlay' (YouTube に重ねる)
function mountTimerPip(doc, mode) {
    if (!doc || doc.getElementById('pt-pip-timer')) return;
    const style = doc.createElement('style');
    style.textContent = TIMER_PIP_CSS;
    doc.head.appendChild(style);
    const root = doc.createElement('div');
    root.id = 'pt-pip-timer';
    root.className = mode === 'overlay' ? 'pt-overlay' : 'pt-full';
    root.innerHTML = '<div class="pt-tm"></div>';
    doc.body.appendChild(root);
    // ワイプを閉じるボタン (マウスを乗せたときだけ見える)。動画のワイプの上でも押せるよう root の外に置く
    const close = doc.createElement('button');
    close.type = 'button';
    close.className = 'pt-close';
    close.title = 'ワイプを非表示にする';
    close.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>非表示';
    close.setAttribute('aria-label', 'ワイプを非表示にする');
    close.addEventListener('click', () => {
        // 自分で隠したワイプは、ページに戻ってくるまで自動では出し直さない
        wipeHiddenByUser = true;
        closeWipe();
    });
    doc.body.appendChild(close);
    // 一時停止 / 再開ボタン。アイコンと名前は renderTimerPips が状態に合わせて入れる
    const toggle = doc.createElement('button');
    toggle.type = 'button';
    toggle.className = 'pt-toggle';
    toggle.addEventListener('click', () => pressMainButton());
    doc.body.appendChild(toggle);
}

function renderWipeToggle(doc, phase) {
    const btn = doc.querySelector('.pt-toggle');
    if (!btn) return;
    const label = phase === 'idle' ? 'スタート' : phase === 'pause' ? '再開' : '一時停止';
    if (btn.title === label) return; // 毎秒呼ばれるので、変わったときだけ書き換える
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = label === '一時停止' ? WIPE_ICON_PAUSE : WIPE_ICON_PLAY;
}

function renderTimerPips() {
    followYouTubeIntoWipe();
    const docs = [];
    if (timerPipWindow) docs.push(timerPipWindow.document);
    try {
        const yw = YOUTUBE_MANAGER.getPipWindow();
        if (yw) docs.push(yw.document);
    } catch (_) { /* 読み込み途中 (YOUTUBE_MANAGER 未定義) */ }
    if (!docs.length) return;
    let phase = 'idle', statusText = '', timeText = '';
    try {
        phase = phaseOf(status);
        statusText = statusElement.textContent;
        timeText = timerElement.textContent;
    } catch (_) { return; }
    for (const doc of docs) {
        const root = doc && doc.getElementById('pt-pip-timer');
        if (!root) continue;
        root.dataset.phase = phase;
        root.querySelector('.pt-tm').textContent = timeText;
        renderWipeToggle(doc, phase);
        doc.title = phase === 'idle' ? 'ポモドーロタイマー' : `${timeText} ${statusText}`;
    }
}

function isTimerRunning() {
    const p = phaseOf(status);
    return p === 'work' || p === 'break';
}

var WIPE_NOTE_FAILED = 'ブラウザの制限で自動では出せませんでした。「ワイプで表示」を押すと確実に出せます。';
var wipeAutoFailed = false;
var wipeHiddenByUser = false;

// 「画面を離れたら自動で出す」スイッチ (#wipe-auto) の状態。'auto' / 'manual'
function getWipeMode() {
    const el = document.getElementById('wipe-auto');
    return !el || el.checked ? 'auto' : 'manual';
}

function isWipeOpen() {
    return !!timerPipWindow || YOUTUBE_MANAGER.isPipOpen();
}

function updateWipeNote() {
    const note = document.getElementById('wipe-note');
    if (!note) return;
    const failed = wipeAutoFailed && getWipeMode() === 'auto';
    // 普段は説明文を出さない (スイッチの文言で足りる)。自動で開けなかったときの案内だけ出す
    note.textContent = failed ? WIPE_NOTE_FAILED : '';
    note.hidden = !failed;
    note.classList.toggle('is-warn', failed);
}

// タイマー下と YouTube 欄の「ワイプで表示」ボタンを、いまのワイプの状態に合わせる
function updateWipeButtons() {
    let open = false;
    try { open = isWipeOpen(); } catch (_) { return; } // 読み込み途中
    for (const id of ['timer-pip-btn', 'yt-pip-btn']) {
        const btn = document.getElementById(id);
        if (!btn) continue;
        btn.textContent = open ? 'ワイプを閉じる' : 'ワイプで表示';
        btn.classList.toggle('btn-secondary', open);
        btn.classList.toggle('btn-outline-secondary', !open);
    }
}

function updateTimerPipButton() {
    updateWipeButtons();
}

// ワイプを開く。YouTube 再生中なら動画、それ以外はタイマー。ユーザー操作の直後に呼ぶこと。
function openWipe(opts = {}) {
    if (YOUTUBE_MANAGER.isPlaying() && YOUTUBE_MANAGER.canShowPip()) return YOUTUBE_MANAGER.openPip(opts);
    return openTimerPip(opts);
}

function closeWipe() {
    if (timerPipWindow) closeTimerPip();
    if (YOUTUBE_MANAGER.isPipOpen()) YOUTUBE_MANAGER.closePip();
}

function toggleWipe() {
    if (isWipeOpen()) { closeWipe(); return; }
    openWipe();
}

// 画面を離れたとき (タブ切替・別アプリへ切替) の自動表示
var wipeAutoOpening = false;
async function autoOpenWipe() {
    if (getWipeMode() !== 'auto' || isWipeOpen() || wipeAutoOpening || wipeHiddenByUser) return;
    if (!isTimerRunning()) return;
    wipeAutoOpening = true; // blur と visibilitychange が続けて来ても 1 回だけ開く
    try {
        const ok = await openWipe({ auto: true });
        if (!ok && !isWipeOpen()) wipeAutoFailed = true;
    } finally {
        wipeAutoOpening = false;
    }
}

// 画面に戻ったとき: 自動で開いたワイプだけ閉じる。開けなかったなら案内を出す
function onWipeReturn() {
    if (timerPipWindow && timerPipAutoOpened) closeTimerPip();
    YOUTUBE_MANAGER.closeAutoOpenedPip();
    updateWipeNote();
    wipeAutoFailed = false;
    wipeHiddenByUser = false;
}

// タイマーのワイプを開いている間に YouTube の再生が始まったら、同じ小窓を動画のワイプにする
// (動画の読み込みはスタート直後には終わっていないため、毎秒の表示更新のついでに確かめる)
function followYouTubeIntoWipe() {
    if (!timerPipWindow) return;
    try {
        if (YOUTUBE_MANAGER.isPlaying() && YOUTUBE_MANAGER.canShowPip()) swapTimerPipToYouTube();
    } catch (_) { /* 読み込み途中 */ }
}

async function openTimerPip(opts = {}) {
    if (timerPipWindow || timerPipOpening) return !!timerPipWindow;
    if (!('documentPictureInPicture' in window)) return false;
    timerPipOpening = true;
    let w;
    try {
        // requestWindow はユーザー操作の直後にしか成功しないので、await より前に呼ぶ。
        // 開くと YouTube のワイプは (ページに 1 つまでなので) ブラウザが閉じる。
        w = await window.documentPictureInPicture.requestWindow({ width: 300, height: 170 });
    } catch (_) {
        return false;
    } finally {
        timerPipOpening = false;
    }
    timerPipWindow = w;
    timerPipAutoOpened = !!opts.auto;
    mountTimerPip(w.document, 'full');
    w.addEventListener('pagehide', () => onTimerPipClosed(w), { once: true });
    renderTimerPips();
    updateTimerPipButton();
    return true;
}

function closeTimerPip() {
    const w = timerPipWindow;
    if (!w) return;
    try { w.close(); } catch (_) {}
    onTimerPipClosed(w); // pagehide が来ない環境向け (二重実行は無視)
}

function onTimerPipClosed(w) {
    if (!w || timerPipWindow !== w) return;
    timerPipWindow = null;
    timerPipAutoOpened = false;
    timerPipFromYouTube = false;
    updateTimerPipButton();
}

// YouTube のワイプを、同じ小窓のままタイマーだけの表示に切り替える (#42)
function swapYouTubePipToTimer() {
    if (!YOUTUBE_MANAGER.isPipOpen()) return;
    const r = YOUTUBE_MANAGER.releasePip();
    if (!r) return;
    if (timerPipWindow) { try { r.window.close(); } catch (_) {} return; }
    timerPipWindow = r.window;
    timerPipAutoOpened = r.auto;
    timerPipFromYouTube = true;
    mountTimerPip(r.window.document, 'full');
    r.window.addEventListener('pagehide', () => onTimerPipClosed(r.window), { once: true });
    renderTimerPips();
    updateTimerPipButton();
}

// YouTube のワイプから切り替えたタイマーのワイプを、動画のワイプに戻す (#42)
function swapTimerPipToYouTube() {
    if (!timerPipWindow) return;
    if (!YOUTUBE_MANAGER.canShowPip() || YOUTUBE_MANAGER.isPipOpen()) return;
    const w = timerPipWindow;
    const auto = timerPipAutoOpened;
    timerPipWindow = null;
    timerPipAutoOpened = false;
    timerPipFromYouTube = false;
    updateTimerPipButton();
    YOUTUBE_MANAGER.adoptPip(w, { auto });
}

if ('documentPictureInPicture' in window) {
    const row = document.getElementById('timer-pip-row');
    if (row) row.style.removeProperty('display');
    const btn = document.getElementById('timer-pip-btn');
    if (btn) btn.addEventListener('click', () => toggleWipe());
    const autoEl = document.getElementById('wipe-auto');
    if (autoEl) {
        let on = true;
        try {
            const saved = localStorage.getItem(WIPE_AUTO_KEY);
            if (saved !== null) on = saved !== '0';
            // 旧設定を引き継ぐ: #44 のプルダウンで「ボタンで出すときだけ」、#40 のチェックでオフ → オフ
            else if (localStorage.getItem(WIPE_MODE_KEY) === 'manual' || localStorage.getItem(TIMER_PIP_AUTO_KEY) === '0') on = false;
            localStorage.removeItem(WIPE_MODE_KEY);
            localStorage.removeItem(TIMER_PIP_AUTO_KEY);
        } catch (_) {}
        autoEl.checked = on;
        autoEl.addEventListener('change', () => {
            try { localStorage.setItem(WIPE_AUTO_KEY, autoEl.checked ? '1' : '0'); } catch (_) {}
            wipeAutoFailed = false;
            updateWipeNote();
        });
    }
    updateWipeNote();
    updateWipeButtons();

    // 画面を離れたら自動で出し、戻ったら (自動で開いたものだけ) 閉じる。
    // タブの切り替え (visibilitychange) と、別アプリへの切り替え (window の blur) の両方を見る。
    // blur はページ内の iframe (YouTube など) をクリックしただけでも起きるので、
    // 少し待ってから本当にページからフォーカスが外れたかを確かめる。
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') autoOpenWipe();
        else onWipeReturn();
    });
    window.addEventListener('blur', () => {
        setTimeout(() => { if (!document.hasFocus()) autoOpenWipe(); }, 0);
    });
    window.addEventListener('focus', () => {
        if (document.visibilityState === 'visible') onWipeReturn();
    });
}

// タイマー設定
const timerElement = document.getElementById('timer');
const statusElement = document.getElementById('status');

// ポモドーロ回数設定
const cyclesElement = document.getElementById('cycles');

// ボタンのnode取得
const startButton = document.getElementById('start-btn'); // スタートボタン
const pauseButton = document.getElementById('pause-btn'); // 一時停止ボタン
const restartButton = document.getElementById('restart-btn'); // 再開ボタン
const skipButton = document.getElementById('skip-btn'); // スキップボタン
const resetButton = document.getElementById('reset-btn'); // リセットボタン

const oneSecond = 1000;
const oneMinits = 60;
let WORKTIME_MINUTE = 25;
let BREAKTIME_MINUTE = 5;
let LOG_BREAKTIME_MINUTE = 5;

let workDuration = WORKTIME_MINUTE * oneMinits; // 初期値（秒）
let breakDuration = BREAKTIME_MINUTE * oneMinits; // 初期値（秒）
let longBreakDuration = LOG_BREAKTIME_MINUTE * oneMinits; // 初期値（秒）
let longBreakFrequency = 4; // 初期値

let intervalId;
let cycles = 0;
let time = 0;
// 現在稼働中セグメントの終了時刻 (Date.now() ベースの絶対時刻)。
// setInterval の tick 回数ではなく、この終了時刻と現在時刻の差で残り時間を算出する。
let endTime = 0;

let status;
// スキップボタンで切り替え中かどうか (デスクトップ通知を出さないため)
let skipInProgress = false;

// メイン処理
function main() {
    // 作業時間でタイマー表示を更新する
    updateTimerDisplay(workDuration);

    status = STATUS_ENUM.INITIAL.rawValue;
    statusElement.textContent = STATUS_ENUM.INITIAL.string;
}

// 表示タイマーの更新
function updateTimerDisplay(time) {
    const minutes = String(Math.floor(time / oneMinits)).padStart(2, '0');
    const seconds = String(time % oneMinits).padStart(2, '0');
    timerElement.textContent = `${minutes}:${seconds}`;
    updateRingAndTitle(time);
}

// 残り秒数 (time) から終了時刻を確定し、毎秒の再計算を開始する。
// setInterval はバックグラウンドタブ等で間引かれ tick 回数 == 経過秒数 に
// ならない (ドリフトする) ため、tick ごとに「終了時刻 - 現在時刻」で残りを
// 算出する。これにより実時計とのズレが累積しない。
function startCountdown() {
    endTime = Date.now() + time * oneSecond;
    timer();
    intervalId = setInterval(timer, oneSecond);
}

// 切り替わりの合図 (ON/OFF のみ。既定は ON)
const CHIME_ENABLED_KEY = 'pomodoro_chime_enabled';
const chimeToggle = document.getElementById('chime-toggle');

function loadChimeEnabled() {
    try { return localStorage.getItem(CHIME_ENABLED_KEY) !== 'false'; } catch (_) { return true; }
}

if (chimeToggle) {
    chimeToggle.checked = loadChimeEnabled();
    chimeToggle.addEventListener('change', () => {
        try { localStorage.setItem(CHIME_ENABLED_KEY, chimeToggle.checked ? 'true' : 'false'); } catch (_) { /* 無視 */ }
        if (!chimeToggle.checked) MUSIC_MANAGER2.stop();
    });
}

function playChime() {
    if (!loadChimeEnabled()) return;
    MUSIC_MANAGER2.play();
}

// タイマーのスタート
function startWorkingTimer() {

    startCountdown();

    // 音源は source manager に任せる (旧 source と異なれば自動で停止 + 新 source 開始)
    setActiveSource('work');
    playChime();
    acquireWakeLock();

}

// タイマーのスタート
function startBreakingTimer() {

    startCountdown();

    setActiveSource('break');
    playChime();
    acquireWakeLock();

}

// アクセス解析 (GA4) にイベントを送る。gtag が読めない環境 (広告ブロック・テスト) では何もしない。
// timer_start / pomodoro_complete は GA4 側で「キーイベント」にして、実際に使われているかを追う (issue #56)。
function trackEvent(name, params = {}) {
    try {
        if (typeof window.gtag === 'function') window.gtag('event', name, params);
    } catch (_) { /* 計測の失敗でタイマーを止めない */ }
}

// リセット
function resetTimer() {
    status = STATUS_ENUM.INITIAL.rawValue;
    statusElement.textContent = STATUS_ENUM.INITIAL.string;
}

function timer() {
    // 終了時刻と現在時刻の差から残り秒数を再計算する (tick 回数の積算ではない)。
    // ceil により「残り 0 秒超〜1 秒」の間は 00:01 を表示し、終了時刻ちょうどで遷移する。
    const remaining = Math.ceil((endTime - Date.now()) / oneSecond);
    if (remaining <= 0) {
        time = 0;
        clearInterval(intervalId);

        // スイッチ文
        switch (status) {
            case STATUS_ENUM.INITIAL.rawValue:
            case STATUS_ENUM.BREAKING.rawValue:
            case STATUS_ENUM.LONGBREAKING.rawValue:
                // 開始→作業中
                status = STATUS_ENUM.WORKING.rawValue;
                statusElement.textContent = STATUS_ENUM.WORKING.string;
                if (!skipInProgress) notifyPhaseChange(status);
                break;
            case STATUS_ENUM.WORKING.rawValue:
                // 長時間休憩のチェック
                if (cycles % longBreakFrequency === 0) {
                    // 作業中→長時間休憩中
                    status = STATUS_ENUM.LONGBREAKING.rawValue;
                    statusElement.textContent = STATUS_ENUM.LONGBREAKING.string;
                } else {
                    // 作業中→休憩中
                    status = STATUS_ENUM.BREAKING.rawValue;
                    statusElement.textContent = STATUS_ENUM.BREAKING.string;
                }
                // 作業を最後までやり切ったときだけ数える (スキップは除く)
                if (!skipInProgress) trackEvent('pomodoro_complete', { cycle: cycles });
                if (!skipInProgress) notifyPhaseChange(status);
                break;
            default:
                break;
        }

    } else {
        time = remaining;
        updateTimerDisplay(remaining);
        // 毎秒送り直す: 拡張の service worker が休止していても、これで起こして状態を復元させる
        broadcastTimerState();
    }
}

// ボタンの表示更新
function buttonDisplayUpdate() {
    // スイッチ文
    switch (status) {
        case STATUS_ENUM.INITIAL.rawValue:
            startButton.style.display = 'inline-block';
            pauseButton.style.display = 'none';
            restartButton.style.display = 'none';
            skipButton.style.display = 'none';
            resetButton.style.display = 'none';
            break;
        case STATUS_ENUM.WORKING.rawValue:
            startButton.style.display = 'none';
            pauseButton.style.display = 'inline-block';
            restartButton.style.display = 'none';
            skipButton.style.display = 'inline-block';
            resetButton.style.display = 'inline-block';
            break;
        case STATUS_ENUM.WORKING_POSE.rawValue:
            startButton.style.display = 'none';
            pauseButton.style.display = 'none';
            restartButton.style.display = 'inline-block';
            // 一時停止中は timer() が POSE を処理しないため skip は機能しない。
            // 「見えるのに押せない」状態を避け、操作を再開/リセットに絞る。
            skipButton.style.display = 'none';
            resetButton.style.display = 'inline-block';
            break;
        case STATUS_ENUM.BREAKING.rawValue:
            startButton.style.display = 'none';
            pauseButton.style.display = 'inline-block';
            restartButton.style.display = 'none';
            skipButton.style.display = 'inline-block';
            resetButton.style.display = 'inline-block';
            break;
        case STATUS_ENUM.BREAKING_POSE.rawValue:
            startButton.style.display = 'none';
            pauseButton.style.display = 'none';
            restartButton.style.display = 'inline-block';
            skipButton.style.display = 'none';
            resetButton.style.display = 'inline-block';
            break;
        case STATUS_ENUM.LONGBREAKING.rawValue:
            startButton.style.display = 'none';
            pauseButton.style.display = 'inline-block';
            restartButton.style.display = 'none';
            skipButton.style.display = 'inline-block';
            resetButton.style.display = 'inline-block';
            break;
        case STATUS_ENUM.LONGBREAKING_POSE.rawValue:
            startButton.style.display = 'none';
            pauseButton.style.display = 'none';
            restartButton.style.display = 'inline-block';
            skipButton.style.display = 'none';
            resetButton.style.display = 'inline-block';
            break;
        default:
            break;
    }
}

// タイマーの表示切り替え
function timerDisplayUpdate() {
    switch (status) {
        case STATUS_ENUM.WORKING.rawValue:
            // 作業中
            time = workDuration;
            break;
        case STATUS_ENUM.BREAKING.rawValue:
            // 休憩中
            time = breakDuration;
            break;
        case STATUS_ENUM.LONGBREAKING.rawValue:
            // 長時間休憩中
            time = longBreakDuration;
            break;
        default:
            break;
    }
}

// ポモドーロ回数の表示切り替え
function countupCycles() {
    cycles++;
    cyclesElement.textContent = cycles;
    updatePhaseUI();
}

// ポモドーロ回数の表示切り替え
function resetCycles() {
    cycles = 0;
    cyclesElement.textContent = cycles;
    updatePhaseUI();
}

// イベントリスナー
startButton.addEventListener('click', function () {
    // 開始は待機(INITIAL)状態からのみ。作業中などに再発火しても
    // cycles を二重カウントしないようガードする。
    if (status !== STATUS_ENUM.INITIAL.rawValue) return;
    // ステータス→作業中
    status = STATUS_ENUM.WORKING.rawValue;
    statusElement.textContent = STATUS_ENUM.WORKING.string;
    trackEvent('timer_start', {
        work_source: workSourceSelect?.value || '',
        break_source: breakSourceSelect?.value || '',
    });
});

pauseButton.addEventListener('click', function () {
    // ステータス→一時停止中
    switch (status) {
        case STATUS_ENUM.WORKING.rawValue:
            status = STATUS_ENUM.WORKING_POSE.rawValue;
            statusElement.textContent = STATUS_ENUM.WORKING_POSE.string;
            break;
        case STATUS_ENUM.BREAKING.rawValue:
            status = STATUS_ENUM.BREAKING_POSE.rawValue;
            statusElement.textContent = STATUS_ENUM.BREAKING_POSE.string;
            break;
        case STATUS_ENUM.LONGBREAKING.rawValue:
            status = STATUS_ENUM.LONGBREAKING_POSE.rawValue;
            statusElement.textContent = STATUS_ENUM.LONGBREAKING_POSE.string;
            break;
        default:
            break;
    }

    // 音楽ストップ (currentSourceKey は維持し restart で再開できるようにする)
    pauseAllSources();
    MUSIC_MANAGER2.stop();
    releaseWakeLock();

});

restartButton.addEventListener('click', function () {
    // ステータス→再開
    switch (status) {
        case STATUS_ENUM.WORKING_POSE.rawValue:
            status = STATUS_ENUM.WORKING.rawValue;
            statusElement.textContent = STATUS_ENUM.WORKING.string;
            break;
        case STATUS_ENUM.BREAKING_POSE.rawValue:
            status = STATUS_ENUM.BREAKING.rawValue;
            statusElement.textContent = STATUS_ENUM.BREAKING.string;
            break;
        case STATUS_ENUM.LONGBREAKING_POSE.rawValue:
            status = STATUS_ENUM.LONGBREAKING.rawValue;
            statusElement.textContent = STATUS_ENUM.LONGBREAKING.string;
            break;
        default:
            break;
    }
});

skipButton.addEventListener('click', function () {
    // 終了時刻を現在に倒して即時完了扱いにする (timer() は time ではなく
    // 終了時刻を見るため、time=0 だけでは遷移しない)。
    time = 0;
    endTime = Date.now();
    clearInterval(intervalId);
    // 画面を操作して切り替えたときはデスクトップ通知を出さない
    skipInProgress = true;
    try { timer(); } finally { skipInProgress = false; }
});

resetButton.addEventListener('click', function () {
    // ステータス→開始
    resetCycles();
    status = STATUS_ENUM.INITIAL.rawValue;
    statusElement.textContent = STATUS_ENUM.INITIAL.string;

    // 音楽ストップ (currentSourceKey もクリア)
    resetSources();
    MUSIC_MANAGER2.stop();
    releaseWakeLock();
});

// ステータスの変更を監視
const observer = new MutationObserver((mutationsList) => {
    mutationsList.forEach((mutation) => {
        // textContentが変更されました
        if (mutation.type === 'childList') {
            // ここに変更時の処理を記述
            buttonDisplayUpdate();
            updatePhaseUI();
            updateActiveSourceDisplay();
            clearInterval(intervalId);
            switch (status) {
                case STATUS_ENUM.INITIAL.rawValue:
                    break;
                case STATUS_ENUM.WORKING.rawValue:
                    // 直前のステータスが一時停止中の場合
                    if (mutation.removedNodes[0]?.textContent !== STATUS_ENUM.WORKING_POSE.string) {
                        countupCycles();
                        timerDisplayUpdate();
                    }
                    startWorkingTimer();
                    break;
                case STATUS_ENUM.WORKING_POSE.rawValue:
                    break;
                case STATUS_ENUM.BREAKING.rawValue:
                    // 直前のステータスが一時停止中の場合
                    if (mutation.removedNodes[0]?.textContent !== STATUS_ENUM.BREAKING_POSE.string) {
                        timerDisplayUpdate();
                    }
                    startBreakingTimer();
                    break;
                case STATUS_ENUM.BREAKING_POSE.rawValue:
                    break;
                case STATUS_ENUM.LONGBREAKING.rawValue:
                    // 直前のステータスが一時停止中の場合
                    if (mutation.removedNodes[0]?.textContent !== STATUS_ENUM.LONGBREAKING_POSE.string) {
                        timerDisplayUpdate();
                    }
                    startBreakingTimer();
                    break;
                case STATUS_ENUM.LONGBREAKING_POSE.rawValue:
                    break;
                default:
                    break;
            }
            broadcastTimerState();
        }
    });
});

// 拡張機能のツールバーアイコンに残り時間を出すため、タイマーの状態を拡張へ渡す。
// relay.js (ISOLATED world) が受けて service worker に中継し、service worker が
// アイコン画像を描き直す。拡張機能が未インストールなら何もしない。
function broadcastTimerState() {
    if (!window.__POMODORO_YT_EXTENSION__) return;
    let phase = 'idle';
    let paused = false;
    switch (status) {
        case STATUS_ENUM.WORKING_POSE.rawValue: paused = true; // fallthrough
        case STATUS_ENUM.WORKING.rawValue: phase = 'work'; break;
        case STATUS_ENUM.BREAKING_POSE.rawValue: paused = true; // fallthrough
        case STATUS_ENUM.BREAKING.rawValue: phase = 'break'; break;
        case STATUS_ENUM.LONGBREAKING_POSE.rawValue: paused = true; // fallthrough
        case STATUS_ENUM.LONGBREAKING.rawValue: phase = 'longbreak'; break;
        default: break;
    }
    window.postMessage({
        __pomodoroYt: true,
        type: 'TIMER_STATE',
        phase,
        paused,
        // 動作中は終了時刻から拡張側が毎秒残りを計算する (ページの tick が間引かれても進む)。
        endTime: phase !== 'idle' && !paused ? endTime : null,
        remainingSeconds: time,
    }, '*');
}
window.addEventListener('pomodoro-yt-extension-ready', broadcastTimerState);

// 監視を開始（子ノードの変更を監視）
observer.observe(statusElement,
    {
        childList: true,
        characterData: true,
        characterDataOldValue: true,
        subtree: true // ← これを入れないと characterData は無視される
    }
);

// 拡張機能 (extension/) から呼ばれるフック。
// ES module スコープを跨いで呼ぶため明示的に window へ生やす。
// 引数 urls: YouTube 動画 URL の配列。返り値: { added: 実際に追加された件数 }。
window.PomodoroTimer = window.PomodoroTimer || {};
window.PomodoroTimer.addYouTubeUrls = function (urls) {
    if (!Array.isArray(urls)) return { added: 0 };

    const existingIds = new Set(
        getYouTubeUrls()
            .map((u) => YOUTUBE_MANAGER.extractVideoId(u))
            .filter(Boolean)
    );

    // 末尾の空行を一旦取り除いて、後で ensureTrailingEmpty() で復元する
    const last = youtubeListContainer && youtubeListContainer.lastElementChild;
    const lastInput = last && last.querySelector('input[type="url"]');
    if (lastInput && lastInput.value.trim() === '') last.remove();

    let added = 0;
    for (const u of urls) {
        const id = YOUTUBE_MANAGER.extractVideoId(u);
        if (!id) continue;
        if (existingIds.has(id)) continue;
        addYouTubeUrlInput(u);
        existingIds.add(id);
        added++;
    }

    ensureTrailingEmpty();
    saveAudioSourceSettings();
    scheduleUrlRefresh();
    return { added };
};

// 拡張機能インストール検出: content script (extension/content.js) が MAIN world で
// document_start に window.__POMODORO_YT_EXTENSION__ を立てるため、load 完了時点で
// 同期的にチェックすれば判定できる。未インストールかつ「今後表示しない」が立っていない
// ときだけ Bootstrap モーダルを表示する。
const EXT_DISMISS_KEY = 'pomodoro_yt_ext_dismissed';
window.addEventListener('load', () => {
    if (window.__POMODORO_YT_EXTENSION__) return;
    // 初回訪問は使い方案内を優先し、上級者向けの拡張モーダルは重ねて出さない
    if (welcomeShownOnLoad) return;
    try {
        if (localStorage.getItem(EXT_DISMISS_KEY) === 'true') return;
    } catch (_) { /* localStorage 不可は無視して表示する */ }
    const modalEl = document.getElementById('extInstallModal');
    if (!modalEl || typeof bootstrap === 'undefined') return;
    const modal = new bootstrap.Modal(modalEl);
    modalEl.addEventListener('hidden.bs.modal', () => {
        const dismiss = document.getElementById('extDismissForever');
        if (dismiss && dismiss.checked) {
            try { localStorage.setItem(EXT_DISMISS_KEY, 'true'); } catch (_) { }
        }
    }, { once: true });
    modal.show();
});

// ---------------------------------------------------------------------------
// Google カレンダー連携は廃止した (issue #21)。過去に連携していた人の端末に
// 残っているクライアント ID・アクセストークン・アカウント名などを消しておく。
const LEGACY_GCAL_KEYS = [
    'pomodoro_gcal_client_id',
    'pomodoro_gcal_connected',
    'pomodoro_gcal_orig_colors',
    'pomodoro_gcal_local_done',
    'pomodoro_gcal_account',
    'pomodoro_gcal_token',
];
try { LEGACY_GCAL_KEYS.forEach((k) => localStorage.removeItem(k)); } catch (_) { /* 無視 */ }

// ---------------------------------------------------------------------------
// サイドバーの「設定」アコーディオンの開閉状態を localStorage に覚える。
// 既定は畳む。一度ユーザーが開閉したら次回もその状態で開く。
const SIDEBAR_PANELS_KEY = 'pomodoro_sidebar_panels';
const SIDEBAR_PANEL_DEFAULTS = { settings: false };

function loadSidebarPanels() {
    try {
        const saved = JSON.parse(localStorage.getItem(SIDEBAR_PANELS_KEY) || 'null');
        if (!saved || typeof saved !== 'object') return { ...SIDEBAR_PANEL_DEFAULTS };
        return {
            settings: typeof saved.settings === 'boolean' ? saved.settings : SIDEBAR_PANEL_DEFAULTS.settings,
        };
    } catch (_) { return { ...SIDEBAR_PANEL_DEFAULTS }; }
}

function saveSidebarPanel(name, open) {
    try {
        const cur = loadSidebarPanels();
        cur[name] = !!open;
        localStorage.setItem(SIDEBAR_PANELS_KEY, JSON.stringify(cur));
    } catch (_) { /* 無視 */ }
}

// Bootstrap の Collapse を作る前に class / aria を直接あてる。
// こうするとアニメーション無しで最初からその状態で描画される (ちらつき防止)。
function applySidebarPanelState(panel, toggle, open) {
    if (!panel || !toggle) return;
    panel.classList.toggle('show', open);
    toggle.classList.toggle('collapsed', !open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function initSidebarPanels() {
    const state = loadSidebarPanels();
    [['settings', 'panel-settings']].forEach(([name, id]) => {
        const panel = document.getElementById(id);
        const toggle = document.getElementById(id + '-toggle');
        if (!panel || !toggle) return;
        applySidebarPanelState(panel, toggle, state[name]);
        panel.addEventListener('shown.bs.collapse', () => saveSidebarPanel(name, true));
        panel.addEventListener('hidden.bs.collapse', () => saveSidebarPanel(name, false));
    });
}
initSidebarPanels();

// ---------------------------------------------------------------------------
// 初めての人向けの使い方案内。初回訪問時だけ自動で表示し、表示した時点で
// 「見た」を記録する (閉じずに離れても 2 回目以降は出さない)。
// 以降はタイトル下の「使い方」ボタンから開ける。
const WELCOME_SEEN_KEY = 'pomodoro_welcome_seen';
const welcomeGuide = document.getElementById('welcome-guide');

function setWelcomeVisible(visible) {
    if (welcomeGuide) welcomeGuide.style.display = visible ? '' : 'none';
}

function initWelcomeGuide() {
    if (!welcomeGuide) return false;
    const close = () => setWelcomeVisible(false);
    document.getElementById('welcome-close-btn')?.addEventListener('click', close);
    document.getElementById('welcome-close-x')?.addEventListener('click', close);
    document.getElementById('welcome-open-btn')?.addEventListener('click', () => {
        setWelcomeVisible(true);
        welcomeGuide.scrollIntoView({ block: 'nearest' });
    });
    // 「設定を開く」: 設定パネルを開いて作業中の音源の選択欄へ移動する
    document.getElementById('welcome-open-settings')?.addEventListener('click', () => {
        const panel = document.getElementById('panel-settings');
        const toggle = document.getElementById('panel-settings-toggle');
        applySidebarPanelState(panel, toggle, true);
        saveSidebarPanel('settings', true);
        const select = document.getElementById('work-source');
        if (select) {
            select.scrollIntoView({ block: 'center' });
            select.focus();
        }
    });

    let seen = false;
    try { seen = localStorage.getItem(WELCOME_SEEN_KEY) === 'true'; } catch (_) { /* 不可なら初回扱い */ }
    if (seen) return false;
    setWelcomeVisible(true);
    try { localStorage.setItem(WELCOME_SEEN_KEY, 'true'); } catch (_) { /* 無視 */ }
    return true;
}
const welcomeShownOnLoad = initWelcomeGuide();

// テスト用フック (本番動作には不要だが、ヘッドレスの QA 環境で内部状態を検証するため)
window.PomodoroTimer = window.PomodoroTimer || {};
// ローカル再生の内部状態を覗くフック (ヘッドレスでは実再生ができないため)
window.PomodoroTimer.__localState = function () {
    return {
        currentId: LOCAL_MANAGER.currentId,
        usingVideo: !!LOCAL_MANAGER._usingVideo,
        queueIds: localQueueIds(),
        allIds: localItems.map((it) => it.id),
    };
};
window.PomodoroTimer.__rotateLocal = function (id) { rotateLocalItemToEnd(id); };


// ---------------------------------------------------------------------------
// 案 A の画面表示 (issue #32)
// 状態ごとの色 (body[data-phase])・残り時間のリング・次のフェーズの案内・
// 回数ドット・タブ名の残り時間・Space キー操作・音量を下げすぎたときの注意。
// ここの関数はモジュール読み込みの途中 (この行より前) から呼ばれることがあるので、
// 要素は const で持たず毎回取り直す (TDZ で落ちないように)。
function ringProgressEl() { return document.getElementById('timer-ring-progress'); }
function baseTitle() {
    return document.querySelector('meta[property="og:title"]')?.content || 'ポモドーロタイマー';
}
const RING_LENGTH = 2 * Math.PI * 46; // SVG の円 (r=46) の周長
{
    const ring = ringProgressEl();
    if (ring) {
        ring.style.strokeDasharray = String(RING_LENGTH);
        ring.style.strokeDashoffset = '0';
    }
}

function phaseOf(st) {
    switch (st) {
        case STATUS_ENUM.WORKING.rawValue: return 'work';
        case STATUS_ENUM.BREAKING.rawValue:
        case STATUS_ENUM.LONGBREAKING.rawValue: return 'break';
        case STATUS_ENUM.WORKING_POSE.rawValue:
        case STATUS_ENUM.BREAKING_POSE.rawValue:
        case STATUS_ENUM.LONGBREAKING_POSE.rawValue: return 'pause';
        default: return 'idle';
    }
}

// いまのフェーズの長さ (秒)。リングの割合計算に使う。
function phaseTotalSeconds(st) {
    switch (st) {
        case STATUS_ENUM.WORKING.rawValue:
        case STATUS_ENUM.WORKING_POSE.rawValue: return workDuration;
        case STATUS_ENUM.BREAKING.rawValue:
        case STATUS_ENUM.BREAKING_POSE.rawValue: return breakDuration;
        case STATUS_ENUM.LONGBREAKING.rawValue:
        case STATUS_ENUM.LONGBREAKING_POSE.rawValue: return longBreakDuration;
        default: return 0;
    }
}

function updateRingAndTitle(remaining) {
    renderTimerPips();
    const total = phaseTotalSeconds(status);
    const ring = ringProgressEl();
    if (ring) {
        const ratio = total > 0 ? Math.min(1, Math.max(0, remaining / total)) : 1;
        ring.style.strokeDasharray = String(2 * Math.PI * 46);
        ring.style.strokeDashoffset = String(2 * Math.PI * 46 * (1 - ratio));
    }
    // シアター表示のバー下端の進捗線用 (経過した割合)
    document.body.style.setProperty('--pt-elapsed', String(total > 0 ? 1 - Math.min(1, Math.max(0, remaining / total)) : 0));
    renderYouTubeStrip();
    if (status === undefined || status === STATUS_ENUM.INITIAL.rawValue) {
        document.title = baseTitle();
    } else {
        const statusText = statusElement ? statusElement.textContent : '';
        document.title = `${timerElement.textContent} ${statusText} | ポモドーロタイマー`;
    }
}

function updatePhaseUI() {
    const phase = phaseOf(status);
    document.body.dataset.phase = phase;
    const min = (sec) => Math.round(sec / oneMinits);
    const nextPhaseEl = document.getElementById('next-phase');
    if (nextPhaseEl) {
        let text;
        switch (status) {
            case STATUS_ENUM.WORKING.rawValue:
                text = `次は ${min(cycles % longBreakFrequency === 0 ? longBreakDuration : breakDuration)}分の休憩`;
                break;
            case STATUS_ENUM.BREAKING.rawValue:
            case STATUS_ENUM.LONGBREAKING.rawValue:
                text = `次は ${min(workDuration)}分の作業`;
                break;
            case STATUS_ENUM.WORKING_POSE.rawValue:
            case STATUS_ENUM.BREAKING_POSE.rawValue:
            case STATUS_ENUM.LONGBREAKING_POSE.rawValue:
                text = '「再開」で続きから進みます';
                break;
            default:
                text = `${min(workDuration)}分の作業から始めます`;
        }
        nextPhaseEl.textContent = text;
    }
    // 4 回で 1 セット。いまのセットで何回目かを丸で見せる
    const inSet = cycles === 0 ? 0 : ((cycles - 1) % longBreakFrequency) + 1;
    document.querySelectorAll('.cycle-dots i').forEach((el, i) => el.classList.toggle('on', i < inSet));
    if (status === STATUS_ENUM.INITIAL.rawValue) updateTimerDisplay(workDuration);
    else updateRingAndTitle(time);
}

// いま出ている主ボタン (スタート / 一時停止 / 再開) を押す。Space キーとワイプのボタンで使う
function pressMainButton() {
    const target = [startButton, pauseButton, restartButton].find((b) => b && b.style.display !== 'none');
    if (!target) return false;
    target.click();
    return true;
}

// Space キーで開始・一時停止・再開 (入力欄やボタン上では既定の動作を優先する)
document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' && e.key !== ' ') return;
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, select, button, a, audio, video, iframe, [contenteditable=""], [contenteditable="true"], .modal.show')) return;
    if (pressMainButton()) e.preventDefault();
});

// 音量 0 の注意は、音量を 5% 未満に下げたときだけ出す (以前は常時赤字で出していた)
const volumeWarningEl = document.getElementById('volume-warning');
const volumeWatchedEls = ['audioPlayer', 'audioPlayer3', 'localAudioPlayer', 'localVideoPlayer']
    .map((id) => document.getElementById(id))
    .filter(Boolean);
function updateVolumeWarning() {
    if (!volumeWarningEl) return;
    const low = volumeWatchedEls.some((el) => el.muted || el.volume < 0.05);
    volumeWarningEl.hidden = !low;
}
volumeWatchedEls.forEach((el) => el.addEventListener('volumechange', updateVolumeWarning));
updateVolumeWarning();

// スマホ・狭い PC では設定がページ下に出るので、開いたらそこまでスクロールする
document.getElementById('panel-settings')?.addEventListener('shown.bs.collapse', (e) => {
    if (e.target.id !== 'panel-settings') return;
    // PC は右からの引き出しなのでスクロール不要 (#60)
    if (window.matchMedia('(min-width: 992px)').matches) return;
    e.target.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// ---------------------------------------------------------------------------
// 再生リストのサムネイル列 (動画の下, #60)。今のモードで流す動画を順に並べ、
// クリックでその動画へ切り替える。ドラッグ (タッチは長押し) で並び替えられる (#62)。
// 追加・削除は設定の一覧で行う。
// var: タイマー表示の更新から初期化前に呼ばれても TDZ で落ちないように
var ytStripEl = document.getElementById('yt-strip');
var _ytStripSig = null;
function renderYouTubeStrip() {
    if (!ytStripEl) return;
    const ids = youtubeQueueIds();
    const sig = ids.join(',');
    if (sig !== _ytStripSig) {
        _ytStripSig = sig;
        ytStripEl.replaceChildren();
        if (ids.length > 0) {
            ids.forEach((id, i) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'yt-strip-item';
                b.dataset.videoId = id;
                b.dataset.idx = String(i);
                b.setAttribute('role', 'listitem');
                b.setAttribute('aria-label', `${i + 1} 本目の動画を再生`);
                b.title = 'クリックで再生・ドラッグで並び替え・Delete で削除';
                const img = document.createElement('img');
                img.alt = '';
                img.draggable = false;
                img.loading = 'lazy';
                img.src = `https://img.youtube.com/vi/${id}/mqdefault.jpg`;
                b.appendChild(img);
                // 右上角の ✕ (マウスオーバーで出る)。ボタンの中にボタンは置けないので span にし、
                // キーボードでは Delete / Backspace で同じ削除ができる (#64)
                const del = document.createElement('span');
                del.className = 'yt-strip-del';
                del.setAttribute('aria-hidden', 'true');
                del.title = '再生リストから削除';
                del.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
                b.appendChild(del);
                b.addEventListener('click', (e) => {
                    if (_ytStripSuppressClick) { _ytStripSuppressClick = false; e.preventDefault(); return; }
                    if (e.target.closest('.yt-strip-del')) { removeYouTubeFromStrip(Number(b.dataset.idx)); return; }
                    playYouTubeFromStrip(id);
                });
                ytStripEl.appendChild(b);
            });
            const add = document.createElement('button');
            add.type = 'button';
            add.className = 'yt-strip-item yt-strip-add';
            add.setAttribute('aria-label', '再生リストを編集');
            add.title = '再生リストを編集';
            add.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
            add.addEventListener('click', openSettingsPanel);
            ytStripEl.appendChild(add);
        }
    }
    const cur = YOUTUBE_MANAGER.currentVideoId;
    ytStripEl.querySelectorAll('.yt-strip-item[data-video-id]').forEach((el) => {
        const on = el.dataset.videoId === cur;
        el.classList.toggle('is-current', on);
        if (on) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
    });
}

// ---------------------------------------------------------------------------
// サムネイル列のドラッグ並び替え (#62)
// マウスは 6px 動かしたら、タッチは長押し (350ms) でつかむ。普通のスワイプは横スクロールのまま。
// 離したら設定の一覧の該当行も同じ順に入れ替えて保存し、再生にも反映する
// (設定一覧でのドラッグと同じく、先頭が変わったときだけ頭から流し直す)。
var _ytStripDrag = null;
var _ytStripSuppressClick = false;
const YT_STRIP_LONGPRESS_MS = 350;

// 今のモードで再生対象になっている一覧の行 (= サムネイル列と同じ並び・同じ数)
function activeYouTubeRows() {
    if (!youtubeListContainer) return [];
    const study = currentYouTubeMode() === 'study';
    return Array.from(youtubeListContainer.querySelectorAll('.yt-url-row')).filter((row) => {
        const input = row.querySelector('input[type="url"]');
        const url = input ? input.value.trim() : '';
        if (!url || !YOUTUBE_MANAGER.extractVideoId(url)) return false;
        const check = row.querySelector('.yt-study-check');
        const isStudy = check ? check.checked : false;
        return study ? isStudy : !isStudy;
    });
}

// order[k] = 新しい k 番目に来る、元の並びでの番号。もう一方のモードの行の位置は動かさない。
function applyYouTubeStripOrder(order) {
    const rows = activeYouTubeRows();
    if (order.length !== rows.length) return;
    if (order.every((v, k) => v === k)) return;
    const before = youtubeQueueIds();
    const marks = rows.map((row) => {
        const mark = document.createComment('');
        row.replaceWith(mark);
        return mark;
    });
    marks.forEach((mark, k) => mark.replaceWith(rows[order[k]]));
    saveAudioSourceSettings();
    const after = youtubeQueueIds();
    if (after.join(',') === before.join(',')) return;
    reorderYouTubeQueue((after[0] || null) !== (before[0] || null));
}

// サムネイルの ✕: 設定の一覧から該当行を消す (設定一覧の ✕ と同じ処理)。
// 流している動画を消したら、次の動画へ進む (scheduleUrlRefresh が今の一覧で流し直す)。
function removeYouTubeFromStrip(idx) {
    const row = activeYouTubeRows()[idx];
    if (!row) return;
    row.remove();
    ensureTrailingEmpty();
    saveAudioSourceSettings();
    scheduleUrlRefresh();
    renderYouTubeStrip();
}

function ytStripItems() {
    return ytStripEl ? Array.from(ytStripEl.querySelectorAll('.yt-strip-item[data-video-id]')) : [];
}

function commitYouTubeStripDom() {
    const order = ytStripItems().map((el) => Number(el.dataset.idx));
    applyYouTubeStripOrder(order);
}

function startYouTubeStripDrag() {
    const d = _ytStripDrag;
    if (!d || d.active) return;
    d.active = true;
    clearTimeout(d.timer);
    try { d.item.setPointerCapture(d.pointerId); } catch (_) { /* 無視 */ }
    d.item.classList.add('is-dragging');
    ytStripEl.classList.add('is-sorting');
    if (d.pointerType === 'touch' && navigator.vibrate) { try { navigator.vibrate(10); } catch (_) {} }
}

function moveYouTubeStripDrag(clientX) {
    const d = _ytStripDrag;
    const others = ytStripItems().filter((el) => el !== d.item);
    const next = others.find((el) => {
        const r = el.getBoundingClientRect();
        return clientX < r.left + r.width / 2;
    });
    const anchorEl = next || ytStripEl.querySelector('.yt-strip-add');
    if (anchorEl !== d.item.nextElementSibling) ytStripEl.insertBefore(d.item, anchorEl);
    // 端に寄せたら列をスクロールする
    const box = ytStripEl.getBoundingClientRect();
    const edge = 40;
    if (clientX < box.left + edge) ytStripEl.scrollLeft -= 12;
    else if (clientX > box.right - edge) ytStripEl.scrollLeft += 12;
}

function endYouTubeStripDrag(commit) {
    const d = _ytStripDrag;
    _ytStripDrag = null;
    if (!d) return;
    clearTimeout(d.timer);
    if (!d.active) return;
    d.item.classList.remove('is-dragging');
    ytStripEl.classList.remove('is-sorting');
    _ytStripSuppressClick = true;
    setTimeout(() => { _ytStripSuppressClick = false; }, 400);
    if (commit) commitYouTubeStripDom();
    else { _ytStripSig = null; renderYouTubeStrip(); }
}

if (ytStripEl) {
    ytStripEl.addEventListener('pointerdown', (e) => {
        const item = e.target.closest('.yt-strip-item[data-video-id]');
        if (!item || (e.pointerType === 'mouse' && e.button !== 0)) return;
        if (e.target.closest('.yt-strip-del')) return; // ✕ からはドラッグを始めない
        endYouTubeStripDrag(false);
        _ytStripDrag = {
            item, pointerId: e.pointerId, pointerType: e.pointerType,
            startX: e.clientX, startY: e.clientY, active: false, timer: null,
        };
        if (e.pointerType !== 'mouse') {
            _ytStripDrag.timer = setTimeout(startYouTubeStripDrag, YT_STRIP_LONGPRESS_MS);
        }
    });
    ytStripEl.addEventListener('pointermove', (e) => {
        const d = _ytStripDrag;
        if (!d || e.pointerId !== d.pointerId) return;
        if (!d.active) {
            const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
            if (d.pointerType === 'mouse') {
                if (dist > 6) startYouTubeStripDrag();
                else return;
            } else {
                // 長押しの前に指が動いた = スクロールしたい
                if (dist > 10) endYouTubeStripDrag(false);
                return;
            }
        }
        e.preventDefault();
        moveYouTubeStripDrag(e.clientX);
    });
    ytStripEl.addEventListener('pointerup', (e) => {
        if (_ytStripDrag && e.pointerId === _ytStripDrag.pointerId) endYouTubeStripDrag(true);
    });
    ytStripEl.addEventListener('pointercancel', (e) => {
        if (_ytStripDrag && e.pointerId === _ytStripDrag.pointerId) endYouTubeStripDrag(true);
    });
    // つかんでいる間はタッチでページ / 列がスクロールしないようにする
    ytStripEl.addEventListener('touchmove', (e) => {
        if (_ytStripDrag && _ytStripDrag.active) e.preventDefault();
    }, { passive: false });
    // 長押しで出る画像メニューを抑える
    ytStripEl.addEventListener('contextmenu', (e) => {
        if (e.target.closest('.yt-strip-item[data-video-id]')) e.preventDefault();
    });
    // キーボード: Delete / Backspace で削除し、隣のサムネイルへフォーカスを移す
    ytStripEl.addEventListener('keydown', (e) => {
        if (e.key !== 'Delete' && e.key !== 'Backspace') return;
        const item = e.target.closest('.yt-strip-item[data-video-id]');
        if (!item) return;
        e.preventDefault();
        const pos = ytStripItems().indexOf(item);
        removeYouTubeFromStrip(Number(item.dataset.idx));
        const rest = ytStripItems();
        (rest[Math.min(pos, rest.length - 1)] || ytStripEl.querySelector('.yt-strip-add'))?.focus();
    });
    // キーボード: Alt + ← / → で 1 つずつ動かす
    ytStripEl.addEventListener('keydown', (e) => {
        if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        const item = e.target.closest('.yt-strip-item[data-video-id]');
        if (!item) return;
        const items = ytStripItems();
        const from = items.indexOf(item);
        const to = from + (e.key === 'ArrowLeft' ? -1 : 1);
        if (to < 0 || to >= items.length) return;
        e.preventDefault();
        const order = items.map((el) => Number(el.dataset.idx));
        [order[from], order[to]] = [order[to], order[from]];
        applyYouTubeStripOrder(order);
        renderYouTubeStrip();
        ytStripItems()[to]?.focus();
    });
}

function playYouTubeFromStrip(videoId) {
    // キューを今のモードの並びにそろえてから切り替える (鳴らしていないときは頭出しだけ)
    if (isPlayingState() && sourceKind(currentSourceKey) === 'youtube') {
        YOUTUBE_MANAGER.queue = youtubeQueueIds();
    }
    YOUTUBE_MANAGER.jumpTo(videoId);
    renderYouTubeStrip();
}

function openSettingsPanel() {
    const panel = document.getElementById('panel-settings');
    if (!panel || panel.classList.contains('show')) return;
    document.getElementById('panel-settings-toggle')?.click();
}

// 設定の引き出しは Esc で閉じる
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const panel = document.getElementById('panel-settings');
    if (!panel || !panel.classList.contains('show')) return;
    if (document.querySelector('.modal.show')) return;
    document.getElementById('panel-settings-toggle')?.click();
});

// ---------------------------------------------------------------------------
// シアター表示 (#60): タイマーを上部のバーにして動画を全幅で見せる。オン/オフは保存する。
const THEATER_KEY = 'pomodoro_theater';
const theaterBtn = document.getElementById('theater-btn');
function applyTheater(on) {
    document.body.classList.toggle('theater', on);
    if (theaterBtn) {
        theaterBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        const label = document.getElementById('theater-btn-label');
        if (label) label.textContent = on ? '通常表示に戻す' : 'シアター表示';
    }
}
let theaterOn = false;
try { theaterOn = localStorage.getItem(THEATER_KEY) === '1'; } catch (_) { /* 無視 */ }
applyTheater(theaterOn);
theaterBtn?.addEventListener('click', () => {
    theaterOn = !theaterOn;
    applyTheater(theaterOn);
    try { localStorage.setItem(THEATER_KEY, theaterOn ? '1' : '0'); } catch (_) { /* 無視 */ }
});
// t キーでシアター表示を切り替える (#66。YouTube と同じキー)。ボタンが出ているとき
// (YouTube を流しているとき) だけ効く。入力欄では文字入力を優先する。
document.addEventListener('keydown', (e) => {
    if (e.key !== 't' && e.key !== 'T') return;
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], .modal.show')) return;
    if (!theaterBtn || theaterBtn.offsetParent === null) return;
    e.preventDefault();
    theaterBtn.click();
});

main();
updatePhaseUI();
// 前回の表示が拡張アイコンに残っていれば消す (リロード直後は待機中)
broadcastTimerState();
updateActiveSourceDisplay();
// ---------------------------------------------------------------------------
// デスクトップ通知 (issue #26)
// タイマーが終わって作業・休憩が切り替わったとき、タイマー音に加えて
// Web Notifications API で通知を出す。設定のスイッチをオンにした操作で許可を求め、
// 非対応・ブロック時はスイッチをオフに戻して理由を表示する (音だけで知らせる)。
const NOTIFY_ENABLED_KEY = 'pomodoro_notifications_enabled';
const notifyToggle = document.getElementById('notify-toggle');
const notifyStatusEl = document.getElementById('notify-status');

function notificationsSupported() {
    return typeof window.Notification === 'function';
}

function loadNotifyEnabled() {
    try { return localStorage.getItem(NOTIFY_ENABLED_KEY) === 'true'; } catch (_) { return false; }
}

function saveNotifyEnabled(on) {
    try { localStorage.setItem(NOTIFY_ENABLED_KEY, on ? 'true' : 'false'); } catch (_) { /* 無視 */ }
}

function setNotifyStatus(text) {
    if (notifyStatusEl) notifyStatusEl.textContent = text || '';
}

const NOTIFY_MSG_UNSUPPORTED = 'このブラウザはデスクトップ通知に対応していません。タイマー音だけでお知らせします。';
const NOTIFY_MSG_DENIED = '通知がブロックされています。アドレスバー左のアイコンからこのサイトの「通知」を「許可」にしてから、もう一度オンにしてください。';

// 表示中のスイッチを、保存値と現在の許可状態に合わせる
function syncNotifyToggle() {
    if (!notifyToggle) return;
    if (!notificationsSupported()) {
        notifyToggle.checked = false;
        notifyToggle.disabled = true;
        setNotifyStatus(NOTIFY_MSG_UNSUPPORTED);
        return;
    }
    const perm = Notification.permission;
    if (perm === 'denied') {
        notifyToggle.checked = false;
        // オンのつもりの人にだけ理由を見せる
        setNotifyStatus(loadNotifyEnabled() ? NOTIFY_MSG_DENIED : '');
        return;
    }
    // 'default' (未決定) のままオンが保存されていても、許可が出るまでは通知できない
    notifyToggle.checked = loadNotifyEnabled() && perm === 'granted';
    setNotifyStatus('');
}

if (notifyToggle) {
    notifyToggle.addEventListener('change', async () => {
        if (!notifyToggle.checked) {
            saveNotifyEnabled(false);
            setNotifyStatus('');
            return;
        }
        if (!notificationsSupported()) {
            syncNotifyToggle();
            return;
        }
        let perm = Notification.permission;
        if (perm === 'default') {
            try {
                perm = await Notification.requestPermission();
            } catch (_) {
                perm = Notification.permission;
            }
        }
        if (perm === 'granted') {
            saveNotifyEnabled(true);
            setNotifyStatus('');
            notifyToggle.checked = true;
        } else {
            saveNotifyEnabled(perm === 'denied');
            notifyToggle.checked = false;
            setNotifyStatus(perm === 'denied' ? NOTIFY_MSG_DENIED : '通知が許可されませんでした。オンにするともう一度確認します。');
        }
    });
    syncNotifyToggle();
    // 別タブやサイト設定で許可が変わったら、戻ってきたときに表示を合わせる
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') syncNotifyToggle();
    });
}

function formatMinutes(sec) {
    return `${Math.max(1, Math.round(sec / oneMinits))}分`;
}

// 直前に出したフェーズ通知 (次の通知を出す前に閉じる)
let lastPhaseNotification = null;

// 切り替わった先のステータスに合わせて通知を出す。失敗しても音は鳴るので握りつぶす。
function notifyPhaseChange(nextStatus) {
    if (!notificationsSupported() || !loadNotifyEnabled()) return;
    if (Notification.permission !== 'granted') return;

    let title;
    let body;
    switch (nextStatus) {
        case STATUS_ENUM.WORKING.rawValue:
            title = '作業の時間です';
            body = `${cycles + 1} 回目のポモドーロ（${formatMinutes(workDuration)}）を始めましょう。`;
            break;
        case STATUS_ENUM.BREAKING.rawValue:
            title = '休憩の時間です';
            body = `お疲れさまでした。${formatMinutes(breakDuration)}休憩しましょう。`;
            break;
        case STATUS_ENUM.LONGBREAKING.rawValue:
            title = '長い休憩の時間です';
            body = `${cycles} 回分お疲れさまでした。${formatMinutes(longBreakDuration)}休憩しましょう。`;
            break;
        default:
            return;
    }

    try {
        // 前回の通知は閉じてから出し直す。同じ tag で置き換える方式 (tag 固定 + renotify) は
        // macOS だと通知センター内で静かに差し替わるだけでバナーが出ないため (issue #30)、
        // tag は毎回変える。
        if (lastPhaseNotification) {
            try { lastPhaseNotification.close(); } catch (_) { /* 無視 */ }
        }
        const n = new Notification(title, {
            body,
            icon: 'img/favicon-192.png',
            tag: `pomodoro-phase-${Date.now()}`,
            // タイマー音が鳴るので、OS の通知音は重ねない
            silent: true,
        });
        lastPhaseNotification = n;
        n.addEventListener('click', () => {
            window.focus();
            n.close();
        });
        n.addEventListener('close', () => {
            if (lastPhaseNotification === n) lastPhaseNotification = null;
        });
    } catch (_) {
        // Android Chrome などは new Notification() を許さない (Service Worker 必須)。
        // その場合は従来どおり音だけで知らせる。
    }
}
