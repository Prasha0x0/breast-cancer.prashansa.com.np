import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import lighthouse from 'lighthouse';
import desktop from 'lighthouse/core/config/desktop-config.js';
import { launch } from 'chrome-launcher';
import { presets, routes, themes, routeName, withBrowser, withPreview } from './preview.mjs';
import config from '../site.config.mjs';

const { values } = parseArgs({
  options: {
    only: { type: 'string' },
    route: { type: 'string', default: '/' },
    preset: { type: 'string', default: 'desktop' },
  },
});
const { route, preset } = values;
assert.ok(routes.includes(route), 'Unknown route');
assert.ok(Object.hasOwn(presets, preset), 'Choose desktop or mobile');
const parts = values.only ? [values.only] : ['axe', 'layout', 'scripts'];
assert.ok(
  parts.every((p) => ['axe', 'layout', 'scripts', 'lighthouse'].includes(p)),
  'Unknown audit',
);
await mkdir('reports', { recursive: true });
const name = routeName(route) + '-' + preset;
async function report(type, value) {
  await writeFile('reports/' + type + '-' + name + '.json', JSON.stringify(value, null, 2) + '\n');
}

async function checkMast(page) {
  const result = await page.evaluate(async () => {
    const mast = document.querySelector('.mast');
    const film = document.querySelector('#film');
    const bar = document.querySelector('.transport');
    const paint = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    let overlap = false;
    for (const offset of [0, film.offsetHeight / 2, film.offsetHeight - mast.offsetHeight / 2, film.offsetHeight + 2]) {
      scrollTo({top:offset,behavior:'instant'});
      await paint();
      const a = mast.getBoundingClientRect(), b = bar.getBoundingClientRect();
      overlap ||= Math.min(a.bottom,b.bottom,innerHeight) > Math.max(0,a.top,b.top);
    }
    const past = mast.hasAttribute('data-past');
    const brush = document.createElement('canvas').getContext('2d');
    function luminance(color) {
      brush.fillStyle = color;
      brush.fillRect(0,0,1,1);
      return brush.getImageData(0,0,1,1).data.slice(0,3).reduce((sum,n,i) => {
        const unit=n/255;
        return sum+[.2126,.7152,.0722][i]*(unit<.04045?unit/12.92:((unit+.055)/1.055)**2.4);
      },0);
    }
    const ground = luminance(getComputedStyle(mast).backgroundColor);
    const ratio = Math.min(...[...mast.querySelectorAll('a,button,summary')].filter(el=>el.getBoundingClientRect().width>0).map(el => {
      const ink = luminance(getComputedStyle(el).color);
      return (Math.max(ink,ground)+.05)/(Math.min(ink,ground)+.05);
    }));
    scrollTo({top:0,behavior:'instant'});
    await paint();
    return {overlap,past,ratio};
  });
  assert.ok(result.past && !result.overlap && result.ratio>=4.5,JSON.stringify(result));
}

async function assertMotion(page, label, still, playing) {
  const button = page.getByRole('button', { name: label, exact: true });
  await button.waitFor();
  assert.equal(await button.textContent(), 'Page motion');
  assert.equal(await button.getAttribute('title'), label);
  assert.equal(await button.getAttribute('aria-pressed'), String(label.startsWith('Page motion: paused.')));
  assert.equal(await page.locator('html').getAttribute('data-still'), still ? '' : null);
  await page.getByRole('button', { name: playing ? 'Pause film' : 'Play film', exact: true }).waitFor();
  await page.locator('#film[data-tier="stills"]').waitFor();
  const input = page.locator('#film-time');
  const start = await input.inputValue();
  if (playing) {
    await page.waitForFunction((value) => document.querySelector('#film-time').value !== value, start);
  } else {
    await page.waitForTimeout(150);
    assert.equal(await input.inputValue(), start);
  }
}

