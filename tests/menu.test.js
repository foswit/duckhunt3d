// Escape / pause menu in the classic mode, the open world, the demo and the info dialog.
const assert = require('assert');
const { open } = require('./helpers');

const ESC = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' }));

(async () => {
  const { browser, page, errors, step } = await open({ width: 960, height: 540, tier: 1 });
  const ev = (fn, a) => page.evaluate(fn, a);
  const paused = () => ev(() => ({ p: __dh.G.paused, shown: document.getElementById('pause').classList.contains('show') }));
  try {
    // ---- classic mode ----
    await ev(() => __dh.startGame()); await step(10);
    await ev(ESC); assert.deepStrictEqual(await paused(), { p: true, shown: true }, 'Esc pauses the classic game');
    assert(await ev(() => document.activeElement && document.activeElement.dataset.pm === 'resume'), 'Resume is focused for keyboard use');
    await ev(ESC); assert.deepStrictEqual(await paused(), { p: false, shown: false }, 'Esc again resumes');
    await ev(ESC);
    await ev(() => document.querySelector('#pause [data-pm="sound"]').click());
    assert(/OFF/.test(await ev(() => document.querySelector('#pause [data-pm="sound"]').textContent)), 'sound toggle works from the menu');
    await ev(() => document.querySelector('#pause [data-pm="sound"]').click());
    await ev(() => document.querySelector('#pause [data-pm="controls"]').click());
    assert(await ev(() => document.getElementById('pctl').classList.contains('show')), 'controls panel opens');
    assert(await ev(() => getComputedStyle(document.querySelector('#pause [data-pm="shop"]')).display === 'none'), 'workshop button is hidden in the classic mode');
    await ev(() => document.querySelector('#pause [data-pm="menu"]').click()); await step(5);
    assert.deepStrictEqual(await ev(() => ({ m: __dh.G.mode, p: __dh.G.paused })), { m: 'title', p: false }, 'Exit to menu returns to the title');
    console.log('ok  classic: Esc pauses/resumes, menu buttons work, exit to title');

    // Esc on the title does nothing; info dialog closes on Esc
    await ev(ESC); assert.strictEqual((await paused()).p, false, 'Esc does nothing on the title screen');
    await ev(() => document.getElementById('info').click());
    assert(await ev(() => document.getElementById('infomodal').classList.contains('show')));
    await ev(ESC); assert(!(await ev(() => document.getElementById('infomodal').classList.contains('show'))), 'Esc closes the info dialog');
    console.log('ok  title: Esc ignored, info dialog closes');

    // demo exits on Esc
    await ev(() => __dh.startDemo()); await step(10);
    await ev(ESC); await step(3);
    assert.strictEqual(await ev(() => __dh.G.mode), 'title', 'Esc leaves the auto-play demo');
    console.log('ok  demo: Esc exits');

    // ---- open world ----
    await ev(() => __dh.enterWalk()); await step(5);
    await ev(() => { __dh.W.noLock = true; __dh.W.locked = false; }); // synthetic key events do not release a real pointer lock
    await ev(ESC); assert.deepStrictEqual(await paused(), { p: true, shown: true }, 'Esc pauses the world');
    const frozen = await ev(() => { const x = __dh.W.x; __dh.W.keys.KeyW = true; for (let i = 0; i < 20; i++) __dh.step(0.05); return x === __dh.W.x; });
    assert(frozen, 'world is frozen while paused');
    assert(await ev(() => getComputedStyle(document.querySelector('#pause [data-pm="shop"]')).display !== 'none'), 'workshop button visible in the world');
    await ev(ESC); assert.strictEqual((await paused()).p, false, 'Esc resumes the world');
    // shop via menu, Esc closes the shop (not the game)
    await ev(ESC); await ev(() => document.querySelector('#pause [data-pm="shop"]').click());
    assert.deepStrictEqual(await ev(() => ({ p: __dh.G.paused, shop: document.getElementById('shop').classList.contains('show') })), { p: false, shop: true });
    await ev(ESC); assert.deepStrictEqual(await ev(() => ({ p: __dh.G.paused, shop: document.getElementById('shop').classList.contains('show'), mode: __dh.G.mode })), { p: false, shop: false, mode: 'walk' }, 'Esc closes the workshop first');
    // restart expedition from the menu
    await ev(() => { __dh.W.score = 999; }); await ev(ESC);
    await ev(() => document.querySelector('#pause [data-pm="restart"]').click());
    assert.deepStrictEqual(await ev(() => ({ s: __dh.W.score, p: __dh.G.paused })), { s: 0, p: false }, 'restart resets the expedition');
    // MENU button in the HUD opens the pause menu
    await ev(() => document.getElementById('wexit').click()); assert.strictEqual((await paused()).p, true, 'HUD MENU button pauses');
    await ev(() => document.querySelector('#pause [data-pm="menu"]').click()); await step(5);
    assert.deepStrictEqual(await ev(() => ({ m: __dh.G.mode, p: __dh.G.paused, walk: document.body.classList.contains('walk') })), { m: 'title', p: false, walk: false });
    console.log('ok  world: pause, frozen, workshop, restart, exit to menu');

    // ---- real pointer lock (Esc is consumed by the browser; losing the lock must open the menu) ----
    await ev(() => __dh.enterWalk()); await step(3);
    await page.mouse.click(480, 270); await page.waitForTimeout(400);
    const locked = await ev(() => __dh.W.locked);
    if (locked) {
      await ev(() => document.exitPointerLock()); await page.waitForTimeout(300);
      assert.strictEqual((await paused()).p, true, 'losing pointer lock (Esc) opens the menu');
      await ev(ESC); // the same physical key press must not instantly resume
      console.log('ok  pointer lock lost -> pause menu');
    } else console.log('skip pointer-lock test (headless browser refused the lock)');
    assert.deepStrictEqual(errors, [], 'console/page errors:\n' + errors.join('\n'));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL menu:', e.message); process.exit(1); });
