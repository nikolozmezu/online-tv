import { test, expect } from '@playwright/test';
import { channels } from '../src/channels.js';
import { clock } from '../src/time.js';

test.skip(process.env.TV_LIVE !== '1', 'External playback checks are opt-in.');
test.setTimeout(110000);

async function ready(page, label, wantReplay) {
  const mode = page.locator('#screen');
  await expect(mode).toHaveAttribute('data-mode', /^(frame|watching)$/, { timeout: 24000 });
  const embedded = (await mode.getAttribute('data-mode')) === 'frame';
  const surface = embedded ? page.frameLocator('#picture iframe') : page;
  if (embedded) {
    const frame = page.locator('#picture iframe');
    await expect(frame).toHaveAttribute('src', /^https:\/\/tv\.mar\.tv\/\d+$/);
    await expect(surface.getByText(/შეიძინე პაკეტი|buy a package/i)).toHaveCount(0);
    if (wantReplay) {
      // MarTV's time picker and programmes are in its own cross-origin page.
      const row = surface.locator('.EpgStrip .Programme.Past').first();
      await expect(row).toBeVisible({ timeout: 17000 });
      await pressInside(page, row);
      await expect.poll(() => surface.locator('video').first().evaluate(v =>
        v.duration > 500 && v.readyState >= 2 && !v.paused), { timeout: 22000 }).toBe(true);
      const before = await surface.locator('video').first().evaluate(v => v.currentTime);
      await page.locator('#archive-done').click();
      await expect(page.locator('#archive-head')).toBeHidden();
      await expect.poll(() => surface.locator('video').first().evaluate(v => v.currentTime),
        { timeout: 7500 }).toBeGreaterThan(before + 0.4);
    }
  }
  const video = surface.locator('video').last();
  await expect.poll(async () => video.evaluate(v => v.readyState >= 2 && v.videoWidth > 0 && !v.paused),
    { timeout: 20000, intervals: [400, 800, 1200] }).toBe(true);
  const start = await video.evaluate(v => v.currentTime);
  await expect.poll(async () => video.evaluate(v => v.currentTime), { timeout: 10000 }).toBeGreaterThan(start + 0.8);
  const result = await video.evaluate(v => ({
    width: v.videoWidth, height: v.videoHeight, audioDecoded: (v.webkitAudioDecodedByteCount || 0) > 0,
  }));
  console.log(label, embedded ? 'MarTV' : 'HLS', wantReplay ? 'archive' : 'live', result);
  return { embedded, video };
}

async function pressInside(page, button) {
  // Playwright's locator.click uses unscaled child coordinates for a
  // transformed cross-origin frame. Send a real pointer to the displayed point.
  const frame = await page.locator('#picture iframe').boundingBox();
  const [x, y] = await button.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return [(rect.x + rect.width/2) / innerWidth, (rect.y + rect.height/2) / innerHeight];
  });
  await page.mouse.click(frame.x + frame.width * x, frame.y + frame.height * y);
}

for (const ch of channels) {
  test('live and replay · ' + ch.id, async ({ page }) => {
    await page.goto('./');
    await page.locator('.slot.now').waitFor();
    await page.locator('#sound').click();
    await page.locator('#ch-' + ch.id).click();
    const live = await ready(page, ch.id, false);
    expect(live.embedded).toBe(!ch.stream);
    const past = page.locator('.slot.past');
    const timestamp = Number(await past.getAttribute('data-start'));
    const name = await past.locator('strong').textContent();
    await past.click();
    if (!ch.archive) {
      const head = page.locator('#archive-selection');
      await expect(head).toContainText(name);
      await expect(head).toContainText(clock(timestamp));
    }
    const { embedded } = await ready(page, ch.id, true);
    expect(embedded).toBe(!ch.archive);
    if (!embedded) {
      await expect(page.locator('#title')).toHaveText(name, { timeout: 10000 });
      await expect(page.locator('#live-label')).toHaveText('ეთერში დაბრუნება');
    }
    if (ch.id === 'imedi' || ch.id === 'gds') {
      await page.locator('#full-guide').click();
      await page.getByRole('button', { name: 'გუშინ', exact: true }).click();
      const yesterday = page.locator('.row.past').nth(3);
      const title = await yesterday.locator('strong').textContent();
      await yesterday.click();
      if (embedded) {
        await expect(page.locator('#archive-selection')).toContainText(title);
        const frame = page.frameLocator('#picture iframe');
        const previousDay = frame.getByRole('button', { name: 'Older day' }).first();
        await pressInside(page, previousDay);
        await expect(frame.getByRole('button', { name: 'Newer day' }).first()).toBeEnabled();
      }
      const result = await ready(page, ch.id + ' yesterday', true);
      if (!result.embedded) await expect(page.locator('#title')).toHaveText(title, { timeout: 10000 });
    }
  });
}

