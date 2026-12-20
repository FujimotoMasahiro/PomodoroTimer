// 拡張アイコンの「YouTube タブを取り込む」を、タイマーがアプリ (別ウィンドウ) で
// 開かれていても使えることの検証 (issue #69)。
// 実際の extension/ を読み込んだ Chromium で、タイマーを app 相当の別ウィンドウ
// (popup 型) に、YouTube タブを通常ウィンドウに置き、YouTube タブ側を表示した状態で
// アイコンのクリック処理 (collectYouTubeTabs) を呼ぶ。
import { test, expect, chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXT_DIR = path.resolve(__dirname, '../../extension');

const NOISE_HOSTS = [
  'googletagmanager.com', 'google-analytics.com', 'www.youtube.com/iframe_api',
  'img.youtube.com', 'i.ytimg.com', 'voicy.jp',
];

const VIDEO_A = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';
const VIDEO_B = 'https://www.youtube.com/watch?v=bbbbbbbbbbb';

async function launchWithExtension(testInfo) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-ext-'));
  const launch = testInfo.project.use.launchOptions || {};
  const context = await chromium.launchPersistentContext(userDataDir, {
    ...launch,
    channel: 'chromium', // 拡張は新ヘッドレスでのみ動く
    args: [...(launch.args || []), `--disable-extensions-except=${EXT_DIR}`, `--load-extension=${EXT_DIR}`],
  });
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (NOISE_HOSTS.some((h) => url.includes(h))) return route.abort();
    if (/^https:\/\/www\.youtube\.com\/watch/.test(url)) {
      return route.fulfill({ contentType: 'text/html', body: '<title>fake youtube</title><p>video</p>' });
    }
    return route.continue();
  });
  await context.addInitScript(() => {
    localStorage.setItem('pomodoro_yt_ext_dismissed', 'true');
    localStorage.setItem('pomodoro_welcome_seen', 'true');
  });
  let [sw] = context.serviceWorkers();
  if (!sw) sw = await context.waitForEvent('serviceworker');
  return { context, sw };
}

const queueUrls = (page) => page.evaluate(() =>
  [...document.querySelectorAll('#youtube-url-list input[type="url"]')].map((i) => i.value).filter(Boolean));

test.describe('拡張: 全ウィンドウの YouTube タブをアプリ窓のタイマーへ取り込む (#69)', () => {
  test('YouTube 側のウィンドウでアイコンを押しても、別ウィンドウのタイマーに取り込んでタブを閉じる', async ({ baseURL }, testInfo) => {
    const { context, sw } = await launchWithExtension(testInfo);
    try {
      // 通常ウィンドウに YouTube タブを 2 枚
      const yt1 = await context.newPage();
      await yt1.goto(VIDEO_A);
      const yt2 = await context.newPage();
      await yt2.goto(VIDEO_B);

      // タイマーはアプリ相当の別ウィンドウ (popup 型) で開く
      const timerPagePromise = context.waitForEvent('page', (p) => p.url().startsWith(baseURL));
      await sw.evaluate((url) => chrome.windows.create({ url, type: 'popup', focused: false }), `${baseURL}/index.html`);
      const timer = await timerPagePromise;
      await timer.waitForLoadState('load');
      await expect.poll(() => timer.evaluate(() => typeof window.PomodoroTimer?.addYouTubeUrls)).toBe('function');

      // アイコンを押した窓のアクティブタブ = YouTube の状態でクリック処理を呼ぶ
      await sw.evaluate(async (videoUrl) => {
        const [clicked] = await chrome.tabs.query({ url: videoUrl });
        await collectYouTubeTabs(clicked);
      }, VIDEO_B);

      await expect.poll(() => queueUrls(timer)).toEqual(expect.arrayContaining([VIDEO_A, VIDEO_B]));
      await expect.poll(() => sw.evaluate(() => chrome.tabs.query({ url: '*://www.youtube.com/watch*' }).then((t) => t.length))).toBe(0);
      // タイマーの窓は閉じない
      expect(timer.isClosed()).toBe(false);
    } finally {
      await context.close();
    }
  });

  test('タイマーが開いていなければ何もしない (YouTube タブは閉じない)', async ({}, testInfo) => {
    const { context, sw } = await launchWithExtension(testInfo);
    try {
      const yt = await context.newPage();
      await yt.goto(VIDEO_A);
      await sw.evaluate(async (videoUrl) => {
        const [clicked] = await chrome.tabs.query({ url: videoUrl });
        await collectYouTubeTabs(clicked);
      }, VIDEO_A);
      expect(yt.isClosed()).toBe(false);
    } finally {
      await context.close();
    }
  });
});
