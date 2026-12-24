// UI checks with real pointer events; writes screenshots to the folder given as argv[2].
const { chromium } = require('playwright');
const path = require('path');
const checks = [];
const check = (name, ok, detail) => { checks.push([name, !!ok, detail]); };
(async () => {
  const out = process.argv[2] || '.';
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = []; p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.text()); }); p.on('pageerror', e => logs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await p.click('#startBtn'); await p.waitForTimeout(600);
  const names = await p.evaluate(() => window.__ms.PRESETS.map(x => x.name));
  for (let i = 0; i < names.length; i++) {
    await p.click('#presetList button:nth-child(' + (i + 1) + ')'); await p.waitForTimeout(2500);
    await p.screenshot({ path: out + '/preset-' + i + '.png' });
  }
  // Build: empty bench, drag a 24T gear, then a second gear near it -> should mesh
  p.on('dialog', d => d.accept());
  await p.click('#newBtn'); await p.waitForTimeout(200);
  const benchBox = await p.locator('#bench').boundingBox();
  const cx = benchBox.x + benchBox.width / 2, cy = benchBox.y + benchBox.height / 2;
  const dragFromTray = async (idx, x, y) => {
    const it = p.locator('.tray-item').nth(idx); const bb = await it.boundingBox();
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down();
    await p.mouse.move(x, y, { steps: 12 }); await p.mouse.up(); await p.waitForTimeout(150);
  };
  await dragFromTray(0, cx, cy);                 // gear 24T at centre (zoom 1)
  await dragFromTray(1, cx, cy);                 // motor onto its axle
  await dragFromTray(0, cx + 100, cy + 8);       // second 24T: mesh distance 96 -> snaps
  const st = await p.evaluate(() => { const a = window.__ms.app, c = a.comp; return { parts: a.model.parts.map(q => q.type + '@' + q.x + ',' + q.y), meshes: c.geo.meshes.length, groups: c.geo.groups.length }; });
  check('mesh snap from tray', st.meshes === 1 && st.groups === 1 && Math.abs(Math.hypot(95.69, 7.66) - 96) < 0.02, JSON.stringify(st));
  // refused drop: a gear overlapping the first
  await dragFromTray(0, cx + 30, cy + 30);
  const n2 = await p.evaluate(() => window.__ms.app.model.parts.length);
  check('overlapping drop refused', n2 === 3, n2 + ' parts');
  // compound: drop a gear on the second gear's centre
  await dragFromTray(0, cx + 96 + 2, cy);
  const st2 = await p.evaluate(() => window.__ms.app.model.parts.map(q => q.type + '@' + q.x + ',' + q.y + ' L' + q.layer));
  check('drop on centre makes compound', st2.length === 4 && st2[3].endsWith('L1') && st2[3].startsWith('gear@95.69,7.66'), JSON.stringify(st2));
  await p.waitForTimeout(800);
  await p.screenshot({ path: out + '/built.png' });
  // Play: grab the second gear and hold it
  await p.keyboard.press('p');
  await p.mouse.move(cx + 96 + 40, cy); await p.mouse.down(); await p.waitForTimeout(1000);
  const held = await p.evaluate(() => window.__ms.app.live.om.get('p3'));
  await p.screenshot({ path: out + '/grab.png' });
  await p.mouse.up(); await p.waitForTimeout(500);
  const free = await p.evaluate(() => window.__ms.app.live.om.get('p3'));
  check('grab slows, release recovers', Math.abs(held) < 0.7 * Math.abs(free) && Math.abs(held) > 0.05, 'held ' + held.toFixed(2) + ' released ' + free.toFixed(2));
  // undo / redo
  await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
  const nU = await p.evaluate(() => window.__ms.app.model.parts.length);
  await p.keyboard.press('Control+Shift+z'); await p.waitForTimeout(100);
  const nR = await p.evaluate(() => window.__ms.app.model.parts.length);
  check('undo/redo', nU === 3 && nR === 4, 'undo ' + nU + ' redo ' + nR);
  // select and inspector
  await p.keyboard.press('b'); await p.mouse.click(cx - 40, cy); await p.waitForTimeout(300);
  await p.screenshot({ path: out + '/inspector.png' });
  // inspector: keyboard on a slider keeps focus and changes the part (review finding 1)
  await p.evaluate(() => { window.__ms.app.sel = 'p4'; renderInspector(); });   // the back gear of the compound
  const rng = p.locator('#inspector input[type=range]').first(); await rng.focus();
  const t0 = await p.evaluate(() => window.__ms.app.model.parts.find(q => q.id === 'p4').teeth);
  for (let i = 0; i < 3; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(60); }
  const fo = await p.evaluate(() => { const q = window.__ms.app.model.parts.find(q => q.id === 'p4'); return { teeth: q.teeth, focus: document.activeElement.type, x: q.x }; });
  check('inspector slider keeps focus', fo.focus === 'range' && fo.x === 95.69 && fo.teeth === t0 + 3, JSON.stringify(fo) + ' from ' + t0);
  // hostile and broken files are refused without changing the bench
  const before = await p.evaluate(() => JSON.stringify(window.__ms.app.model));
  const bad = [
    { format: 'mechanism-synth', version: 1, parts: [{ type: 'gear', id: '<img src=x onerror=alert(1)>', x: 0, y: 0 }] },
    'not json',
    { format: 'mechanism-synth', version: 1, parts: [{ type: 'gear', id: 'g1', x: 0, y: 0, teeth: 1e9 }, { type: 'res', id: 'r1', x: 300, y: 0, shape: 'x', pitch: '<b>' }], master: { housing: 'nope' } },
  ];
  const r = await p.evaluate(list => list.map(j => window.__ms.app && loadMachineText(typeof j === 'string' ? j : JSON.stringify(j), true)), bad);
  const after = await p.evaluate(() => ({ m: window.__ms.app.model, imgs: document.querySelectorAll('#inspector img, #presetList img').length }));
  const g = after.m.parts.find(q => q.id === 'g1'), rr = after.m.parts.find(q => q.id === 'r1');
  check('bad files refused or clamped', r[0] === false && r[1] === false && r[2] === true && g.teeth === 72 && rr.shape === 'bell' && rr.pitch === 880 && after.m.master.housing === 'open' && after.imgs === 0,
    'results ' + JSON.stringify(r) + ', teeth ' + (g && g.teeth) + ', shape ' + (rr && rr.shape) + ', pitch ' + (rr && rr.pitch));
  check('no console errors', logs.length === 0, logs.join(' | ') || 'clean');
  console.log(checks.map(([n, ok, d]) => (ok ? 'PASS ' : 'FAIL ') + n + ': ' + d).join('\n'));
  await b.close();
  process.exit(checks.every(c => c[1]) ? 0 : 1);
})();
