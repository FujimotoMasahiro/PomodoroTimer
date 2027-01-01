// タイマーのワイプ表示 (Document Picture-in-Picture) の検証。
//  - 対応ブラウザでのみ「ワイプで表示」を出す
//  - 小窓に残り時間・状態を大きく出し、毎秒追従する。状態色も変わる
//  - 小窓の中央のボタン (マウスを乗せたときだけ出る) で一時停止 / 再開できる (メインのボタンと同じ動き)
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

  test('ボタンで開くと残り時間だけを大きく出し、色で状態を示して追従する', async ({ page }) => {
    await page.addInitScript(stubDocumentPip);
    await gotoApp(page);
    const btn = page.locator('#timer-pip-btn');
    await expect(btn).toBeVisible();
    await btn.click();
    await expect(page.locator('#__fake-pip')).toHaveCount(1);
    await expect(btn).toHaveText('ワイプを閉じる');

    await expect(pip(page).locator('.pt-tm')).toHaveText('25:00');
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'idle');
    // 状態の文字・プログレスバーは出さない (状態は色でわかる、#56)
    await expect(pip(page).locator('#pt-pip-timer')).toHaveText('25:00');
    // 残り時間の文字は小窓の高さの半分以上 (300x170 の小窓で 85px 以上)
    const fontPx = await pip(page).locator('.pt-tm').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(fontPx).toBeGreaterThanOrEqual(85);

    // スタート → 作業中の色になり、残り時間が進む
    await page.click('#start-btn');
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'work');
    await expect(pip(page).locator('.pt-tm')).toHaveText(/^24:5\d$/, { timeout: 5000 });
    await expect(pip(page).locator('.pt-tm')).toHaveText(await page.locator('#timer').textContent());

    // 一時停止 → 一時停止の色
    await page.click('#pause-btn');
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'pause');
    const bg = () => pip(page).locator('#pt-pip-timer').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await bg()).toBe('rgb(154, 101, 18)');
    await page.click('#restart-btn');
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'work');
    expect(await bg()).toBe('rgb(200, 64, 31)');

    // 閉じる
    await btn.click();
    await expect(page.locator('#__fake-pip')).toHaveCount(0);
    await expect(btn).toHaveText('ワイプで表示');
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
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'work');
    await setVisibility(page, 'visible');
    await expect(page.locator('#__fake-pip')).toHaveCount(0);

    // 一時停止中は開かない
    await page.click('#pause-btn');
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    expect(await page.evaluate(() => window.__pipRequests)).toBe(1);

    // スイッチをオフにすると開かない (設定は保存される)
    await page.click('#restart-btn');
    await page.uncheck('#wipe-auto');
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    expect(await page.evaluate(() => window.__pipRequests)).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem('pomodoro_wipe_auto'))).toBe('0');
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

  test('既定は「画面を離れたら自動で出す」。ウィンドウが非アクティブになったときも開き、戻ると閉じる', async ({ page }) => {
    await page.addInitScript(stubDocumentPip);
    await gotoApp(page);
    await expect(page.locator('#wipe-auto')).toBeChecked();
    // 普段は説明文を出さない
    await expect(page.locator('#wipe-note')).toBeHidden();
    await page.click('#start-btn');
    // 別アプリへ切り替え (タブは見えたまま、ページからフォーカスが外れる)
    await page.evaluate(() => {
      document.hasFocus = () => false;
      window.dispatchEvent(new Event('blur'));
    });
    await expect(page.locator('#__fake-pip')).toHaveCount(1);
    await expect(page.locator('#timer-pip-btn')).toHaveText('ワイプを閉じる');
    // blur の直後にタブ切替も来ても 2 つ目は開かない
    await setVisibility(page, 'hidden');
    expect(await page.evaluate(() => window.__pipRequests)).toBe(1);
    await setVisibility(page, 'visible');
    await expect(page.locator('#__fake-pip')).toHaveCount(0);

    // ページ内の iframe をクリックしただけ (フォーカスはページの中) では開かない
    await page.evaluate(() => {
      document.hasFocus = () => true;
      window.dispatchEvent(new Event('blur'));
    });
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.__pipRequests)).toBe(1);

    // ページに戻ったら (focus) 自動で開いたワイプは閉じる
    await page.evaluate(() => {
      document.hasFocus = () => false;
      window.dispatchEvent(new Event('blur'));
    });
    await expect(page.locator('#__fake-pip')).toHaveCount(1);
    await page.evaluate(() => { document.hasFocus = () => true; window.dispatchEvent(new Event('focus')); });
    await expect(page.locator('#__fake-pip')).toHaveCount(0);
  });

  test('自動で開けなかったときは、戻ってきたときに案内を出す', async ({ page }) => {
    await page.addInitScript(stubDocumentPip);
    await gotoApp(page);
    await page.click('#start-btn');
    await page.evaluate(() => {
      window.documentPictureInPicture.requestWindow = async () => { window.__pipRequests++; throw new DOMException('no user activation', 'NotAllowedError'); };
    });
    await setVisibility(page, 'hidden');
    await expect.poll(() => page.evaluate(() => window.__pipRequests)).toBe(1);
    await setVisibility(page, 'visible');
    await expect(page.locator('#wipe-note')).toContainText('ブラウザの制限で自動では出せませんでした');
    // スイッチを切り替えると案内は消える
    await page.uncheck('#wipe-auto');
    await expect(page.locator('#wipe-note')).toBeHidden();
  });

  test('旧設定 (自動表示オフ / ボタンで出すときだけ) はスイッチのオフに引き継ぐ', async ({ page }) => {
    await page.addInitScript(stubDocumentPip);
    await gotoApp(page, { localStorage: { pomodoro_timer_pip_auto: '0' } });
    await expect(page.locator('#wipe-auto')).not.toBeChecked();
    expect(await page.evaluate(() => localStorage.getItem('pomodoro_timer_pip_auto'))).toBeNull();
  });

  test('旧設定「ボタンで出すときだけ」はオフに引き継ぐ', async ({ page }) => {
    await page.addInitScript(stubDocumentPip);
    await gotoApp(page, { localStorage: { pomodoro_wipe_mode: 'manual' } });
    await expect(page.locator('#wipe-auto')).not.toBeChecked();
    expect(await page.evaluate(() => localStorage.getItem('pomodoro_wipe_mode'))).toBeNull();
  });

  test('旧設定「スタートしたら出しておく」はオンに引き継ぐ', async ({ page }) => {
    await page.addInitScript(stubDocumentPip);
    await gotoApp(page, { localStorage: { pomodoro_wipe_mode: 'start' } });
    await expect(page.locator('#wipe-auto')).toBeChecked();
  });

  test('中央のボタンはマウスを乗せたときだけ出て、スタート → 一時停止 → 再開 できる', async ({ page }) => {
    await page.addInitScript(stubDocumentPip);
    await gotoApp(page);
    await page.click('#timer-pip-btn');
    const toggle = pip(page).locator('.pt-toggle');
    await page.mouse.move(5, 5); // ワイプの外では見えない
    await expect.poll(() => toggle.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
    await page.locator('#__fake-pip').hover({ position: { x: 10, y: 10 } });
    await expect.poll(() => toggle.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    // 小窓 (300x170) の中央に大きく出る
    const r = await toggle.evaluate((el) => { const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width }; });
    expect(Math.abs(r.x - 150)).toBeLessThan(3);
    expect(Math.abs(r.y - 85)).toBeLessThan(3);
    expect(r.w).toBeGreaterThan(70);
    await expect(toggle).toHaveAttribute('aria-label', 'スタート');
    await toggle.click();
    await expect(page.locator('#status')).toHaveText('作業中');
    await expect(toggle).toHaveAttribute('aria-label', '一時停止');

    await toggle.click();
    await expect(pip(page).locator('#pt-pip-timer')).toHaveAttribute('data-phase', 'pause');
    await expect(toggle).toHaveAttribute('aria-label', '再開');
    await expect(page.locator('#restart-btn')).toBeVisible();
    const stopped = await page.locator('#timer').textContent();
    await page.waitForTimeout(1300);
    await expect(page.locator('#timer')).toHaveText(stopped);

    await toggle.click();
    await expect(page.locator('#status')).toHaveText('作業中');
    await expect(page.locator('#timer')).not.toHaveText(stopped, { timeout: 3000 });
    await expect(page.locator('#__fake-pip')).toHaveCount(1);
  });

  test('ワイプにマウスを乗せたときだけ「非表示」ボタンが出て、押すとワイプを閉じる', async ({ page }) => {
    await page.addInitScript(stubDocumentPip);
    await gotoApp(page);
    await page.click('#start-btn');
    await page.click('#timer-pip-btn');
    const close = pip(page).locator('.pt-close');
    await page.mouse.move(5, 5); // ワイプの外
    await expect.poll(() => close.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
    await page.locator('#__fake-pip').hover();
    await expect.poll(() => close.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await expect(close).toHaveAttribute('aria-label', 'ワイプを非表示にする');
    await close.click();
    await expect(page.locator('#__fake-pip')).toHaveCount(0);
    await expect(page.locator('#timer-pip-btn')).toHaveText('ワイプで表示');
    // タイマーはそのまま動いている
    await expect(page.locator('#status')).toHaveText('作業中');
  });
});
