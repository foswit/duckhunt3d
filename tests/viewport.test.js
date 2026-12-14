// Regression tests for narrow/square windows (e.g. embedded previews).
const assert = require('assert');
const { open } = require('./helpers');

(async () => {
  const { browser, page, errors, step } = await open({ width: 546, height: 566, tier: 1 });
  try {
    await page.evaluate(() => __dh.startGame()); await step(20);
    const base = await page.evaluate(() => __dh.camera.fov);
    await page.evaluate(() => { __dh.G.slowFor = 0.6; for (let i = 0; i < 20; i++) __dh.step(0.05); __dh.G.slowFor = 0; for (let i = 0; i < 60; i++) __dh.step(0.05); });
    const after = await page.evaluate(() => __dh.camera.fov);
    assert(Math.abs(after - base) < 1.5, 'FOV must return to its base after the slow-motion zoom (' + base.toFixed(1) + ' -> ' + after.toFixed(1) + ')');
    console.log('ok  stage: FOV returns to base in a narrow window');

    await page.evaluate(() => __dh.enterWalk()); await step(3);
    await page.evaluate(() => { __dh.W.noLock = true; __dh.W.zoomHeld = true; __dh.W.zoomMouse = true; });
    await page.mouse.move(100, 100); await page.mouse.move(120, 110);
    assert.strictEqual(await page.evaluate(() => __dh.W.zoomHeld), false, 'zoom must release when the mouse button is no longer down');
    await page.evaluate(() => { __dh.W.zoomHeld = true; window.dispatchEvent(new Event('blur')); });
    assert.strictEqual(await page.evaluate(() => __dh.W.zoomHeld), false, 'zoom must release on window blur');
    console.log('ok  walk: zoom can never get stuck');
    assert.deepStrictEqual(errors, [], errors.join('\n'));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL viewport:', e.message); process.exit(1); });
