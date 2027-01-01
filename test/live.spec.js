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
    if (await skip.isVisible()) await skip.click();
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