if (parts.includes('lighthouse')) {
  assert.notEqual(route, '/404', 'Choose an indexable route');
  await withPreview(async (origin) => {
    const chrome = await launch({
      chromePath: chromium.executablePath(),
      chromeFlags: ['--headless', '--disable-dev-shm-usage', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    try {
      const gates = { performance: 90, accessibility: 95, 'best-practices': 95, seo: 95 };
      const { lhr } = await lighthouse(
        origin + route,
        {
          port: chrome.port,
          hostname: '127.0.0.1',
          logLevel: 'error',
          onlyCategories: Object.keys(gates),
          output: 'json',
        },
        preset === 'desktop' ? desktop : undefined,
      );
      await report('lighthouse', lhr);
      assert.ok(!lhr.runtimeError, lhr.runtimeError?.message);
      const scores = Object.fromEntries(
        Object.keys(gates).map((k) => [k, Math.round(100 * lhr.categories[k].score)]),
      );
      console.log(name, scores);
      for (const k of Object.keys(gates)) assert.ok(scores[k] >= gates[k], k + ' below target');
    } finally {
      chrome.kill();
    }
  });
} else
  await withBrowser(
    async (origin, browser) => {
      for (const theme of themes) {
        const ctx = await browser.newContext({ viewport: presets[preset], colorScheme: theme });
        try {
          const page = await ctx.newPage(),
            errors = [];
          page.on('pageerror', (e) => errors.push(e.message));
          page.on('console', (m) => {
            if (m.type() === 'error' && !m.text().includes('404 (Not Found)'))
              errors.push(m.text());
          });
          page.on('response', (r) => {
            if (r.status() >= 400 && !(route === '/404' && r.request().isNavigationRequest()))
              errors.push(r.status() + ' ' + r.url());
          });
          await page.addInitScript(() =>
            document.addEventListener('securitypolicyviolation', (e) =>
              console.error(e.violatedDirective + ' ' + e.blockedURI),
            ),
          );
          const response = await page.goto(origin + route);
          if (route !== '/404') assert.equal(response.status(), 200);
          assert.match(response.headers()['content-security-policy'] ?? '', /script-src 'self'/);
          await page.locator('main h1').waitFor();
          await page.evaluate(() => document.fonts.ready);
          if (parts.includes('axe')) {
            const { violations } = await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
              .analyze();
            if (violations.length) await report('axe-' + theme, violations);
            assert.deepEqual(
              violations.map((v) => v.id),
              [],
              name + ' ' + theme,
            );
          }
          if (parts.includes('layout'))
            for (const [width, height] of preset === 'desktop'
              ? [
                  [768, 900],
                  [1280, 600],
                ]
              : [
                  [320, 695],
                  [375, 844],
                  [667, 375],
                ]) {
              await page.setViewportSize({ width, height });
              if (route === '/') {
                const geometry = await page.evaluate(() => {
                  const bounds = (selector) =>
                    document.querySelector(selector).getBoundingClientRect();
                  const screen = bounds('.film-art'),
                    copy = bounds('.film-copy'),
                    controls = bounds('.transport');
                  return {
                    fills:
                      screen.width === innerWidth &&
                      screen.height === innerHeight &&
                      screen.left === 0,
                    fits: copy.top >= bounds('.mast').bottom - 1 && copy.bottom <= controls.top + 1,
                    targets: [
                      ...document.querySelectorAll('.transport :is(button,input,a,summary)'),
                    ].every((el) => {
                      const r = el.getBoundingClientRect();
                      return r.width >= 44 && r.height >= 44;
                    }),
                  };
                });
                assert.deepEqual(
                  geometry,
                  { fills: true, fits: true, targets: true },
                  width + ' × ' + height,
                );
              }
              assert.ok(
                await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
                route + ' overflows at ' + width,
              );
            }
          if (route === '/' && parts.includes('layout')) await checkMast(page);
          if (parts.includes('scripts')) {
            await page.locator('#theme-toggle').click();
            assert.ok(await page.locator('html').getAttribute('data-theme'));
            if (route === '/') {
              const on = 'Page motion: on. Pause page motion and film';
              const paused = 'Page motion: paused. Resume page motion and film';
              const reduced = 'Page motion: reduced. Pause film';
              const motion = page.locator('#still-toggle');
              for (const reducedMotion of ['no-preference', 'reduce']) {
                await page.emulateMedia({ reducedMotion });
                await page.goto(origin + '/?film=stills');
                const systemReduces = reducedMotion === 'reduce';
                await assertMotion(page, systemReduces ? reduced : on, systemReduces, true);
                await motion.click();
                await assertMotion(page, paused, true, false);
                await page.reload();
                await assertMotion(page, paused, true, false);
                await motion.click();
                await assertMotion(page, systemReduces ? reduced : on, systemReduces, true);
              }
              await page.evaluate((key) => localStorage.removeItem(key), config.slug + '-still');
              await page.reload();
              await assertMotion(page, reduced, true, true);
              await page.getByRole('button', { name: 'Pause film', exact: true }).click();
              await assertMotion(page, reduced, true, false);
              const summary = page.locator('.transcript summary');
              const screenHeight = await page.locator('#film').evaluate((el) => el.offsetHeight);
              await summary.focus();
              await page.keyboard.press('Enter');
              assert.ok(await page.locator('.transcript[open] .reading').isVisible());
              assert.equal(
                await page.locator('#film').evaluate((el) => el.offsetHeight),
                screenHeight,
              );
              await page.keyboard.press('Escape');
              assert.equal(await page.locator('.transcript[open]').count(), 0);
              assert.ok(await summary.evaluate((el) => el === document.activeElement));
              const input = page.locator('#film-time');
              await page.reload();
              await assertMotion(page, reduced, true, false);
              await motion.click();
              await assertMotion(page, 'Page motion: paused. Restore page motion setting', true, false);
              await motion.click();
              await assertMotion(page, reduced, true, false);
              await page.locator('#film').focus();
              await page.keyboard.press('k');
              await page.waitForFunction(
                () => Number(document.querySelector('#film-time').value) > 0,
              );
              await page.keyboard.press('Space');
              await page.waitForFunction(() => window.__film);
              const chapter = config.film.chapters.at(-1);
              await page.evaluate((t) => window.__film.seek(t), chapter.start);
              assert.match(
                await input.getAttribute('aria-valuetext'),
                new RegExp(chapter.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
              );
              const img = page.locator('.film-stills img').nth(config.film.chapters.length - 1);
              assert.ok(
                await img.evaluate(async (i) => {
                  await i.decode();
                  return i.naturalWidth > 0;
                }),
              );
              await page.goto(origin + '/?film=1');
              await page.waitForFunction(() => window.__film);
              assert.equal(await page.locator('#film').getAttribute('data-tier'), 'scene');
              await page.evaluate(() =>
                document
                  .querySelector('.film-art canvas')
                  .getContext('webgl2')
                  .getExtension('WEBGL_lose_context')
                  .loseContext(),
              );
              await page.waitForFunction(
                () => document.querySelector('#film').dataset.tier === 'stills',
              );
              await page.evaluate(() => window.__film.seek(0));
            }
            const plain = await browser.newContext({ javaScriptEnabled: false });
            try {
              const p = await plain.newPage();
              await p.goto(origin + route);
              assert.ok(await p.locator('main h1').textContent());
              if (route === '/')
                assert.equal(
                  await p.locator('.transcript section').count(),
                  config.film.chapters.length,
                );
            } finally {
              await plain.close();
            }
          }
          assert.deepEqual(errors, [], name + ' ' + theme);
        } finally {
          await ctx.close();
        }
      }
      console.log('Passed', name, parts.join(', '), 'in both themes');
    },
    ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  );
