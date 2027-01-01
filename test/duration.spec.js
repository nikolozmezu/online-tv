import { test, expect } from '@playwright/test';
import { channels } from '../src/channels.js';

// Opt in deliberately. These checks play real broadcasts for over 16 minutes.
// A fresh page or a player restart would defeat this particular regression test.
const requested = (process.env.TV_DURATION || '').split(',').filter(Boolean);
test.describe.configure({ mode: 'parallel' });

for (const id of requested) {
  const channel = channels.find(c => c.id === id);
  if (!channel || channel.stream || !channel.mar) throw new Error('Expected a MarTV live channel: ' + id);
  test('continuous viewing · ' + id, async ({ page }) => {
    test.setTimeout(19 * 60 * 1000);
    const url = 'https://tv.mar.tv/' + channel.mar;
    let navigations = 0;
    page.on('request', request => {
      if (request.isNavigationRequest() && request.url() === url) navigations++;
    });
    await page.goto('./');
    await page.locator('#ch-' + id).click();
    const host = page.locator('#picture iframe');
    await expect(host).toHaveAttribute('src', url);
    const frame = page.frameLocator('#picture iframe');
    const video = frame.locator('video').first();
    await expect.poll(() => video.evaluate(v => v.readyState >= 2 && !v.paused),
      { timeout: 22000 }).toBe(true);
    await page.mouse.move(87, 65);
    await page.locator('#frame-size').click();
    await expect(page.locator('body')).toHaveClass(/expanded/);
    const origin = await video.evaluate(() => performance.timeOrigin);
    const started = Date.now();
    let lastFrames = 0;
    while (Date.now() - started < 16 * 60 * 1000) {
      await page.waitForTimeout(30000);
      const status = await frame.locator('body').evaluate(body => {
        const v = body.querySelector('video');
        const payment = /შეიძინეთ? პაკეტი|პაკეტის შეძენა|buy a package|subscribe to watch/i.test(body.innerText);
        return { payment, origin: performance.timeOrigin, playing: !!v && v.readyState > 1 && !v.paused,
          frames: v?.getVideoPlaybackQuality().totalVideoFrames || 0 };
      });
      console.log(id, Math.floor((Date.now() - started) / 1000), status);
      expect(status.payment).toBe(false);
      expect(status.origin).toBe(origin);
      expect(status.frames).toBeGreaterThan(lastFrames);
      expect(navigations).toBe(1);
      lastFrames = status.frames;
    }
    await expect(video).toHaveJSProperty('paused', false);
    await expect(page.locator('#frame-tools')).toBeHidden();
  });
}
