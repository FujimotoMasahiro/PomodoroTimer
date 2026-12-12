// 動画の下のサムネイル列をドラッグ＆ドロップで並べ替える (#62)。
//  - マウスはそのままドラッグ、タッチは長押ししてからドラッグ (素のスワイプは横スクロール)
//  - 並べ替えは設定の YouTube 一覧にも反映して保存する (リロード後も保持)
//  - 再生中に先頭を入れ替えたら新しい先頭から流す
//  - ドラッグの後にクリック扱いで動画が切り替わらない
//  - 勉強 / 作業モードで絞り込み中は、もう一方のモードの動画の位置を動かさない
import { test, expect, gotoApp } from './fixtures.js';
import { FAKE_IFRAME_API } from './fake-youtube.js';

const IDS = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'];
const url = (id) => `https://www.youtube.com/watch?v=${id}`;

async function open(page, entries, opts = {}) {
  await page.setViewportSize({ width: 1470, height: 900 });
  await gotoApp(page, {
    openSettings: false,
    localStorage: {
      pomodoro_audio_source_settings: JSON.stringify({ workSource: 'youtube', youtubeUrls: entries, ...(opts.extra || {}) }),
    },
  });
  await page.route('**/iframe_api*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_IFRAME_API }));
}

const stripIds = (page) => page.locator('#yt-strip .yt-strip-item[data-video-id]')
  .evaluateAll((els) => els.map((e) => e.dataset.videoId));
const savedIds = (page) => page.evaluate(() =>
  JSON.parse(localStorage.getItem('pomodoro_audio_source_settings')).youtubeUrls.map((e) => e.url.slice(-11)));
const mainVideoId = (page) => page.evaluate(() => {
  const p = (window.__ytPlayers || []).find((x) => !x.inPip);
  return p ? p.videoId : null;
});

async function mouseDrag(page, fromIdx, toIdx) {
  const items = page.locator('#yt-strip .yt-strip-item[data-video-id]');
  const a = await items.nth(fromIdx).boundingBox();
  const b = await items.nth(toIdx).boundingBox();
  const y = a.y + a.height / 2;
  // 右へ動かすときは相手の右寄り、左へは左寄りに落とす
  const tx = toIdx > fromIdx ? b.x + b.width * 0.8 : b.x + b.width * 0.2;
  await page.mouse.move(a.x + a.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(tx, y, { steps: 12 });
  await page.mouse.up();
}

test.describe('サムネイル列のドラッグ並べ替え (#62)', () => {
  // (リロード後の復元は既存の一覧の保存・復元処理そのもの。gotoApp が読み込みのたびに
  //  localStorage を seed し直すため、ここでは保存された値までを確かめる)
  test('マウスで並べ替えると一覧と保存に反映される', async ({ page }) => {
    await open(page, IDS.map((id) => ({ url: url(id), study: false })));
    await expect.poll(() => stripIds(page)).toEqual(IDS);

    await mouseDrag(page, 0, 2);
    await expect.poll(() => stripIds(page)).toEqual([IDS[1], IDS[2], IDS[0]]);
    expect(await savedIds(page)).toEqual([IDS[1], IDS[2], IDS[0]]);
    await expect(page.locator('#youtube-url-list .yt-url-row input[type="url"]').first())
      .toHaveValue(url(IDS[1]));
    // ドラッグ後にクリック扱いで再生が始まらない
    expect(await mainVideoId(page)).toBeNull();
  });

  test('再生中に先頭を入れ替えると新しい先頭から流れる', async ({ page }) => {
    await open(page, IDS.map((id) => ({ url: url(id), study: false })));
    await page.click('#start-btn');
    await expect.poll(() => mainVideoId(page)).toBe(IDS[0]);
    await mouseDrag(page, 2, 0);
    await expect.poll(() => stripIds(page)).toEqual([IDS[2], IDS[0], IDS[1]]);
    await expect.poll(() => mainVideoId(page)).toBe(IDS[2]);
    await expect(page.locator('#yt-strip .yt-strip-item[data-video-id]').first()).toHaveClass(/is-current/);
  });

  test('ドラッグせずにクリックしたときは今まで通りその動画へ切り替わる', async ({ page }) => {
    await open(page, IDS.map((id) => ({ url: url(id), study: false })));
    await page.click('#start-btn');
    await expect.poll(() => mainVideoId(page)).toBe(IDS[0]);
    await page.locator('#yt-strip .yt-strip-item[data-video-id]').nth(1).click();
    await expect.poll(() => mainVideoId(page)).toBe(IDS[1]);
    await expect.poll(() => stripIds(page)).toEqual(IDS);
  });

  test('タッチは長押しでつかんで並べ替えられる (素早いスワイプでは並びは変わらない)', async ({ page }) => {
    await open(page, IDS.map((id) => ({ url: url(id), study: false })));
    const client = await page.context().newCDPSession(page);
    const items = page.locator('#yt-strip .yt-strip-item[data-video-id]');
    const a = await items.nth(0).boundingBox();
    const b = await items.nth(1).boundingBox();
    const y = a.y + a.height / 2;
    const touch = (type, x) => client.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
    const swipe = async (hold) => {
      await touch('touchStart', a.x + a.width / 2);
      await page.waitForTimeout(hold);
      for (let i = 1; i <= 10; i++) await touch('touchMove', a.x + a.width / 2 + ((b.x + b.width * 0.8) - (a.x + a.width / 2)) * i / 10);
      await touch('touchEnd');
    };
    // 長押しなし → 並びはそのまま
    await swipe(0);
    await page.waitForTimeout(100);
    await expect.poll(() => stripIds(page)).toEqual(IDS);
    // 長押しあり → 並べ替わる
    await swipe(600);
    await expect.poll(() => stripIds(page)).toEqual([IDS[1], IDS[0], IDS[2]]);
    expect(await savedIds(page)).toEqual([IDS[1], IDS[0], IDS[2]]);
  });

  test('Alt + 矢印キーで 1 つずつ動かせる', async ({ page }) => {
    await open(page, IDS.map((id) => ({ url: url(id), study: false })));
    await page.locator('#yt-strip .yt-strip-item[data-video-id]').nth(0).focus();
    await page.keyboard.press('Alt+ArrowRight');
    await expect.poll(() => stripIds(page)).toEqual([IDS[1], IDS[0], IDS[2]]);
    await expect(page.locator('#yt-strip .yt-strip-item[data-video-id]').nth(1)).toBeFocused();
    expect(await savedIds(page)).toEqual([IDS[1], IDS[0], IDS[2]]);
  });

  test('モードで絞り込み中は、もう一方のモードの動画の位置を変えない', async ({ page }) => {
    // 一覧: a(作業) S(勉強) b(作業) c(作業)。作業モードで a を末尾へ動かすと、
    // 作業用の枠 (1,3,4 番目) の中だけで並べ替わり、勉強用の S は 2 番目のまま。
    const S = 'sssssssssss';
    await open(page, [
      { url: url(IDS[0]), study: false },
      { url: url(S), study: true },
      { url: url(IDS[1]), study: false },
      { url: url(IDS[2]), study: false },
    ]);
    await expect.poll(() => stripIds(page)).toEqual(IDS);
    await mouseDrag(page, 0, 2);
    await expect.poll(() => stripIds(page)).toEqual([IDS[1], IDS[2], IDS[0]]);
    expect(await savedIds(page)).toEqual([IDS[1], S, IDS[2], IDS[0]]);
  });
});

// サムネイル右上の ✕ で削除する (#64)
test.describe('サムネイルの ✕ で削除 (#64)', () => {
  test('✕ はマウスを乗せたときだけ出て、角に中心が来る。押すと一覧・保存から消え、再生は始まらない', async ({ page }) => {
    await open(page, IDS.map((id) => ({ url: url(id), study: false })));
    const items = page.locator('#yt-strip .yt-strip-item[data-video-id]');
    const del = items.nth(1).locator('.yt-strip-del');
    await expect(del).toHaveCSS('opacity', '0');
    await items.nth(1).hover();
    await expect(del).toHaveCSS('opacity', '1');
    const ib = await items.nth(1).boundingBox();
    const db = await del.boundingBox();
    expect(Math.abs(db.x + db.width / 2 - (ib.x + ib.width))).toBeLessThanOrEqual(2);
    expect(Math.abs(db.y + db.height / 2 - ib.y)).toBeLessThanOrEqual(2);

    await del.click();
    await expect.poll(() => stripIds(page)).toEqual([IDS[0], IDS[2]]);
    expect(await savedIds(page)).toEqual([IDS[0], IDS[2]]);
    expect(await mainVideoId(page)).toBeNull();
  });

  test('✕ からはドラッグが始まらない', async ({ page }) => {
    await open(page, IDS.map((id) => ({ url: url(id), study: false })));
    const items = page.locator('#yt-strip .yt-strip-item[data-video-id]');
    await items.nth(0).hover();
    const db = await items.nth(0).locator('.yt-strip-del').boundingBox();
    const b2 = await items.nth(2).boundingBox();
    await page.mouse.move(db.x + db.width / 2, db.y + db.height / 2);
    await page.mouse.down();
    await page.mouse.move(b2.x + b2.width * 0.8, b2.y + b2.height / 2, { steps: 10 });
    await page.mouse.up();
    await expect.poll(() => stripIds(page)).toEqual(IDS);
  });

  test('再生中の動画を消すと次の動画へ進む', async ({ page }) => {
    await open(page, IDS.map((id) => ({ url: url(id), study: false })));
    await page.click('#start-btn');
    await expect.poll(() => mainVideoId(page)).toBe(IDS[0]);
    const first = page.locator('#yt-strip .yt-strip-item[data-video-id]').first();
    await first.hover();
    await first.locator('.yt-strip-del').click();
    await expect.poll(() => stripIds(page)).toEqual([IDS[1], IDS[2]]);
    await expect.poll(() => mainVideoId(page)).toBe(IDS[1]);
  });

  test('Delete キーでも消せる。勉強用の動画は残る', async ({ page }) => {
    const S = 'sssssssssss';
    await open(page, [
      { url: url(IDS[0]), study: false },
      { url: url(S), study: true },
      { url: url(IDS[1]), study: false },
    ]);
    await page.locator('#yt-strip .yt-strip-item[data-video-id]').nth(1).focus();
    await page.keyboard.press('Delete');
    await expect.poll(() => stripIds(page)).toEqual([IDS[0]]);
    expect(await savedIds(page)).toEqual([IDS[0], S]);
  });
});
