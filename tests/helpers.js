// Shared Playwright helpers. The game exposes a small debug hook (window.__dh) that lets tests
// advance the simulation deterministically instead of waiting for real time.
const { chromium } = require('playwright');
const path = require('path');
const { pathToFileURL } = require('url');

const PAGE = pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href;
const IGNORE = /GPU stall|GL Driver Message|ReadPixels/i;

async function open({ width = 800, height = 450, tier = 1 } = {}) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !IGNORE.test(t)) errors.push(m.type() + ': ' + t.slice(0, 300)); });
  await page.goto(PAGE);
  await page.waitForFunction(() => window.__dh, null, { timeout: 30000 });
  await page.evaluate((t) => __dh.setTier(t), tier);
  const step = (n, dt = 0.05) => page.evaluate(([n, dt]) => { for (let i = 0; i < n; i++) __dh.step(dt); }, [n, dt]);
  return { browser, page, errors, step };
}

// Point the first-person camera at a duck and fire one shot.
const AIM_AND_SHOOT = () => {
  const W = __dh.W, d = W.ducks.find((x) => x.state === 'fly' && !x.boss && !x.gold);
  W.ammo = 3; W.reload = 0;
  const dx = d.x - W.x, dy = d.y - (W.fy + 1.7), dz = d.z - W.z;
  W.yaw = Math.atan2(-dx, -dz); W.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  __dh.step(0.001); __dh.wShoot();
  for (let i = 0; i < 20; i++) __dh.step(0.05);
  return d.state;
};

module.exports = { open, AIM_AND_SHOOT };
