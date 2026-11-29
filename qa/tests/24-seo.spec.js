// SEO の基本対策と計測イベント (#56)
//  - robots.txt / sitemap.xml がルートにある
//  - OGP 画像・canonical・構造化データ (JSON-LD) が正しく書けている
//  - 画面に出している「よくある質問」と FAQPage の構造化データが一致している
//  - GA4 にタイマー開始・ポモドーロ完了のイベントを送る (スキップは数えない)
import { test, expect, gotoApp } from './fixtures.js';

const ORIGIN = 'https://pomodorotimer.manabicodelab.com';

/** 送られた GA4 イベント名の一覧 (gtag は dataLayer に arguments を積む) */
async function gaEvents(page) {
  return page.evaluate(() => (window.dataLayer || [])
    .filter((a) => a && a[0] === 'event')
    .map((a) => ({ name: a[1], params: a[2] || {} })));
}

test('robots.txt に sitemap の場所が書いてある', async ({ request }) => {
  const res = await request.get('/robots.txt');
  expect(res.ok()).toBeTruthy();
  const body = await res.text();
  expect(body).toContain('User-agent: *');
  expect(body).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
});

test('sitemap.xml にトップ・プライバシーポリシー・利用規約が載っている', async ({ request }) => {
  const res = await request.get('/sitemap.xml');
  expect(res.ok()).toBeTruthy();
  const body = await res.text();
  for (const path of ['/', '/privacy.html', '/terms.html']) {
    expect(body).toContain(`<loc>${ORIGIN}${path}</loc>`);
  }
});

test('OGP 画像・Twitter カード・canonical がある', async ({ page, request }) => {
  await gotoApp(page);
  await expect(page).toHaveTitle(/^ポモドーロタイマー/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${ORIGIN}/`);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `${ORIGIN}/img/ogp.png`);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  // 画像そのものも置いてある
  expect((await request.get('/img/ogp.png')).ok()).toBeTruthy();
  expect((await request.get('/img/apple-touch-icon.png')).ok()).toBeTruthy();
});

test('構造化データ: WebApplication と FAQPage があり、FAQ は画面の内容と一致する', async ({ page }) => {
  await gotoApp(page);
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const data = blocks.map((t) => JSON.parse(t)); // 壊れた JSON ならここで落ちる
  const nodes = data.flatMap((d) => d['@graph'] || [d]);
  const app = nodes.find((n) => n['@type'] === 'WebApplication');
  expect(app.url).toBe(`${ORIGIN}/`);
  expect(app.offers.price).toBe('0');
  const faq = nodes.find((n) => n['@type'] === 'FAQPage');
  const questions = faq.mainEntity.map((q) => q.name);
  await expect(page.locator('.faq-item summary')).toHaveText(questions);
  const answers = faq.mainEntity.map((q) => q.acceptedAnswer.text);
  await expect(page.locator('.faq-item p')).toHaveText(answers);
});

test('検索エンジン向けの説明文が h2 付きで画面にある', async ({ page }) => {
  await gotoApp(page);
  await expect(page.locator('h1')).toContainText('ポモドーロタイマー');
  await expect(page.locator('.about h2').first()).toContainText('ポモドーロタイマー');
  await expect(page.locator('.about')).toContainText('ポモドーロ・テクニックとは');
});

test('ワイプ用の中継ページは検索結果に出さない', async ({ request }) => {
  const body = await (await request.get('/pip.html')).text();
  expect(body).toContain('<meta name="robots" content="noindex">');
});

test.describe('GA4 イベント', () => {
  test('スタートで timer_start を送る (音源つき)', async ({ page }) => {
    await gotoApp(page);
    await page.locator('#start-btn').click();
    await expect.poll(async () => (await gaEvents(page)).map((e) => e.name)).toContain('timer_start');
    const ev = (await gaEvents(page)).find((e) => e.name === 'timer_start');
    expect(ev.params.work_source).toBeTruthy();
  });

  test('作業を最後までやると pomodoro_complete、スキップでは送らない', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-06-01T09:00:00.000Z') });
    await gotoApp(page);
    await page.locator('#start-btn').click();
    await expect(page.locator('#status')).toHaveText('作業中');

    // スキップで休憩へ → 数えない
    await page.locator('#skip-btn').click();
    await expect(page.locator('#status')).toHaveText('休憩中');
    expect((await gaEvents(page)).map((e) => e.name)).not.toContain('pomodoro_complete');

    // 休憩をスキップして作業へ戻り、25 分やり切る → 数える
    await page.locator('#skip-btn').click();
    await expect(page.locator('#status')).toHaveText('作業中');
    await page.clock.fastForward('25:00');
    await expect(page.locator('#status')).toHaveText('休憩中');
    const done = (await gaEvents(page)).filter((e) => e.name === 'pomodoro_complete');
    expect(done).toHaveLength(1);
  });
});
