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
    // Only count the station, never the pre-roll.
    const skip = surface.getByRole('button', { name: 'გამოტოვე', exact: true });
    const brand = surface.getByRole('heading').first();
    await expect(brand.or(skip).first()).toBeVisible({ timeout: 26000 });
    if (await skip.isVisible()) {
      await page.mouse.move(65, 40);
      if (await skip.isVisible()) await skip.click();
    }
    await expect(brand).toBeAttached({ timeout: 26000 });
    if (wantReplay) await expect(surface.getByText('DVR', { exact: true }).first()).toBeAttached({ timeout: 10000 });
  }
  const video = surface.locator('video').last();
  await expect.poll(async () => video.evaluate(v => v.readyState >= 2 && v.videoWidth > 0 && !v.paused),
    { timeout: 20000, intervals: [400, 800, 1200] }).toBe(true);
  const start = await video.evaluate(v => v.currentTime);
  await expect.poll(async () => video.evaluate(v => v.currentTime), { timeout: 10000 }).toBeGreaterThan(start + 0.8);
  const result = await video.evaluate(v => ({
    width: v.videoWidth, height: v.videoHeight, audioDecoded: (v.webkitAudioDecodedByteCount || 0) > 0,
  }));
  console.log(label, embedded ? 'SilkGO' : 'HLS', wantReplay ? 'archive' : 'live', result);
  return { embedded, video };
}

for (const ch of channels) {
  test('live and replay · ' + ch.id, async ({ page }) => {
    await page.goto('./');
    await page.locator('.slot.now').waitFor();
    await page.locator('#sound').click();
    await page.locator('#ch-' + ch.id).click();
    await ready(page, ch.id, false);
    const past = page.locator('.slot.past');
    const timestamp = Number(await past.getAttribute('data-start'));
    const name = await past.locator('strong').textContent();
    await past.click();
    const { embedded } = await ready(page, ch.id, true);
    if (embedded) {
      const frame = page.frameLocator('#picture iframe');
      await expect(frame.getByText(clock(timestamp), { exact: true }).first()).toBeAttached();
    } else {
      await expect(page.locator('#title')).toHaveText(name, { timeout: 10000 });
      await expect(page.locator('#live-label')).toHaveText('ეთერში დაბრუნება');
    }
    if (ch.id === 'imedi' || ch.id === 'gds') {
      await page.locator('#full-guide').click();
      await page.getByRole('button', { name: 'გუშინ', exact: true }).click();
      const yesterday = page.locator('.row.past').nth(3);
      const time = Number(await yesterday.getAttribute('data-start'));
      const title = await yesterday.locator('strong').textContent();
      await yesterday.click();
      const result = await ready(page, ch.id + ' yesterday', true);
      if (result.embedded) {
        const frame = page.frameLocator('#picture iframe');
        await expect(frame.getByText(clock(time), { exact: true }).first()).toBeAttached();
      } else {
        await expect(page.locator('#title')).toHaveText(title, { timeout: 10000 });
      }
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

test('embedded controls clear the whole picture and return without restarting the stream', async ({ page }) => {
  await page.goto('./');
  await page.locator('#sound').click();
  await page.locator('#ch-gds').click();
  const { video } = await ready(page, 'GDS controls', false);
  const frame = page.frameLocator('#picture iframe');
  const viewport = page.locator('#picture iframe');
  const screen = page.locator('#screen');
  const pause = frame.getByRole('button', { name: 'pause', exact: true }).first();
  const play = frame.getByRole('button', { name: 'play', exact: true }).first();
  for (const full of [false, true]) {
    if (full) await page.locator('#embedded-expand').click();
    const box = await screen.boundingBox();
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    await page.mouse.move(x, y, { steps: 4 });
    await expect(viewport).toHaveCSS('pointer-events', 'auto');
    const time = await video.evaluate(v => v.currentTime);
    await expect(viewport).toHaveCSS('pointer-events', 'none', { timeout: 5500 });
    await expect.poll(async () => (await pause.boundingBox())?.y).toBeGreaterThan(box.y + box.height);
    const bounds = await video.boundingBox();
    const picture = await video.evaluate(v => ({
      aspect: v.videoWidth / v.videoHeight, fit: getComputedStyle(v).objectFit,
      position: getComputedStyle(v).objectPosition,
    }));
    expect(picture.fit).toBe('contain');
    expect(picture.position).toBe('50% 50%');
    expect(Math.abs(bounds.width / picture.aspect - box.height)).toBeLessThan(2);
    expect(Math.abs(bounds.y + bounds.height / 2 - y)).toBeLessThan(2);
    expect(await video.evaluate(v => v.currentTime)).toBeGreaterThan(time);
    await page.mouse.move(x + 3, y + 1);
    await expect(viewport).toHaveCSS('pointer-events', 'auto', { timeout: 1000 });
    await expect.poll(async () => (await pause.boundingBox())?.y).toBeLessThan(box.y + box.height);
    await pause.click({ timeout: 3000 });
    await expect(video).toHaveJSProperty('paused', true);
    await expect(viewport).toHaveCSS('pointer-events', 'none', { timeout: 5500 });
    await expect.poll(async () => (await play.boundingBox())?.y).toBeGreaterThan(box.y + box.height);
    await page.mouse.move(x + 7, y + 4);
    await play.click({ timeout: 3000 });
    await expect(video).toHaveJSProperty('paused', false);
  }
  await page.mouse.move(54, 49);
  await page.locator('#leave-frame').click();
  await expect(page.locator('body')).not.toHaveClass(/expanded/);
});
