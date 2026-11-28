// YouTube を再生していない間は、動画のワイプを出さない (#42)。
//  - 休憩で BGM に変わる / 一時停止 / リセット のとき、同じ小窓をタイマーだけの表示に切り替える
//    (小窓を新しく開くにはユーザー操作が要るので、閉じずに中身だけ差し替える)
//  - 作業に戻って YouTube の再生が再開したら、小窓を動画のワイプに戻す
//  - 最初からタイマーのワイプとして開いたものは、YouTube に戻っても動画にしない
import { test, expect, gotoApp } from './fixtures.js';
import { FAKE_IFRAME_API, stubDocumentPip } from './fake-youtube.js';

const URL_A = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';

async function startYouTube(page) {
  await page.addInitScript(stubDocumentPip);
  await gotoApp(page, {
    localStorage: {
      pomodoro_audio_source_settings: JSON.stringify({
        workSource: 'youtube',
        breakSource: 'bgm',
        youtubeUrls: [{ url: URL_A, study: false }],
      }),
    },
  });
  await page.route('**/iframe_api*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_IFRAME_API }));
  await page.click('#start-btn');
  await expect.poll(() => page.evaluate(() => {
    const p = (window.__ytPlayers || []).find((x) => !x.inPip);
    return p && p.state;
  })).toBe(1);
}

const pip = (page) => page.frameLocator('#__fake-pip');

async function expectVideoWipe(page) {
  await expect(page.locator('#__fake-pip')).toHaveCount(1);
  await expect(pip(page).locator('iframe')).toHaveCount(1);
  await expect(pip(page).locator('#pt-pip-timer')).toHaveClass(/pt-overlay/);
  await expect(page.locator('#yt-pip-btn')).toHaveText('ワイプを閉じる');
  await expect(page.locator('#timer-pip-btn')).toHaveText('タイマーをワイプで表示');
}

async function expectTimerWipe(page) {
  await expect(page.locator('#__fake-pip')).toHaveCount(1);
  await expect(pip(page).locator('iframe')).toHaveCount(0);
  await expect(pip(page).locator('#pt-pip-timer')).toHaveClass(/pt-full/);
  await expect(page.locator('#yt-pip-btn')).toHaveText('ワイプで表示');
  await expect(page.locator('#timer-pip-btn')).toHaveText('ワイプを閉じる');
}

test.describe('YouTube を再生していない間は動画のワイプを出さない (#42)', () => {
  test('休憩で BGM に変わるとタイマーだけのワイプになり、作業に戻ると動画に戻る', async ({ page }) => {
    await startYouTube(page);
    await page.click('#yt-pip-btn');
    await expectVideoWipe(page);

    await page.click('#skip-btn');
    await expect(page.locator('#status')).toHaveText(/休憩/);
    await expectTimerWipe(page);
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'break');
    // 小窓は開き直していない (ユーザー操作なしでは開けないため、同じ窓を使い回す)
    expect(await page.evaluate(() => window.__pipRequests)).toBe(1);

    await page.click('#skip-btn');
    await expect(page.locator('#status')).toHaveText('作業中');
    await expectVideoWipe(page);
    expect(await page.evaluate(() => window.__pipRequests)).toBe(1);
  });

  test('一時停止中はタイマーだけのワイプ。小窓の「再開」で動画に戻る', async ({ page }) => {
    await startYouTube(page);
    await page.click('#yt-pip-btn');
    await expectVideoWipe(page);

    await page.click('#pause-btn');
    await expectTimerWipe(page);
    await expect(pip(page).locator('.pt-act')).toHaveText('再開');
    await pip(page).locator('.pt-act').click();
    await expect(page.locator('#status')).toHaveText('作業中');
    await expectVideoWipe(page);
  });

  test('リセットするとタイマーだけのワイプになる', async ({ page }) => {
    await startYouTube(page);
    await page.click('#yt-pip-btn');
    await expectVideoWipe(page);
    await page.click('#reset-btn');
    await expectTimerWipe(page);
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'idle');
  });

  test('タイマーのワイプとして開いたものは、YouTube の再生中も動画にしない', async ({ page }) => {
    await startYouTube(page);
    await page.click('#pause-btn');
    await page.click('#timer-pip-btn');
    await expect(pip(page).locator('#pt-pip-timer')).toHaveClass(/pt-full/);
    await page.click('#restart-btn');
    await expect(page.locator('#status')).toHaveText('作業中');
    await page.waitForTimeout(300);
    await expect(pip(page).locator('iframe')).toHaveCount(0);
    await expect(pip(page).locator('#pt-pip-timer')).toHaveClass(/pt-full/);
  });

  test('タイマーだけのワイプを閉じたら、作業に戻っても開き直さない', async ({ page }) => {
    await startYouTube(page);
    await page.click('#yt-pip-btn');
    await page.click('#skip-btn');
    await expectTimerWipe(page);
    await page.click('#timer-pip-btn');
    await expect(page.locator('#__fake-pip')).toHaveCount(0);
    await page.click('#skip-btn');
    await expect(page.locator('#status')).toHaveText('作業中');
    await page.waitForTimeout(300);
    await expect(page.locator('#__fake-pip')).toHaveCount(0);
  });
});
