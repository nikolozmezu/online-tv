import { test, expect } from '@playwright/test';
import { channels } from '../src/channels.js';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await page.locator('.slot.now').waitFor();
  await page.evaluate(() => document.fonts.ready);
});

test('TV and narrow screens keep all programme titles visible', async ({ page }) => {
  for (const [width, height] of [[1280, 720], [1920, 1080], [3840, 2160], [1366, 768],
    [1024, 576], [1440, 900], [1024, 768], [768, 1024], [390, 844], [320, 640], [844, 390]]) {
    await page.setViewportSize({ width, height });
    const failures = await page.evaluate(() => {
      const issues = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('horizontal overflow');
      if (innerWidth >= 1024 && innerWidth / innerHeight >= 1.5 &&
        document.documentElement.scrollHeight > innerHeight + 1) issues.push('page scroll');
      for (const el of document.querySelectorAll('.slot,.slot strong,.meta,.channel,.screen,.caption,.section-head')) {
        const r = el.getBoundingClientRect();
        const p = el.parentNode.getBoundingClientRect();
        if (r.height < 10 || r.left < p.left - 2 || r.right > p.right + 2 || r.bottom > p.bottom + 2) {
          issues.push(el.className + ' outside parent');
        }
        if (el.matches('.slot strong') && el.clientHeight < parseFloat(getComputedStyle(el).lineHeight) - 1) {
          issues.push('title is clipped');
        }
      }
      return issues;
    });
    expect(failures, width + 'x' + height).toEqual([]);
  }
});

test('hover, mute and favorite changes do not start or change playback', async ({ page }) => {
  await page.locator('#ch-gds').hover();
  await expect(page.locator('#ch-imedi')).toHaveAttribute('aria-current', 'true');
  await page.locator('#sound').click();
  await expect(page.locator('#sound')).toHaveAttribute('aria-label', 'ხმის ჩართვა');
  await page.locator('#favorite').click();
  await page.locator('#favorites').click();
  await expect(page.locator('.channel:visible')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#favorite')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#favorites').click();
  await page.locator('#favorite').click();
  await expect(page.locator('#empty')).toBeVisible();
  await page.locator('#show-all').click();
  await expect(page.locator('.channel:visible')).toHaveCount(8);
  await expect(page.locator('#screen')).toHaveAttribute('data-mode', 'idle');
});

test('remote navigation, date change and Back restore focus', async ({ page }) => {
  const key = name => page.keyboard.press(name);
  await key('ArrowDown');
  await expect(page.locator('#ch-rustavi2')).toBeFocused();
  await key('ArrowUp');
  await key('ArrowRight');
  await expect(page.locator('#play')).toBeFocused();
  await key('ArrowUp');
  await key('ArrowRight');
  await expect(page.locator('#favorite')).toBeFocused();
  await key('Enter');
  await expect(page.locator('#favorite')).toHaveAttribute('aria-pressed', 'true');
  await key('Backspace');
  await expect(page.locator('#ch-imedi')).toBeFocused();
  await key('ArrowUp');
  await key('ArrowRight');
  await key('ArrowRight');
  await key('Enter');
  await expect(page.locator('.row.now')).toBeFocused();
  await key('ArrowLeft');
  await expect(page.locator('.day[aria-pressed=true]')).toBeFocused();
  await key('ArrowRight');
  await key('Enter');
  await expect(page.locator('.day[aria-pressed=true]')).toHaveText('ხვალ');
  await expect(page.locator('.row.future').first()).toBeVisible();
  await key('Escape');
  await expect(page.locator('#guide')).toBeFocused();
});

test('every station has a real past, present and future listing', async ({ page }) => {
  const guide = await (await page.request.get('./guide.json')).json();
  const now = Date.now();
  for (const ch of channels) {
    const shows = guide.channels[ch.id].shows;
    expect(shows.some(s => s.end <= now), ch.id + ' past').toBe(true);
    expect(shows.some(s => s.start <= now && now < s.end), ch.id + ' now').toBe(true);
    expect(shows.some(s => s.start > now), ch.id + ' future').toBe(true);
    await expect(page.locator('#ch-' + ch.id + ' .mark img')).toHaveJSProperty('complete', true);
  }
});

test('a future show is informative and never starts a stream', async ({ page }) => {
  const slot = page.locator('.slot.future').first();
  const name = await slot.locator('strong').textContent();
  await slot.click();
  await expect(page.locator('.details h3')).toHaveText(name);
  await expect(page.locator('#screen')).toHaveAttribute('data-mode', 'idle');
  await page.locator('#close').click();
  await expect(slot).toBeFocused();
});

test('fullscreen can be opened and closed with the remote', async ({ page }) => {
  await page.locator('#expand').click();
  await expect(page.locator('body')).toHaveClass(/expanded/);
  await page.keyboard.press('Backspace');
  await expect(page.locator('body')).not.toHaveClass(/expanded/);
  await expect(page.locator('#expand')).toBeFocused();
});

test('incomplete programme data leaves channel selection available', async ({ page }) => {
  await page.route('**/guide.json', route => route.abort());
  await page.reload();
  await expect(page.locator('.empty-guide')).toBeVisible();
  await expect(page.locator('.channel')).toHaveCount(8);
  await expect(page.locator('#play')).toBeEnabled();
});
