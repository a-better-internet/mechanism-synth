// UI checks with real pointer events; writes screenshots to the folder given as argv[2].
const { chromium } = require('playwright');
const path = require('path');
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
  console.log('after build', JSON.stringify(st));
  // refused drop: a gear overlapping the first
  await dragFromTray(0, cx + 30, cy + 30);
  const n2 = await p.evaluate(() => window.__ms.app.model.parts.length);
  console.log('parts after refused drop', n2, '(expect 3)');
  // compound: drop a gear on the second gear's centre
  await dragFromTray(0, cx + 96 + 2, cy);
  const st2 = await p.evaluate(() => window.__ms.app.model.parts.map(q => q.type + '@' + q.x + ',' + q.y + ' L' + q.layer));
  console.log('compound', JSON.stringify(st2));
  await p.waitForTimeout(800);
  await p.screenshot({ path: out + '/built.png' });
  // Play: grab the second gear and hold it
  await p.keyboard.press('p');
  await p.mouse.move(cx + 96 + 40, cy); await p.mouse.down(); await p.waitForTimeout(1000);
  const held = await p.evaluate(() => window.__ms.app.live.om.get('p3'));
  await p.screenshot({ path: out + '/grab.png' });
  await p.mouse.up(); await p.waitForTimeout(500);
  const free = await p.evaluate(() => window.__ms.app.live.om.get('p3'));
  console.log('omega held', held && held.toFixed(2), 'released', free && free.toFixed(2));
  // undo / redo
  await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
  const nU = await p.evaluate(() => window.__ms.app.model.parts.length);
  await p.keyboard.press('Control+Shift+z'); await p.waitForTimeout(100);
  const nR = await p.evaluate(() => window.__ms.app.model.parts.length);
  console.log('undo ->', nU, 'redo ->', nR);
  // select and inspector
  await p.keyboard.press('b'); await p.mouse.click(cx - 40, cy); await p.waitForTimeout(300);
  await p.screenshot({ path: out + '/inspector.png' });
  console.log('console:', logs.join(' | ') || 'clean');
  await b.close();
})();
