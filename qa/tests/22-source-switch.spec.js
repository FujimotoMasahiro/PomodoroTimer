// 再生中に音源プルダウンを切り替えたときの検証 (#38)。
//  - 再生中: 旧音源を止め、新しい音源をすぐ鳴らす
//  - 一時停止中: 何も鳴らさず、再開時に新しい音源で始まる
//  - 休憩中の音源を変えても、作業中の再生には影響しない
import { test, expect, gotoApp, audioState } from './fixtures.js';

const VOICY_URL = 'https://voicy.jp/embed/channel/123';
const bgmPaused = async (page) => (await audioState(page, 'audioPlayer')).paused;
const voicyFrame = (page) => page.locator('#voicyContainer iframe');

async function open(page, workSource) {
  await gotoApp(page, {
    localStorage: { pomodoro_audio_source_settings: JSON.stringify({ workSource, voicyUrl: VOICY_URL }) },
  });
}

test.describe('音源プルダウンの切り替え (#38)', () => {
  test('再生中に Voicy → BGM: Voicy が外れ、作業中BGM がすぐ鳴る', async ({ page }) => {
    await open(page, 'voicy');
    await page.click('#start-btn');
    await expect(voicyFrame(page)).toHaveCount(1);
    await page.selectOption('#work-source', 'bgm');
    await expect(voicyFrame(page)).toHaveCount(0);
    await expect.poll(() => bgmPaused(page)).toBe(false);
    await expect(page.locator('#active-source-label')).toHaveText('作業中BGM');
  });

  test('再生中に BGM → Voicy / 音なし: BGM が止まる', async ({ page }) => {
    await open(page, 'bgm');
    await page.click('#start-btn');
    await expect.poll(() => bgmPaused(page)).toBe(false);
    await page.selectOption('#work-source', 'voicy');
    await expect.poll(() => bgmPaused(page)).toBe(true);
    await expect(voicyFrame(page)).toHaveCount(1);
    await page.selectOption('#work-source', 'bgm');
    await expect.poll(() => bgmPaused(page)).toBe(false);
    await page.selectOption('#work-source', 'none');
    await expect.poll(() => bgmPaused(page)).toBe(true);
  });

  test('一時停止中に切り替えても鳴らさず、再開時に新しい音源で始まる', async ({ page }) => {
    await open(page, 'voicy');
    await page.click('#start-btn');
    await page.click('#pause-btn');
    await page.selectOption('#work-source', 'bgm');
    await page.waitForTimeout(400);
    expect(await bgmPaused(page)).toBe(true);
    await page.click('#restart-btn');
    await expect.poll(() => bgmPaused(page)).toBe(false);
  });

  test('休憩中の音源を変えても、作業中の再生には影響しない', async ({ page }) => {
    await open(page, 'bgm');
    await page.click('#start-btn');
    await expect.poll(() => bgmPaused(page)).toBe(false);
    await page.selectOption('#break-source', 'none');
    await page.waitForTimeout(400);
    expect(await bgmPaused(page)).toBe(false);
  });
});
