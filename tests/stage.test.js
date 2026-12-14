// Classic round-based mode: title -> intro -> shoot a duck -> dog fetch.
const assert = require('assert');
const { open } = require('./helpers');

(async () => {
  const { browser, page, errors, step } = await open({ width: 960, height: 540, tier: 1 });
  try {
    await step(30, 0.033);
    await page.mouse.move(480, 270); await page.mouse.down(); await page.mouse.up();
    await page.waitForFunction(() => { for (let i = 0; i < 3; i++) __dh.step(0.033); return __dh.G.mode === 'play'; }, null, { timeout: 60000 });
    await step(25, 0.033);
    const aim = () => page.evaluate(() => { const d = __dh.G.wave.ducks[0]; const v = new THREE.Vector3(d.x, d.y, d.z).project(__dh.camera); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight }; });
    let p = await aim(); await page.mouse.move(p.x, p.y);
    await page.evaluate(() => __dh.update(0.001));
    p = await aim(); await page.mouse.move(p.x, p.y);
    await page.mouse.down(); await page.mouse.up();
    await step(6, 0.016);
    const score = await page.evaluate(() => __dh.G.score);
    assert(score > 0, 'shooting a duck should score points, got ' + score);
    await page.waitForFunction(() => { for (let i = 0; i < 3; i++) __dh.step(0.033); return __dh.G.mode === 'dog'; }, null, { timeout: 60000 });
    assert.deepStrictEqual(errors, [], 'console/page errors: ' + errors.join('\n'));
    console.log('ok  stage mode: play -> hit (score ' + score + ') -> dog');
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL stage:', e.message); process.exit(1); });
