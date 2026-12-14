// Open world: walking, collisions, tutorial, shooting, contracts, shop, boss, expedition results.
const assert = require('assert');
const { open, AIM_AND_SHOOT } = require('./helpers');

(async () => {
  const { browser, page, errors, step } = await open({ width: 800, height: 450, tier: 2 });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  try {
    await ev(() => __dh.enterWalk());
    await step(5);
    let s = await ev(() => ({ mode: __dh.G.mode, x: __dh.W.x, z: __dh.W.z, ducks: __dh.W.ducks.length, contracts: __dh.W.contracts.length, tut: __dh.W.tut }));
    assert.strictEqual(s.mode, 'walk'); assert.strictEqual(s.ducks, 8); assert.strictEqual(s.contracts, 3); assert.strictEqual(s.tut, 0);
    assert(new Set(await ev(() => __dh.W.contracts.map((c) => c.text))).size === 3, 'contracts must be unique');
    console.log('ok  world: enter, 8 ducks, 3 unique contracts, tutorial step 1');

    // tutorial: look -> walk to pier -> shoot
    await ev(() => { __dh.W.yaw += 1.5; __dh.step(0.05); __dh.W.yaw -= 1.4; __dh.step(0.05); });
    await step(3); assert.strictEqual(await ev(() => __dh.W.tut), 1, 'looking around advances the tutorial');
    await ev(() => { const W = __dh.W, P = __dh.Land.PIER; W.x = P.x - P.dx * 4; W.z = P.z - P.dz * 4; W.fy = __dh.Land.surfaceAt(W.x, W.z); __dh.step(0.05); });
    await step(3); assert.strictEqual(await ev(() => __dh.W.tut), 2, 'reaching the pier advances the tutorial');
    console.log('ok  tutorial: look -> pier');

    // pier is walkable, cabin is solid
    const pier = await ev(() => { const W = __dh.W, P = __dh.Land.PIER; W.x = P.x - P.dx * 3; W.z = P.z - P.dz * 3; W.fy = __dh.Land.surfaceAt(W.x, W.z); W.yaw = Math.atan2(-P.dx, -P.dz); W.keys.KeyW = true; for (let i = 0; i < 100; i++) __dh.step(0.05); W.keys.KeyW = false; return __dh.Land.onPier(W.x, W.z); });
    assert(pier, 'player should be able to walk onto the pier');
    const cabin = await ev(() => { const W = __dh.W, C = __dh.Land.CAB; W.x = C.x - C.w / 2 - 3; W.z = C.z; W.fy = __dh.Land.surfaceAt(W.x, W.z); W.yaw = -Math.PI / 2; W.keys.KeyW = true; for (let i = 0; i < 80; i++) __dh.step(0.05); W.keys.KeyW = false; return { x: W.x, wall: C.x - C.w / 2 }; });
    assert(cabin.x < cabin.wall, 'cabin wall must block the player (x ' + cabin.x.toFixed(2) + ' vs wall ' + cabin.wall.toFixed(2) + ')');
    console.log('ok  pier walkable, cabin solid');

    // shooting, xp, tutorial finish
    await ev(() => { const W = __dh.W, S = __dh.Land.SPAWN; W.x = S.x; W.z = S.z; W.fy = __dh.Land.surfaceAt(W.x, W.z); });
    const st = await ev(AIM_AND_SHOOT);
    const shot = await ev(() => ({ score: __dh.W.score, xp: __dh.save().xp, bag: __dh.W.pbag, tut: __dh.W.tut }));
    assert(['fall', 'down'].includes(st), 'duck should be hit, state ' + st);
    assert(shot.score > 0 && shot.xp > 0 && shot.bag === 1 && shot.tut === 3, 'hit awards score, xp, quota progress: ' + JSON.stringify(shot));
    console.log('ok  hitscan shot: score ' + shot.score + ', xp ' + shot.xp);

    // abilities
    await ev(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC' })); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' })); });
    const ab = await ev(() => ({ call: __dh.W.callT, sniff: __dh.W.sniffT }));
    assert(ab.call > 0 && ab.sniff > 0, 'duck call and sniff should activate');
    console.log('ok  duck call + dog sniff');

    // shop
    await ev(() => { __dh.save().coins = 5000; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB' })); });
    assert(await ev(() => document.getElementById('shop').classList.contains('show')), 'workshop opens on B');
    await ev(() => document.querySelector('#shop button[data-up="0"]').click());
    assert.strictEqual(await ev(() => __dh.save().up.ammo), 1, 'buying the magazine upgrade');
    await ev(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB' })));
    console.log('ok  workshop purchase persists in save');

    // golden duck + storm boss
    await ev(() => { __dh.W.goldT = 0; for (let i = 0; i < 5; i++) __dh.step(0.05); });
    assert(await ev(() => !!__dh.W.gold), 'golden duck spawns');
    await ev(() => { __dh.W.themeI = 2; __dh.W.bossT = 0; for (let i = 0; i < 30; i++) __dh.step(0.1); });
    assert(await ev(() => !!__dh.W.boss), 'boss spawns in the storm');
    const hp = await ev(() => { const W = __dh.W, out = []; for (let k = 0; k < 7 && W.boss; k++) { const d = W.boss; W.ammo = 3; W.reload = 0; const dx = d.x - W.x, dy = d.y - (W.fy + 1.7), dz = d.z - W.z; W.yaw = Math.atan2(-dx, -dz); W.pitch = Math.atan2(dy, Math.hypot(dx, dz)); __dh.step(0.001); __dh.wShoot(); out.push(d.hp); for (let i = 0; i < 4; i++) __dh.step(0.02); } for (let i = 0; i < 60; i++) __dh.step(0.05); return { out, alive: !!W.boss }; });
    assert(!hp.alive && hp.out.includes(0), 'boss dies after 6 hits: ' + JSON.stringify(hp));
    console.log('ok  golden duck + Thunder Mallard boss fight');

    // expedition: all quotas -> S, play again resets
    await ev(() => { document.getElementById('wend').classList.remove('show'); __dh.W.end = false; });
    await ev(() => { const W = __dh.W; W.themeI = 0; W.themeT = 0; W.qmet = 0; W.pbag = 0; W.quota = 2; });
    for (let k = 0; k < 6; k++) await ev(() => { const W = __dh.W; W.pbag = W.quota; W.themeT = 59.95; for (let i = 0; i < 4; i++) __dh.step(0.05); });
    assert(await ev(() => __dh.W.end), 'expedition ends after the last phase');
    assert.strictEqual(await ev(() => document.querySelector('#wend .e-g').textContent), 'S', 'all quotas met gives grade S');
    await ev(() => document.querySelector('#wend button[data-act="again"]').click());
    const again = await ev(() => ({ end: __dh.W.end, phase: __dh.W.themeI, score: __dh.W.score }));
    assert.deepStrictEqual(again, { end: false, phase: 0, score: 0 });
    console.log('ok  expedition: 6 quotas -> grade S, play again resets');

    // leave
    await ev(() => __dh.exitWalk()); await step(5);
    assert.strictEqual(await ev(() => __dh.G.mode), 'title');
    assert.deepStrictEqual(errors, [], 'console/page errors:\n' + errors.join('\n'));
    console.log('ok  exit to title, no console errors');
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL world:', e.message); process.exit(1); });
