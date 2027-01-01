// 実際の extension/ を読み込み、タイマーの残り時間がツールバーアイコンに届くことの検証 (#74)。
import { test, expect, chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const EXT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../extension');

test('拡張を読み込むと、作業中はアイコンに残り時間が出て、リセットで元に戻る', async ({ baseURL }, testInfo) => {
  const launch = testInfo.project.use.launchOptions || {};
  const context = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-ext-')), {
    ...launch,
    channel: 'chromium', // 拡張は新ヘッドレスでのみ動く
    args: [...(launch.args || []), `--disable-extensions-except=${EXT_DIR}`, `--load-extension=${EXT_DIR}`],
  });
  try {
    await context.route(/googletagmanager|google-analytics|voicy\.jp/, (r) => r.abort());
    const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const title = () => sw.evaluate(() => chrome.action.getTitle({}));
    const page = await context.newPage();
    await page.goto(`${baseURL}/index.html`);
    await page.click('#start-btn');
    await expect.poll(title).toMatch(/^作業中 残り 2[45]:\d\d$/);
    await page.click('#pause-btn');
    await expect.poll(title).toMatch(/^作業中 \(一時停止\) 残り/);
    await page.click('#reset-btn');
    await expect.poll(title).toBe('PomodoroTimer');
    // 余計な権限を持たない
    expect(await sw.evaluate(() => chrome.runtime.getManifest().permissions)).toEqual(['storage']);
  } finally {
    await context.close();
  }
});
