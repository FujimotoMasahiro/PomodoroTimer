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
  // ボタンは 2 か所とも同じワイプを指す (#44)
  await expect(page.locator('#yt-pip-btn')).toHaveText('ワイプを閉じる');
  await expect(page.locator('#timer-pip-btn')).toHaveText('ワイプを閉じる');
}

async function expectTimerWipe(page) {
  await expect(page.locator('#__fake-pip')).toHaveCount(1);
  await expect(pip(page).locator('iframe')).toHaveCount(0);
  await expect(pip(page).locator('#pt-pip-timer')).toHaveClass(/pt-full/);
  await expect(page.locator('#yt-pip-btn')).toHaveText('ワイプを閉じる');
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

  test('一時停止中はタイマーだけのワイプ。再開で動画に戻る', async ({ page }) => {
    await startYouTube(page);
    await page.click('#yt-pip-btn');
    await expectVideoWipe(page);

    await page.click('#pause-btn');
    await expectTimerWipe(page);
    await page.click('#restart-btn');
    await expect(page.locator('#status')).toHaveText('作業中');
    await expectVideoWipe(page);
  });

  test('動画のワイプのボタンで一時停止 / 再開できる。続けて押しても動画に戻れる', async ({ page }) => {
    await startYouTube(page);
    await page.click('#yt-pip-btn');
    await expectVideoWipe(page);
    const toggle = pip(page).locator('.pt-toggle');
    await page.locator('#__fake-pip').hover(); // ボタンはマウスを乗せている間だけ押せる
    await toggle.click();
    await expectTimerWipe(page);
    await expect(toggle).toHaveAttribute('aria-label', '再開');
    await toggle.click();
    await expectVideoWipe(page);
    await expect(toggle).toHaveAttribute('aria-label', '一時停止');

    // 小窓の動画を読み込んでいる途中で 一時停止 → 再開 しても、ワイプが固まらない
    let hold = true;
    const held = [];
    await page.route('**/pip.html', (route) => { if (hold) held.push(route); else route.continue(); });
    await toggle.click();
    await expectTimerWipe(page);
    await toggle.click(); // 読み込みが終わらない動画のワイプ
    await expect(pip(page).locator('#pt-pip-timer')).toHaveClass(/pt-overlay/);
    await expect.poll(() => held.length).toBe(1);
    await toggle.click();
    await expectTimerWipe(page);
    hold = false;
    await toggle.click();
    await expectVideoWipe(page);
    await expect.poll(() => page.evaluate(() => {
      const p = (window.__ytPlayers || []).filter((x) => x.inPip).pop();
      return p && p.state;
    })).toBe(1);
    expect(await page.evaluate(() => window.__pipRequests)).toBe(1);
  });

  test('リセットするとタイマーだけのワイプになる', async ({ page }) => {
    await startYouTube(page);
    await page.click('#yt-pip-btn');
    await expectVideoWipe(page);
    await page.click('#reset-btn');
    await expectTimerWipe(page);
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'idle');
  });

  test('ワイプは 1 つ: 一時停止中にボタンで開いたタイマーのワイプも、再開して YouTube が鳴ると動画になる (#44)', async ({ page }) => {
    await startYouTube(page);
    await page.click('#pause-btn');
    await page.click('#timer-pip-btn');
    await expect(pip(page).locator('#pt-pip-timer')).toHaveClass(/pt-full/);
    await page.click('#restart-btn');
    await expect(page.locator('#status')).toHaveText('作業中');
    await expectVideoWipe(page);
    expect(await page.evaluate(() => window.__pipRequests)).toBe(1);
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