test('direct stream can pause, rewind, seek forward and recover live', async ({ page }) => {
  await page.goto('./');
  await page.locator('#sound').click();
  await page.locator('#play').click();
  const { embedded, video } = await ready(page, 'imedi', false);
  expect(embedded).toBe(false);
  await page.keyboard.press('Space');
  await expect(video).toHaveJSProperty('paused', true);
  const t = await video.evaluate(v => v.currentTime);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => video.evaluate(v => v.currentTime)).toBeLessThan(t - 10);
  await expect.poll(async () => video.evaluate(v => v.readyState), { timeout: 14000 }).toBeGreaterThan(1);
  const before = await video.evaluate(v => v.currentTime);
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => video.evaluate(v => v.currentTime)).toBeGreaterThan(before + 10);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#live')).toHaveClass(/replay/);
  await page.locator('#live').click();
  await ready(page, 'imedi', false);
  await expect(page.locator('#live-label')).toHaveText('პირდაპირი', { timeout: 8000 });
});

test('from the start screen the first rewind uses the broadcast timeline', async ({ page }) => {
  await page.goto('./');
  await page.locator('#sound').click();
  await page.locator('#back').click();
  const { embedded } = await ready(page, 'imedi initial rewind', true);
  expect(embedded).toBe(false);
  await expect(page.locator('#live-label')).toHaveText('ეთერში დაბრუნება');
  await expect(page.locator('#playing-time')).toHaveText(/−00:(0[8-9]|1\d|2\d)/);
});

test('live or paused video stays clear until the viewer moves the TV pointer', async ({ page }) => {
  await page.goto('./');
  await page.locator('#sound').click();
  await page.locator('#play').click();
  const { video } = await ready(page, 'imedi controls', false);
  for (const full of [false, true]) {
    if (full) await page.keyboard.press('f');
    for (const paused of [false, true]) {
      if (await video.evaluate(v => v.paused) !== paused) await page.keyboard.press('Space');
      await page.mouse.move(700, 310);
      await expect(video).toHaveJSProperty('paused', paused);
      await expect(page.locator('#transport')).toHaveCSS('opacity', '1');
      await expect(page.locator('#transport')).toHaveCSS('opacity', '0', { timeout: 5500 });
      await expect(page.locator('.screen-bottom')).toHaveCSS('opacity', '0');
      await expect(page.locator('.shade')).toHaveCSS('opacity', '0');
      await page.mouse.move(703, 313);
      await expect(page.locator('#transport')).toHaveCSS('opacity', '1', { timeout: 1000 });
      await expect(page.locator('.screen-bottom')).toHaveCSS('opacity', '1');
      await expect(video).toHaveJSProperty('paused', paused);
    }
  }
  // With the remote parked, OK may be delivered as a mouse click.
  // Revealing buttons must not accidentally resume a paused broadcast.
  await expect(page.locator('#transport')).toHaveCSS('opacity', '0', { timeout: 5500 });
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator('#transport')).toHaveCSS('opacity', '1', { timeout: 1000 });
  await expect(video).toHaveJSProperty('paused', true);
});

test('the timeline remains visible for the whole drag and fades after release', async ({ page }) => {
  await page.goto('./');
  await page.locator('#sound').click();
  await page.locator('#play').click();
  await ready(page, 'imedi timeline', false);
  const slider = page.locator('#seek');
  const rect = await slider.boundingBox();
  const y = rect.y + rect.height / 2;
  await page.mouse.move(rect.x + rect.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 4, y, { steps: 4 });
  await expect(page.locator('#position')).toBeVisible();
  await page.waitForTimeout(3500);
  await expect(page.locator('.screen-bottom')).toHaveCSS('opacity', '1');
  await page.mouse.up();
  await expect(page.locator('#position')).toBeHidden();
  await expect(page.locator('.screen-bottom')).toHaveCSS('opacity', '0', { timeout: 5500 });
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.screen-bottom')).toHaveCSS('opacity', '1', { timeout: 1000 });
});

