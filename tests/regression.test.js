// Regression tests for optimization & bug fixes: theme key, W-key bleed, classic restart,
// fast tier switch, compact particles, dog cabin unsticking, and lazy Land init.
const assert = require('assert');
const { open } = require('./helpers');

(async () => {
  const { browser, page, errors, step } = await open({ width: 960, height: 540, tier: 1 });
  const ev = (fn, a) => page.evaluate(fn, a);
  try {
    // 1. Lazy Land queries work even before enterWalk
    const preLand = await ev(() => ({ cabX: __dh.Land.CAB.x, pierLen: __dh.Land.PIER.len, active: __dh.Land.active }));
    assert(isFinite(preLand.cabX) && preLand.pierLen > 0 && !preLand.active, 'Land getters initialize cleanly before enterWalk');
    console.log('ok  lazy Land getters work before enterWalk');

    // 2. Classic mode T key advances theme immediately on first press (Round 1 starts on theme 0)
    await ev(() => __dh.startGame());
    await step(5);
    const tBefore = await ev(() => __dh.World.theme());
    await ev(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', code: 'KeyT' })));
    await step(2);
    const tAfter = await ev(() => __dh.World.theme());
    assert.strictEqual(tBefore, 0, 'Round 1 should start at theme 0');
    assert.strictEqual(tAfter, 1, 'First press of T should immediately advance to theme 1, got ' + tAfter);
    console.log('ok  classic: T key advances theme on first press');

    // 3. Classic pause menu Restart resets cleanly without returning to title
    await ev(() => { __dh.G.score = 1500; __dh.G.round = 3; });
    await ev(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' })));
    await ev(() => document.querySelector('#pause [data-pm="restart"]').click());
    await step(3);
    const restarted = await ev(() => ({ mode: __dh.G.mode, score: __dh.G.score, round: __dh.G.round, paused: __dh.G.paused, titleShown: document.getElementById('title').classList.contains('show') }));
    assert.deepStrictEqual(restarted, { mode: 'intro', score: 0, round: 1, paused: false, titleShown: false });
    console.log('ok  classic: pause menu restart resets cleanly');

    // 4. Compact particle system spawns and expires cleanly
    const pState = await ev(() => {
      __dh.FX.sparks(new THREE.Vector3(0, 5, -10), 20);
      __dh.step(0.05);
      const during = __dh.scene.children.find(c => c.isPoints && c.geometry.attributes.aSize);
      const visDuring = during && during.visible && during.geometry.drawRange.count > 0;
      for (let i = 0; i < 40; i++) __dh.step(0.05);
      const visAfter = during && during.visible;
      return { visDuring, visAfter, countAfter: during ? during.geometry.drawRange.count : -1 };
    });
    assert(pState.visDuring && !pState.visAfter && pState.countAfter === 0, 'particles should compact & hide after expiring: ' + JSON.stringify(pState));
    console.log('ok  particles: compact swap-remove & drawRange cleanup');

    // 5. Tier switches across direct and post modes (HIGH <-> ULTRA reuses composer)
    const composerReused = await ev(() => {
      __dh.setTier(3); __dh.step(0.016);
      const c1 = __dh.Post.composer;
      __dh.setTier(4); __dh.step(0.016);
      const c2 = __dh.Post.composer;
      __dh.setTier(1); __dh.step(0.016);
      __dh.setTier(0); __dh.step(0.016);
      __dh.setTier(2); __dh.step(0.016);
      return !!c1 && c1 === c2 && __dh.Post.ok;
    });
    assert(composerReused, 'HIGH <-> ULTRA tier switch should reuse EffectComposer without rebuild');
    console.log('ok  post: HIGH <-> ULTRA reuses EffectComposer cleanly');

    // 6. Pressing W on title enters Open World without bleeding KeyW into movement keys
    await ev(() => __dh.exitDemo());
    await step(2);
    await ev(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW' })));
    const walkEntry = await ev(() => ({ mode: __dh.G.mode, keyW: !!__dh.W.keys.KeyW }));
    assert.deepStrictEqual(walkEntry, { mode: 'walk', keyW: false }, 'W on title must not bleed into W.keys.KeyW');
    console.log('ok  title: W key enters walk without KeyW bleed');

    // 7. Held duck scale is preserved in dog.hold()
    await ev(() => __dh.exitWalk());
    await step(2);
    const heldScale = await ev(() => {
      __dh.dog.setPose('one');
      __dh.dog.hold(['black']);
      const s = __dh.dog.held[0].group.scale.x;
      __dh.dog.release();
      __dh.dog.setPose('hidden');
      return +s.toFixed(2);
    });
    assert.strictEqual(heldScale, 0.62, 'held duck scale should stay 0.62 after update');
    console.log('ok  dog: held duck scale preserved');

    // 8. Visual pixel check: Classic ground must render green (not grey fog from vertex-interpolated vD)
    const groundPx = await ev(() => {
      __dh.setTier(1);
      __dh.startGame();
      for (let i = 0; i < 6; i++) __dh.step(0.05);
      const gl = __dh.renderer.getContext();
      const px = new Uint8Array(4);
      // Sample lower-center foreground ground
      gl.readPixels(Math.floor(gl.drawingBufferWidth * 0.3), Math.floor(gl.drawingBufferHeight * 0.08), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return [px[0], px[1], px[2]];
    });
    assert(groundPx[1] > groundPx[0] + 15 && groundPx[1] > groundPx[2] + 15, 'Classic foreground ground must be lush green, not fog-washed grey: rgb=' + JSON.stringify(groundPx));
    console.log('ok  visual: Classic ground renders green (rgb ' + groundPx.join(',') + ')');

    assert.deepStrictEqual(errors, [], 'console/page errors:\n' + errors.join('\n'));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL regression:', e.message); process.exit(1); });
