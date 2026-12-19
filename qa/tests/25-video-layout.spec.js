// YouTube 動画を大きく見せるレイアウト (#60)。
//  - PC では設定を右からの引き出しにし、開いても動画の列を縮めない
//  - 再生リストのサムネイル列を動画の下に出し、クリックでその動画へ切り替える
//  - 「シアター表示」: タイマーを上部のバーにして動画を全幅で見せる (YouTube を流している間だけ)
import { test, expect, gotoApp } from './fixtures.js';
import { FAKE_IFRAME_API } from './fake-youtube.js';

const IDS = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'];
const urls = IDS.map((id) => ({ url: `https://www.youtube.com/watch?v=${id}`, study: false }));

async function openWithYouTube(page, opts = {}) {
  await page.setViewportSize({ width: 1470, height: 900 });
  await gotoApp(page, {
    ...opts,
    localStorage: {
      pomodoro_audio_source_settings: JSON.stringify({ workSource: 'youtube', youtubeUrls: urls }),
      ...(opts.localStorage || {}),
    },
  });
  await page.route('**/iframe_api*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_IFRAME_API }));
}

const mainVideoId = (page) => page.evaluate(() => {
  const p = (window.__ytPlayers || []).find((x) => !x.inPip);
  return p ? p.videoId : null;
});

test.describe('動画を大きく見せるレイアウト (#60)', () => {
  test('PC で設定を開いても動画の列は縮まない (引き出しで重ねる)', async ({ page }) => {
    await openWithYouTube(page, { openSettings: false });
    const before = (await page.locator('#youtubeContainer').boundingBox()).width;
    await page.locator('#panel-settings-toggle').click();
    await expect(page.locator('#panel-settings')).toHaveClass(/show/);
    await expect(page.locator('.settings-col')).toBeVisible();
    const after = (await page.locator('#youtubeContainer').boundingBox()).width;
    expect(after).toBe(before);
    expect(after).toBeGreaterThan(900);
    // 引き出しは画面の右端に張り付く
    const col = await page.locator('.settings-col').boundingBox();
    expect(Math.round(col.x + col.width)).toBe(1470);
    // Esc で閉じる
    await page.keyboard.press('Escape');
    await expect(page.locator('#panel-settings')).not.toHaveClass(/show/);
  });

  test('再生リストが動画の下に並び、クリックでその動画へ切り替わる', async ({ page }) => {
    await openWithYouTube(page);
    const items = page.locator('#yt-strip .yt-strip-item[data-video-id]');
    await expect(items).toHaveCount(3);
    await page.click('#start-btn');
    await expect.poll(() => mainVideoId(page)).toBe(IDS[0]);
    await expect(items.nth(0)).toHaveClass(/is-current/);

    await items.nth(2).click();
    await expect.poll(() => mainVideoId(page)).toBe(IDS[2]);
    await expect(items.nth(2)).toHaveClass(/is-current/);
    await expect(items.nth(0)).not.toHaveClass(/is-current/);
    // 一覧の並び (設定) は変わらない
    await expect(page.locator('#youtube-url-list .yt-url-row input[type="url"]').first())
      .toHaveValue(urls[0].url);
  });

  test('一覧に URL を足すとサムネイル列にも増え、＋で設定が開く', async ({ page }) => {
    await openWithYouTube(page);
    await page.locator('#youtube-url-list .yt-url-row input[type="url"]').last()
      .fill('https://www.youtube.com/watch?v=ddddddddddd');
    await expect(page.locator('#yt-strip .yt-strip-item[data-video-id]')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await expect(page.locator('#panel-settings')).not.toHaveClass(/show/);
    await page.locator('#yt-strip .yt-strip-add').click();
    await expect(page.locator('#panel-settings')).toHaveClass(/show/);
  });

  test('シアター表示: タイマーがバーになり動画が全幅になる。保存され、YouTube 以外では効かない', async ({ page }) => {
    await openWithYouTube(page, { openSettings: false });
    const normal = (await page.locator('#youtubeContainer').boundingBox()).width;
    await page.click('#theater-btn');
    await expect(page.locator('#theater-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#theater-btn-label')).toHaveText('通常表示に戻す');
    await expect(page.locator('.timer-ring svg')).toBeHidden();
    await expect(page.locator('#timer')).toBeVisible();
    await expect(page.locator('#start-btn')).toBeVisible();
    const timerBox = await page.locator('.timer-card').boundingBox();
    expect(timerBox.height).toBeLessThan(120);
    const wide = (await page.locator('#youtubeContainer').boundingBox()).width;
    expect(wide).toBeGreaterThan(normal * 1.15);

    // リロードしても保持
    await page.reload();
    await expect(page.locator('#theater-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.timer-ring svg')).toBeHidden();

    // BGM に切り替えるといつものリング表示
    await page.locator('#panel-settings-toggle').click();
    await page.selectOption('#work-source', 'bgm');
    await expect(page.locator('.timer-ring svg')).toBeVisible();
  });

  test('t キーでシアター表示を切り替え、動画が画面の横幅いっぱい・タイマーのバーがその下に出る (#66)', async ({ page }) => {
    await openWithYouTube(page, { openSettings: false });
    await page.keyboard.press('t');
    await expect(page.locator('#theater-btn')).toHaveAttribute('aria-pressed', 'true');
    const video = await page.locator('#youtubeContainer').boundingBox();
    expect(Math.round(video.x)).toBe(0);
    expect(Math.round(video.width)).toBe(1470);
    // 動画はヘッダーのすぐ下、タイマーのバーは動画の下で、スクロールせずに見える
    const header = await page.locator('.app-top').boundingBox();
    const timer = await page.locator('.timer-card').boundingBox();
    expect(video.y).toBeLessThan(header.y + header.height + 20);
    expect(timer.y).toBeGreaterThan(video.y + video.height - 1);
    expect(timer.y + timer.height).toBeLessThanOrEqual(900);
    // 横スクロールは出ない
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1470);

    // 入力欄の中では文字入力を優先して切り替えない
    await page.locator('#panel-settings-toggle').click();
    const input = page.locator('#youtube-url-list .yt-url-row input[type="url"]').last();
    await input.click();
    await page.keyboard.press('t');
    await expect(page.locator('#theater-btn')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await page.locator('body').click({ position: { x: 5, y: 890 } });

    await page.keyboard.press('t');
    await expect(page.locator('#theater-btn')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.timer-ring svg')).toBeVisible();
  });

  test('YouTube を流していないときは t キーで何も変わらない (#66)', async ({ page }) => {
    await page.setViewportSize({ width: 1470, height: 900 });
    await gotoApp(page, { openSettings: false });
    await page.keyboard.press('t');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('pomodoro_theater'))).toBe(null);
    await expect(page.locator('body')).not.toHaveClass(/theater/);
  });

  test('スマホ幅でもシアター表示ボタンと t キーが効き、動画が横幅いっぱいになる (#66)', async ({ page }) => {
    await openWithYouTube(page, { openSettings: false });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('#theater-btn')).toBeVisible();
    await page.keyboard.press('t');
    await expect(page.locator('#theater-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.timer-ring svg')).toBeHidden();
    const video = await page.locator('#youtubeContainer').boundingBox();
    expect(Math.round(video.x)).toBe(0);
    expect(Math.round(video.width)).toBe(390);
    const timer = await page.locator('.timer-card').boundingBox();
    expect(timer.y).toBeGreaterThan(video.y + video.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.click('#theater-btn');
    await expect(page.locator('#theater-btn')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.timer-ring svg')).toBeVisible();
  });
});
