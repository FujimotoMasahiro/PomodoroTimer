// YouTube 機能の廃止 (#74): 画面に残っていないこと、以前 YouTube を選んでいた人が BGM で普通に使えること。
import { test, expect, gotoApp, audioState } from './fixtures.js';

const KEY = 'pomodoro_audio_source_settings';
const OLD = {
  workSource: 'youtube', breakSource: 'youtube', voicyUrl: '', youtubeMode: 'study',
  youtubeUrls: [{ url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', study: true }],
};

test('画面に YouTube の文言・選択肢・読み込みが無い', async ({ page }) => {
  const requests = [];
  page.on('request', (r) => { if (/youtube|ytimg/.test(r.url())) requests.push(r.url()); });
  await gotoApp(page);
  await page.click('#start-btn');
  await expect(page.locator('option[value="youtube"]')).toHaveCount(0);
  expect(await page.content()).not.toMatch(/youtube/i);
  expect(requests).toEqual([]);
});

test('以前 YouTube を選んでいた人は BGM になり、スタートできる。旧再生リストは消さない', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await gotoApp(page, { localStorage: { [KEY]: JSON.stringify(OLD), pomodoro_theater: '1' } });
  await expect(page.locator('#work-source')).toHaveValue('bgm');
  await expect(page.locator('#break-source')).toHaveValue('bgm');
  await page.click('#start-btn');
  await expect.poll(async () => (await audioState(page, 'audioPlayer')).paused).toBe(false);

  await page.selectOption('#break-source', 'none');
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  expect(saved).toMatchObject({ workSource: 'bgm', breakSource: 'none', youtubeUrls: OLD.youtubeUrls });
  expect(errors).toEqual([]);
});
