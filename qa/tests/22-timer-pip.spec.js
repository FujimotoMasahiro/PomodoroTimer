// タイマーのワイプ表示 (Document Picture-in-Picture) の検証。
//  - 対応ブラウザでのみ「タイマーをワイプで表示」を出す
//  - 小窓に残り時間・状態を大きく出し、毎秒追従する。状態色も変わる
//  - 小窓のボタンで一時停止 / 再開できる (メインのボタンと同じ動き)
//  - タイマーが動いている間にタブを離れると自動で開き、戻ると閉じる (設定で無効化可)
//  - 待機中・一時停止中は自動で開かない
// 実 PiP は使えないため、requestWindow は「ページ内の about:blank iframe の window を返す」スタブにする。
import { test, expect, gotoApp } from './fixtures.js';

function stubDocumentPip() {
  window.__pipRequests = 0;
  const stub = {
    window: null,
    async requestWindow() {
      window.__pipRequests++;
      const f = document.createElement('iframe');
      f.id = '__fake-pip';
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:300px;height:170px;z-index:99999';
      document.body.appendChild(f);
      const w = f.contentWindow;
      w.close = () => { try { w.dispatchEvent(new Event('pagehide')); } catch (_) {} f.remove(); };
      this.window = w;
      return w;
    },
  };
  Object.defineProperty(window, 'documentPictureInPicture', { configurable: true, value: stub });
}

const pip = (page) => page.frameLocator('#__fake-pip');
const setVisibility = (page, state) => page.evaluate((s) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
  document.dispatchEvent(new Event('visibilitychange'));
}, state);

test.describe('タイマーのワイプ表示 (Document PiP)', () => {
  test('非対応ブラウザではボタンを出さない', async ({ page }) => {
    await page.addInitScript(() => { delete window.documentPictureInPicture; });
    await gotoApp(page);
    await expect(page.locator('#timer-pip-btn')).toBeHidden();
  });

  test('ボタンで開くと残り時間・状態を大きく出し、追従する', async ({ page }) => {
    await page.addInitScript(stubDocumentPip);
    await gotoApp(page);
    const btn = page.locator('#timer-pip-btn');
    await expect(btn).toBeVisible();
    await btn.click();
    await expect(page.locator('#__fake-pip')).toHaveCount(1);
    await expect(btn).toHaveText('ワイプを閉じる');

    await expect(pip(page).locator('.pt-tm')).toHaveText('25:00');
    await expect(pip(page).locator('.pt-st')).toHaveText('待機中');
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'idle');
    // 残り時間の文字は小窓の高さの 4 割以上 (拡張アイコンより十分大きい)
    const fontPx = await pip(page).locator('.pt-tm').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(fontPx).toBeGreaterThanOrEqual(60);

    // 小窓のボタンでスタート → 作業中になり、残り時間が進む
    await expect(pip(page).locator('.pt-act')).toHaveText('スタート');
    await pip(page).locator('.pt-act').click();
    await expect(page.locator('#status')).toHaveText('作業中');
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'work');
    await expect(pip(page).locator('.pt-st')).toHaveText('作業中');
    await expect(pip(page).locator('.pt-tm')).toHaveText(/^24:5\d$/, { timeout: 5000 });
    await expect(pip(page).locator('.pt-tm')).toHaveText(await page.locator('#timer').textContent());

    // 小窓のボタンで一時停止 → 再開
    await expect(pip(page).locator('.pt-act')).toHaveText('一時停止');
    await pip(page).locator('.pt-act').click();
    await expect(page.locator('#status')).toHaveText('一時停止中');
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'pause');
    await expect(pip(page).locator('.pt-act')).toHaveText('再開');
    await pip(page).locator('.pt-act').click();
    await expect(page.locator('#status')).toHaveText('作業中');

    // 閉じる
    await btn.click();
    await expect(page.locator('#__fake-pip')).toHaveCount(0);
    await expect(btn).toHaveText('タイマーをワイプで表示');
  });

  test('タイマー動作中にタブを離れると自動で開き、戻ると閉じる', async ({ page }) => {
    await page.addInitScript(stubDocumentPip);
    await gotoApp(page);

    // 待機中は開かない
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    expect(await page.evaluate(() => window.__pipRequests)).toBe(0);

    await page.click('#start-btn');
    await setVisibility(page, 'hidden');
    await expect(page.locator('#__fake-pip')).toHaveCount(1);
    await expect(pip(page).locator('.pt-st')).toHaveText('作業中');
    await setVisibility(page, 'visible');
    await expect(page.locator('#__fake-pip')).toHaveCount(0);

    // 一時停止中は開かない
    await page.click('#pause-btn');
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    expect(await page.evaluate(() => window.__pipRequests)).toBe(1);

    // 自動表示をオフにすると開かない (設定は保存される)
    await page.click('#restart-btn');
    await page.uncheck('#timer-pip-auto');
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    expect(await page.evaluate(() => window.__pipRequests)).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem('pomodoro_timer_pip_auto'))).toBe('0');
  });

  test('ボタンで開いた小窓はタブに戻っても閉じない', async ({ page }) => {
    await page.addInitScript(stubDocumentPip);
    await gotoApp(page);
    await page.click('#start-btn');
    await page.click('#timer-pip-btn');
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    await expect(page.locator('#__fake-pip')).toHaveCount(1);
    expect(await page.evaluate(() => window.__pipRequests)).toBe(1);
  });
});