test('MarTV fades on a parked TV pointer and keeps the same stream in both views', async ({ page }) => {
  await page.goto('./');
  await page.locator('#ch-gds').click();
  const { video } = await ready(page, 'GDS controls', false);
  const viewport = page.locator('#picture iframe');
  const screen = page.locator('#screen');
  const frame = page.frameLocator('#picture iframe');
  const controls = frame.locator('.PlayerHintBadge').first();
  const visible = () => controls.evaluate(button => {
    for (let el = button; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (Number(style.opacity) === 0 || style.visibility === 'hidden' || style.display === 'none') return false;
    }
    return true;
  });
  for (const full of [false, true]) {
    if (full) await page.locator('#frame-size').click();
    const box = await screen.boundingBox();
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    const t = await video.evaluate(v => v.currentTime);
    await page.mouse.move(x - 35, y - 40, { steps: 6 });
    await expect.poll(visible).toBe(true);
    await expect(viewport).toHaveCSS('pointer-events', 'none', { timeout: 5200 });
    await expect.poll(visible, { timeout: 5500 }).toBe(false);
    // Compare the scaled iframe to the site, and the video to the inner
    // viewport. Child frame coordinates do not include CSS scaling.
    const bounds = await viewport.boundingBox();
    const fillsFrame = await video.evaluate(v => {
      const rect = v.getBoundingClientRect();
      return Math.abs(rect.width - innerWidth) < 2 && Math.abs(rect.height - innerHeight) < 2;
    });
    expect(fillsFrame).toBe(true);
    expect(Math.abs(bounds.width - box.width)).toBeLessThan(2);
    expect(Math.abs(bounds.height - box.height)).toBeLessThan(2);
    expect(await video.evaluate(v => v.currentTime)).toBeGreaterThan(t);
    await page.mouse.move(x + 10, y + 12, { steps: 4 });
    await expect.poll(visible).toBe(true);
    await page.mouse.click(x, y);
    await expect(video).toHaveJSProperty('paused', true);
    await expect.poll(visible, { timeout: 6500 }).toBe(false);
    await page.mouse.move(x + 40, y + 20, { steps: 5 });
    await expect.poll(visible).toBe(true);
    await page.mouse.click(x, y);
    await expect(video).toHaveJSProperty('paused', false);
    await page.mouse.move(box.x + 32, box.y + 31, { steps: 5 });
  }
  await page.locator('#frame-size').click();
  await expect(page.locator('body')).not.toHaveClass(/expanded/);
});

test('the embedded broadcast fills the player on TV sizes without reloading', async ({ page }) => {
  let loads = 0;
  page.on('request', request => {
    if (request.isNavigationRequest() && request.url() === 'https://tv.mar.tv/26') loads++;
  });
  await page.goto('./');
  await page.locator('#ch-formula').click();
  const { video } = await ready(page, 'Formula TV sizes', false);
  const initial = await video.evaluate(v => v.currentTime);
  const origin = await video.evaluate(() => performance.timeOrigin);
  const screen = page.locator('#screen');
  for (const full of [false, true]) {
    if (full) await page.locator('#embedded-expand').click();
    for (const [width, height] of [[1920, 1080], [3840, 2160], [1366, 768]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(async () => {
        const box = await screen.boundingBox();
        const view = await page.locator('#picture iframe').boundingBox();
        const target = full ? { x: 0, y: 0, width, height } : box;
        return ['x', 'y', 'width', 'height'].every(key => Math.abs(view[key] - target[key]) < 2);
      }).toBe(true);
      await expect.poll(() => video.evaluate(v => {
        const r = v.getBoundingClientRect();
        return r.x === 0 && r.y === 0 && r.width === innerWidth && r.height === innerHeight;
      })).toBe(true);
    }
  }
  await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(initial + 1);
  expect(await video.evaluate(() => performance.timeOrigin)).toBe(origin);
  expect(loads).toBe(1);
});
