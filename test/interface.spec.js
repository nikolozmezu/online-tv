import { test, expect } from '@playwright/test';
import { channels } from '../src/channels.js';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await page.locator('.slot.now').waitFor();
  await page.evaluate(() => document.fonts.ready);
});

test('TV and narrow screens keep all programme titles visible', async ({ page }) => {
  for (const [width, height] of [[1280, 720], [1920, 1080], [3840, 2160], [1366, 768],
    [1024, 576], [960, 540], [854, 480], [1440, 900], [1024, 768], [768, 1024],
    [390, 844], [320, 640], [844, 390]]) {
    await page.setViewportSize({ width, height });
    const failures = await page.evaluate(() => {
      const issues = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('horizontal overflow');
      if (innerWidth >= 850 && innerWidth / innerHeight >= 1.5 &&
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

test('moving the TV pointer along the timeline previews the time without tuning', async ({ page }) => {
  const slider = page.locator('#seek');
  const box = await slider.boundingBox();
  await slider.hover({ position: { x: box.width * 0.23, y: box.height / 2 } });
  await expect(page.locator('#position')).toBeVisible();
  await expect(page.locator('#position')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await page.locator('#ch-rustavi2').hover();
  await expect(page.locator('#position')).toBeHidden();
  await expect(page.locator('#screen')).toHaveAttribute('data-mode', 'idle');
});

test('the external player can be expanded and closed with pointer or TV keys', async ({ page }) => {
  await page.route('https://tv.mar.tv/**', route => route.fulfill({
    contentType: 'text/html', body: '<title>Embedded player</title>',
  }));
  await page.locator('#ch-gds').click();
  await expect(page.locator('iframe')).toHaveAttribute('src', 'https://tv.mar.tv/13');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#embedded-expand')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#frame-size')).toHaveAccessibleName('სრული ეკრანიდან გამოსვლა');
  await page.locator('#frame-size').click();
  await expect(page.locator('body')).not.toHaveClass(/expanded/);
  await page.locator('#embedded-expand').click();
  await page.keyboard.press('Backspace');
  await expect(page.locator('body')).not.toHaveClass(/expanded/);
  await page.locator('#embedded-favorite').click();
  await page.reload();
  await expect(page.locator('#ch-gds')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#favorite')).toHaveAttribute('aria-pressed', 'true');
});

test('the live player fails visibly offline and can be retried', async ({ page, context }) => {
  await context.setOffline(true);
  await page.locator('#ch-1tv').click();
  await expect(page.locator('#problem')).toBeVisible();
  await expect(page.locator('#retry')).toBeEnabled();
  await context.setOffline(false);
  await page.route('https://tv.mar.tv/**', route => route.fulfill({
    contentType: 'text/html', body: '<title>Embedded player</title>',
  }));
  await page.locator('#other').click();
  await expect(page.locator('#picture iframe')).toHaveAttribute('src', 'https://tv.mar.tv/1');
  await expect(page.locator('#problem')).toBeHidden();
});

test('a stationary pointer hides controls in both views and a single move brings them back', async ({ page }) => {
  const screen = page.locator('#screen');
  const transport = page.locator('#transport');
  const caption = page.locator('.screen-bottom');
  const top = page.locator('#screen-top');
  for (const full of [false, true]) {
    if (full) await page.locator('#expand').click();
    await page.locator('#play').hover();
    await expect(transport).toHaveCSS('opacity', '1');
    await expect(transport).toHaveCSS('opacity', '0', { timeout: 5000 });
    await expect(caption).toHaveCSS('opacity', '0');
    await expect(top).toHaveCSS('opacity', '0');
    await expect(screen).toHaveCSS('cursor', 'none');
    const box = await screen.boundingBox();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4);
    await expect(transport).toHaveCSS('opacity', '1', { timeout: 1000 });
    await expect(caption).toHaveCSS('opacity', '1');
    await expect(top).toHaveCSS('opacity', '1');
    await expect(screen).toHaveAttribute('data-mode', 'idle');
  }
});

test('the embedded fullscreen exit fades out and returns on pointer movement', async ({ page }) => {
  await page.route('https://tv.mar.tv/**', route => route.fulfill({
    contentType: 'text/html', body: '<title>Embedded player</title>',
  }));
  await page.locator('#ch-gds').click();
  await page.locator('#embedded-expand').click();
  const leave = page.locator('#frame-size');
  await expect(leave).toBeHidden({ timeout: 5200 });
  await page.mouse.move(410, 225);
  await expect(leave).toBeVisible({ timeout: 1000 });
  await leave.click();
  await expect(page.locator('body')).not.toHaveClass(/expanded/);
});

test('TV fullscreen hides controls despite repeated focus and tiny pointer jitter', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (SMART-TV; Tizen 8.0)' });
    // Some televisions can only fill the browser viewport.
    Object.defineProperty(Element.prototype, 'requestFullscreen', {
      value: () => Promise.reject(new Error('Unavailable on TV')),
    });
  });
  await page.reload();
  await page.locator('#expand').click();
  await expect(page.locator('body')).toHaveClass(/expanded/);
  const play = page.locator('#play');
  await play.hover();
  // Missing pointerup after the TV hands focus to its fullscreen window.
  await play.dispatchEvent('pointerdown', { pointerId: 5 });
  await page.evaluate(async () => {
    const play = document.querySelector('#play');
    for (let i = 0; i < 21; i++) {
      play.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      document.dispatchEvent(new MouseEvent('mousemove', { clientX: 640 + i % 2, clientY: 345 - i % 2 }));
      await new Promise(resolve => setTimeout(resolve, 185));
    }
  });
  await expect(play).toBeHidden({ timeout: 500 });
  await expect(page.locator('#sound')).toBeHidden();
  await page.mouse.move(663, 362);
  await expect(play).toBeVisible();
  await expect(page.locator('#sound')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(page.locator('body')).not.toHaveClass(/expanded/);
});

test('archive and fullscreen preserve one public channel page', async ({ page }) => {
  let requests = 0;
  await page.route('https://tv.mar.tv/**', route => {
    requests++;
    return route.fulfill({ contentType: 'text/html', body: '<title>Channel</title>' });
  });
  await page.locator('#ch-gds').click();
  await page.locator('#picture iframe').waitFor();
  const past = page.locator('.slot.past');
  const title = await past.locator('strong').textContent();
  await past.click();
  await expect(page.locator('#archive-selection')).toContainText(title);
  await page.locator('#archive-done').click();
  await expect(page.locator('#archive-head')).toBeHidden();
  await page.locator('#frame-size').click();
  await page.locator('#frame-archive').click();
  await expect(page.locator('#archive-head')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(page.locator('#archive-head')).toBeHidden();
  await expect(page.locator('body')).toHaveClass(/expanded/);
  await expect.poll(() => requests).toBe(1);
});
