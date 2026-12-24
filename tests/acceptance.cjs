// Acceptance tests for SPEC.md section 5. Run: node tests/acceptance.cjs [--only AC3,AC6] [--realtime]
// Uses the pre-installed Playwright Chromium and the window.__ms test hook (D28).
const { chromium } = require('playwright');
const path = require('path');

const args = process.argv.slice(2);
const only = (args.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const realtime = args.includes('--realtime');

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = [], requests = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => logs.push('pageerror: ' + e.message));
  page.on('request', r => requests.push(r.url()));
  const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
  await page.goto(url);
  await page.waitForTimeout(300);

  const results = [];
  const run = async (name, fn) => {
    if (only.length && !only.includes(name)) return;
    try { const r = await fn(); results.push([name, r.pass, r.detail]); }
    catch (e) { results.push([name, false, 'ERROR ' + e.message]); }
  };
  const ev = (fn, arg) => page.evaluate(fn, arg);

  await run('AC1', async () => {
    await page.click('#startBtn');
    await page.waitForTimeout(800);
    const status = await page.textContent('#status');
    const n = await ev(() => window.__ms.PRESETS.length);
    for (let i = 0; i < n; i++) {
      await page.click('#presetList button:nth-child(' + (i + 1) + ')');
      await page.waitForTimeout(3000);
    }
    return { pass: status.includes('worklet') && logs.length === 0, detail: status + '; console: ' + (logs.join(' | ') || 'clean') };
  });

  await run('AC2', async () => {
    const src = require('fs').readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    const bad = ['fetch(', 'XMLHttpRequest', 'decodeAudioData', 'data:audio', '.wav"', '.mp3', '.ogg'].filter(s => src.includes(s));
    const ext = requests.filter(u => !u.startsWith('file://') && !u.startsWith('blob:') && !u.startsWith('data:'));
    return { pass: !bad.length && !ext.length, detail: 'requests: ' + requests.length + ', external: ' + ext.length + ', banned: ' + (bad.join(',') || 'none') };
  });

  await run('AC3', () => ev(() => {
    const M = window.__ms, j = JSON.parse(M.PRESETS[0].json); j.macros.wear = 0;
    const r = M.renderOffline(j, 10, [], { silent: true });
    const s2 = r.sources.indexOf('pin:p2'), s3 = r.sources.indexOf('pin:p3');
    const t2 = r.events.filter(e => e.s === s2 && e.k === 'pin').map(e => e.t), t3 = r.events.filter(e => e.s === s3 && e.k === 'pin').map(e => e.t);
    const ioi = t => { const x = t.filter(v => v > 0.5); const d = x.slice(1).map((v, i) => v - x[i]); const m = d.reduce((a, b) => a + b, 0) / d.length; return Math.max(...d.map(v => Math.abs(v - m))) * 1000; };
    const dev = Math.max(ioi(t2), ioi(t3));
    const ok = Math.abs(t2.length - 30) <= 1 && Math.abs(t3.length - 20) <= 1 && dev < 0.1;
    return { pass: ok, detail: `12T pins ${t2.length}, 18T pins ${t3.length} (ratio ${(t2.length / t3.length).toFixed(3)}), max IOI deviation ${dev.toFixed(4)} ms` };
  }));

  await run('AC4', () => ev(() => {
    const M = window.__ms, mk = (parts) => { const m = M.newModel(); m.parts = parts.map((p, i) => Object.assign(M.makePart(p[0], p[1], p[2], p[3] || {}), { id: 'p' + (i + 1) })); return m; };
    const a = M.analyze(mk([['gear', 0, 0, { teeth: 12 }], ['gear', 60, 0, { teeth: 18 }]]));
    const over = M.analyze(mk([['gear', 0, 0, { teeth: 12 }], ['gear', 50, 0, { teeth: 18 }]]));
    const h = 48 * Math.sqrt(3) / 2;
    const tri = M.analyze(mk([['gear', 0, 0, { teeth: 12 }], ['gear', 48, 0, { teeth: 12 }], ['gear', 24, h, { teeth: 12 }]]));
    const cmp = M.analyze(mk([['gear', 0, 0, { teeth: 12 }], ['gear', 60, 0, { teeth: 18 }], ['gear', 60, 0, { teeth: 30, layer: 1 }]]));
    // UI snap: drag an 18T near a 12T
    window.__ms.app.model = mk([['gear', 0, 0, { teeth: 12 }]]);
    const proto = M.makePart('gear', 0, 0, { teeth: 18 }); proto.id = '__g';
    const s = snapFor([proto], { x: 66, y: 9 }, new Set());
    const d = Math.hypot(s.x, s.y);
    const sameW = cmp.ok && cmp.k[1] === cmp.k[cmp.axles.findIndex(x => x.rotors.length === 2)];
    // teeth interleave on a freshly loaded preset (D6): tooth phases at the contact line differ by half a tooth
    const r0 = M.renderOffline(M.PRESETS[0].json, 0.001, [], { silent: true }).final.ang;
    const fr = x => x - Math.floor(x);
    const ph = fr((0 - r0.p2) * 12 / (2 * Math.PI) + (Math.PI - r0.p3) * 18 / (2 * Math.PI));
    const inter = Math.abs(ph - 0.5) < 0.02;
    const ok = inter && a.ok && a.meshes.length === 1 && !over.ok && !tri.ok && cmp.ok && cmp.axles.length === 2 && sameW && Math.abs(d - 60) <= 0.01 && s.mode === 'mesh';
    window.__ms.app.model = M.parseMachine(M.PRESETS[0].json).model;
    return { pass: ok, detail: `teeth interleaved on load: ${inter} (phase ${ph.toFixed(3)}); mesh ${a.meshes.length}; overlap refused: ${!over.ok} (${over.reason}); triangle refused: ${!tri.ok} (${tri.reason}); compound axles ${cmp.axles && cmp.axles.length}; snap distance ${d.toFixed(3)} (${s.mode})` };
  }));

  await run('AC5', () => ev(() => {
    const M = window.__ms, m = M.newModel(); m.friction = 0;
    m.parts = [Object.assign(M.makePart('motor', 0, 0, { mode: 'torque', torque: 0.1 }), { id: 'p1' }),
      Object.assign(M.makePart('gear', 0, 0, { teeth: 12 }), { id: 'p2' }), Object.assign(M.makePart('gear', 168, 0, { teeth: 72 }), { id: 'p3' })];
    const r = M.renderOffline(M.serializeMachine(m), 0.4, [], { silent: true, trace: true });
    const a = r.trace.find(x => x.t >= 0.1), b = r.trace.find(x => x.t >= 0.3);
    const alpha = (b.om.p2 - a.om.p2) / (b.t - a.t);
    const I12 = M.rotorInertia(m.parts[1]), I72 = M.rotorInertia(m.parts[2]);
    const expect = 1e-4 / (I12 + M.CFG.MOTOR_I + I72 * (12 / 72) ** 2);
    const err = Math.abs(alpha / expect - 1);
    return { pass: err < 0.01, detail: `alpha ${alpha.toFixed(3)} rad/s^2, expected ${expect.toFixed(3)} (error ${(err * 100).toFixed(3)}%; without reflection would be ${(1e-4 / (I12 + M.CFG.MOTOR_I + I72)).toFixed(3)})` };
  }));

  await run('AC6', () => ev(() => {
    const M = window.__ms, r = M.renderOffline(M.PRESETS[2].json, 150, [], { silent: true, trace: true, traceDt: 0.5 });
    const es = r.sources.indexOf('esc:p6');
    const ticks = r.events.filter(e => e.s === es && (e.k === 'tick' || e.k === 'tock'));
    const last = ticks[ticks.length - 1].t, T = last;
    const iv = ticks.slice(1).map((e, i) => e.t - ticks[i].t);
    const set = 0.5, early = iv.filter((v, i) => ticks[i + 1].t < 0.8 * T);
    const maxDev = Math.max(...early.map(v => Math.abs(v / set - 1)));
    const lvl = (a, b) => { const x = ticks.filter(e => e.t >= a && e.t < b).map(e => e.l); return x.reduce((p, q) => p + q, 0) / Math.max(1, x.length); };
    const drop = 20 * Math.log10(lvl(0, 10) / lvl(0.88 * T, 0.92 * T));
    const after = r.events.filter(e => e.t > last + 0.01 && e.t < last + 5 && (e.k === 'tick' || e.k === 'tock' || e.k === 'mesh')).length;
    const endState = r.trace[r.trace.length - 1];
    const atRest = endState.om.p2 === 0;
    const ok = maxDev < 0.01 && drop >= 6 && T >= 60 && T <= 120 && after === 0 && atRest;
    return { pass: ok, detail: `ticks ${ticks.length}, run ${T.toFixed(1)} s, max beat deviation (first 80%) ${(maxDev * 100).toFixed(2)}%, level drop at 90% ${drop.toFixed(1)} dB, events in 5 s after stop ${after}, train at rest ${atRest}` };
  }));

  await run('AC7', () => ev(() => {
    const M = window.__ms, r = M.renderOffline(M.PRESETS[1].json, 120, [], { silent: true });
    const es = r.sources.indexOf('esc:p6');
    const t = r.events.filter(e => e.s === es && (e.k === 'tick' || e.k === 'tock')).map(e => e.t);
    const iv = t.slice(1).map((v, i) => v - t[i]);
    const first = iv.slice(2, 12).reduce((a, b) => a + b, 0) / 10, end = iv.slice(-6, -1).reduce((a, b) => a + b, 0) / 5;
    return { pass: end / first >= 1.2, detail: `run ${t[t.length - 1].toFixed(1)} s, beats ${t.length}, first interval ${(first * 1000).toFixed(1)} ms, near end ${(end * 1000).toFixed(1)} ms (x${(end / first).toFixed(2)})` };
  }));

  await run('AC8', () => ev(() => {
    const M = window.__ms, j = JSON.parse(M.PRESETS[1].json); j.state = { angles: {}, omegas: {}, wind: { p1: 0 }, pend: {} };
    const acts = [];
    for (let i = 0; i < 24; i++) acts.push({ t: 0.1 + i * 0.01, type: 'wind', part: 'p1', delta: -Math.PI * 2 / 24 });   // one full turn
    for (let i = 0; i < 20; i++) acts.push({ t: 1 + i * 0.01, type: 'wind', part: 'p1', delta: -Math.PI * 2 / 12 });     // 1.67 more turns: just past capacity 2.5
    const r = M.renderOffline(j, 2, acts, { silent: true, trace: true, traceDt: 0.002 });
    const winds = r.events.filter(e => e.k === 'wind'), slips = r.events.filter(e => e.k === 'slip');
    const firstTurn = winds.filter(e => e.t < 0.9).length;
    const W = 2.5 * Math.PI * 2, ts = slips.length ? slips[0].t - 0.003 : 0, after = (r.trace.find(x => x.t >= ts + 0.004) || r.trace[0]).wind.p1 / W;
    return { pass: firstTurn === 12 && slips.length === 1 && after > 0.84 && after <= 0.86, detail: `clicks in one turn ${firstTurn}, slips ${slips.length}, wind after slip ${(after * 100).toFixed(1)}%` };
  }));

  await run('AC9', () => ev(() => {
    const M = window.__ms, j = JSON.parse(M.PRESETS[0].json); j.macros.wear = 0;
    j.parts = j.parts.filter(p => p.type !== 'res'); j.parts.find(p => p.id === 'p1').mode = 'off';
    for (const p of j.parts) if (p.type === 'gear') p.pins = 0;
    const w = 400 * 2 * Math.PI / 12;
    const r = M.renderOffline(j, 6, [{ t: 0.05, type: 'setOmega', part: 'p2', omega: w }], { trace: true, traceDt: 0.02 });
    const sr = r.sr, L = r.left, R = r.right;
    const rateAt = t => { const x = r.trace[Math.min(r.trace.length - 1, Math.round(t / 0.02))]; return Math.abs(x.om.p2) * 12 / (2 * Math.PI); };
    let worst = 0, stopT = 6;
    for (const x of r.trace) if (x.t > 0.1 && x.om.p2 === 0) { stopT = x.t; break; }
    const rms = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += L[i] * L[i] + R[i] * R[i]; return Math.sqrt(s / (2 * (b - a))); };
    let prev = null;
    for (let t = 0.2; t < stopT - 0.1; t += 0.02) {
      const rt = rateAt(t); if (rt < 10 || rt > 100) { prev = null; continue; }
      const v = rms(Math.round(t * sr), Math.round((t + 0.1) * sr)), db = 20 * Math.log10(v + 1e-12);
      if (prev !== null) worst = Math.max(worst, Math.abs(db - prev)); prev = db;
    }
    // pitch by autocorrelation in a window above 60/s
    let pitchErr = null;
    for (let t = 0.3; t < stopT; t += 0.05) {
      const rt = rateAt(t); if (rt > 60 && rt < 300) {
        const n = 4096, s0 = Math.round(t * sr), x = L.subarray(s0, s0 + n);
        const lagLo = Math.floor(sr / (rt * 1.5)), lagHi = Math.ceil(sr / (rt * 0.6));
        let best = 0, bl = 0;
        for (let lag = lagLo; lag <= lagHi; lag++) { let c = 0; for (let i = 0; i < n - lag; i++) c += x[i] * x[i + lag]; if (c > best) { best = c; bl = lag; } }
        const rMid = rateAt(t + n / sr / 2);
        pitchErr = Math.abs(sr / bl / rMid - 1); break;
      }
    }
    const ms = r.sources.indexOf('mesh:p2:p3');
    const mesh = r.events.filter(e => e.s === ms && e.k === 'mesh').length;
    const travel = r.trace.reduce((s, x, i) => i ? s + Math.abs(x.om.p2) * 0.02 : s, 0) * 12 / (2 * Math.PI);
    const ok = worst <= 3 && pitchErr !== null && pitchErr < 0.03 && Math.abs(mesh - travel) / travel < 0.02;
    return { pass: ok, detail: `coast to stop ${stopT.toFixed(2)} s; worst 20 ms step of 100 ms RMS while 10-100/s: ${worst.toFixed(2)} dB; pitch error above 60/s ${(pitchErr * 100).toFixed(2)}%; mesh events ${mesh} vs teeth travelled ${travel.toFixed(0)}` };
  }));

  await run('AC10', () => ev(() => {
    const M = window.__ms, j = JSON.parse(M.PRESETS[0].json);
    const r = M.renderOffline(j, 6, [{ t: 2, type: 'grab', part: 'p3', angle: 0 }, { t: 4, type: 'grabEnd', vel: 0 }], { silent: true, trace: true });
    const at = t => r.trace.find(x => x.t >= t);
    const w0 = at(1.9).om.p2, wg = at(3.9).om.p2, wr = at(5).om.p2;
    const ss = r.sources.indexOf('strain:p1');
    const creaks = r.events.filter(e => e.s === ss && e.k === 'creak' && e.t > 2 && e.t < 4.1).length;
    const drop = 1 - wg / w0, rec = Math.abs(wr / w0 - 1);
    const recT = (r.trace.find(x => x.t > 4 && Math.abs(x.om.p2 / w0 - 1) < 0.05) || { t: 99 }).t - 4;
    return { pass: drop >= 0.3 && creaks > 0 && recT < 1, detail: `speed ${w0.toFixed(2)} -> ${wg.toFixed(2)} rad/s held (drop ${(drop * 100).toFixed(0)}%), creaks ${creaks}, back within 5% after ${recT.toFixed(2)} s` };
  }));

  await run('AC11', () => ev(() => {
    const M = window.__ms, j = JSON.parse(M.PRESETS[0].json);
    j.parts.push(Object.assign(M.makePart('brake', 0, 0, { amount: 1, max: 0.5 }), { id: 'p9' }));
    const acts = []; for (let i = 0; i <= 50; i++) acts.push({ t: 0.5 + i * 0.1, type: 'macro', v: { brake: i / 50 } });
    acts.push({ t: 7, type: 'macro', v: { brake: 0.3 } });
    const r = M.renderOffline(j, 8, acts, { silent: true, trace: true });
    const ss = r.sources.indexOf('strain:p1');
    const firstCreak = r.events.find(e => e.s === ss && e.k === 'creak');
    const rhoAt = firstCreak ? r.trace.find(x => x.t >= firstCreak.t - 0.003 - 0.01).groups[0].rho : null;
    const st = r.trace.find(x => x.t >= 6.5), g = st.groups[0];
    const resumed = r.trace.find(x => x.t > 7 && x.om.p2 !== 0);
    const ok = firstCreak && rhoAt >= 0.69 && g.stalled && st.om.p2 === 0 && resumed && resumed.t - 7 < 0.5;
    return { pass: !!ok, detail: `first creak at ${firstCreak ? firstCreak.t.toFixed(2) : '-'} s (rho ${rhoAt && rhoAt.toFixed(2)}), at 6.5 s omega ${st.om.p2} stalled ${g.stalled}, resumes ${resumed ? (resumed.t - 7).toFixed(3) + ' s' : 'never'} after brake 0.3` };
  }));

  await run('AC12', () => ev(() => {
    const M = window.__ms, m = M.newModel();
    m.parts = [Object.assign(M.makePart('motor', 0, 0, { rpm: 30 }), { id: 'p1' }), Object.assign(M.makePart('gear', 0, 0, { teeth: 20 }), { id: 'p2' }),
      Object.assign(M.makePart('ratchet', 0, 0, { teeth: 16, layer: 1 }), { id: 'p3' })];
    const acts = [{ t: 2, type: 'grab', part: 'p2', angle: 0 }];
    for (let i = 1; i <= 40; i++) acts.push({ t: 2 + i * 0.025, type: 'grabMove', angle: -i * 0.2 });
    acts.push({ t: 3.1, type: 'grabEnd', vel: -20 });
    const r = M.renderOffline(M.serializeMachine(m), 4, acts, { silent: true, trace: true, traceDt: 0.002 });
    const minW = Math.min(...r.trace.map(x => x.om.p3));
    const travel = r.final.ang.p3 - 0;   // started at angle 0
    const rs = r.sources.indexOf('rat:p3');
    const clicks = r.events.filter(e => e.s === rs).length, expect = Math.floor(travel * 16 / (2 * Math.PI));
    const b = M.renderOffline(M.PRESETS[4].json, 10, [], { silent: true });
    const cs = b.sources.indexOf('cam:p7'), drops = b.events.filter(e => e.s === cs).length;
    const revs = Math.abs(b.final.ang.p7) / (2 * Math.PI);
    const tgt = b.comp.eng.sources[cs].bank;
    const ok = minW >= 0 && Math.abs(clicks - expect) <= 1 && Math.abs(drops - Math.floor(revs)) <= 1 && tgt === 'res:p8';
    return { pass: ok, detail: `ratchet min omega under reverse grab ${minW.toFixed(4)}, clicks ${clicks} vs teeth crossed ${expect}; cam drops ${drops} vs revolutions ${revs.toFixed(2)}, target ${tgt}` };
  }));

  await run('AC13', () => ev(() => {
    const M = window.__ms, j0 = JSON.parse(M.PRESETS[0].json); j0.macros.wear = 1;
    const a = M.renderOffline(j0, 10, [], { silent: true }), b = M.renderOffline(j0, 10, [], { silent: true });
    const s2 = a.sources.indexOf('pin:p2');
    const t = a.events.filter(e => e.s === s2 && e.k === 'pin' && e.t > 0.5).map(e => e.t);
    const d = t.slice(1).map((v, i) => v - t[i]), m = d.reduce((p, q) => p + q, 0) / d.length;
    const sd = Math.sqrt(d.reduce((p, q) => p + (q - m) ** 2, 0) / d.length) * 1000;
    const rattles = a.events.filter(e => e.k === 'rattle').length;
    const same = JSON.stringify(a.events) === JSON.stringify(b.events);
    return { pass: sd >= 0.5 && sd <= 2 && rattles > 0 && same, detail: `pin IOI std at Wear 1: ${sd.toFixed(3)} ms, rattles ${rattles}, identical logs on rerun: ${same}` };
  }));

  await run('AC14', () => ev(() => {
    const M = window.__ms; const out = [];
    let ok = true;
    for (const p of M.PRESETS) {
      const s1 = M.roundTrip(p.json), s2 = M.roundTrip(s1);
      const a = M.renderOffline(p.json, 5, [], { silent: true }), b = M.renderOffline(s2, 5, [], { silent: true });
      const same = s1 === s2 && JSON.stringify(a.events) === JSON.stringify(b.events);
      // also mid-run state: save at 3 s and reload
      const st = M.renderOffline(p.json, 3, [], { silent: true }).final;
      const mdl = M.parseMachine(p.json).model, saved = M.serializeMachine(mdl, st), again = M.roundTrip(saved);
      const c1 = M.renderOffline(saved, 2, [], { silent: true }), c2 = M.renderOffline(again, 2, [], { silent: true });
      const sameRun = JSON.stringify(c1.events) === JSON.stringify(c2.events);
      ok = ok && same && saved === again && sameRun; out.push(p.name + (same && saved === again && sameRun ? ' ok' : ' MISMATCH'));
    }
    return { pass: ok, detail: out.join('; ') };
  }));

  await run('AC16', () => ev(() => {
    const M = window.__ms; const r = M.renderOffline(M.PRESETS[3].json, 10, []);
    let rms = 0; for (let i = 0; i < r.left.length; i++) rms += r.left[i] * r.left[i]; rms = Math.sqrt(rms / r.left.length);
    return { pass: r.ms < 2500, detail: `10 s of Factory Line rendered in ${r.ms.toFixed(0)} ms (${(10000 / r.ms).toFixed(1)}x real time), RMS ${(20 * Math.log10(rms)).toFixed(1)} dBFS, pre-limiter peak ${r.preMax.toFixed(2)}` };
  }));

  await run('AC17', () => ev(() => {
    const M = window.__ms, lib = M.ENGINE_FACTORY(); const rng = lib.mulberry32(42);
    const mats = ['brass', 'steel', 'iron', 'wood', 'plastic'];
    let fails = 0, worstW = 0, built = 0; const notes = [];
    for (let n = 0; n < 20; n++) {
      const m = M.newModel(); m.seed = n + 1; let id = 1, x = 0, prevT = 0, y = 0, ang = 0;
      const add = (t, px, py, o) => { const p = Object.assign(M.makePart(t, px, py, o || {}), { id: 'p' + (id++) }); m.parts.push(p); return p; };
      const drive = rng() < 0.5 ? add('motor', 0, 0, { rpm: 20 + rng() * 400, cap: 0.05 + rng() * 2, mode: rng() < 0.8 ? 'speed' : 'torque', torque: rng() }) : add('spring', 0, 0, { turns: 2 + rng() * 4, strength: rng() * 10 });
      if (rng() < 0.4) add('brake', 0, 0, { max: rng() * 3 });
      const count = 2 + Math.floor(rng() * 5);
      for (let i = 0; i < count; i++) {
        const t = 8 + Math.floor(rng() * 40);
        if (i) { const D = 2 * (t + prevT); ang += (rng() - 0.5) * 1.2; x += Math.cos(ang) * D; y += Math.sin(ang) * D; }
        add('gear', +x.toFixed(2), +y.toFixed(2), { teeth: t, pins: rng() < 0.3 ? 1 + Math.floor(rng() * 3) : 0, material: mats[Math.floor(rng() * 5)] });
        prevT = t;
      }
      if (rng() < 0.3) add('ratchet', 0, 0, { teeth: 12, layer: 1 });
      if (!M.analyze(m).ok) continue;
      built++;
      const acts = [];
      for (let k = 0; k < 6; k++) {
        const t = rng() * 4.5, g = m.parts.filter(p => p.type === 'gear');
        const pick = g[Math.floor(rng() * g.length)].id;
        const kind = rng();
        if (kind < 0.3) { acts.push({ t, type: 'grab', part: pick, angle: 0 }); acts.push({ t: t + 0.1, type: 'grabMove', angle: (rng() - 0.5) * 20 }); acts.push({ t: t + 0.3, type: 'grabEnd', vel: (rng() - 0.5) * 200 }); }
        else if (kind < 0.6) acts.push({ t, type: 'macro', v: { brake: rng(), drive: rng() * 2, wear: rng() } });
        else acts.push({ t, type: 'setOmega', part: pick, omega: (rng() - 0.5) * 2000 });
      }
      const r = M.renderOffline(M.serializeMachine(m), 5, acts, { trace: true, traceDt: 0.05 });
      let badAudio = 0; for (let i = 0; i < r.left.length; i++) { const a = r.left[i], b = r.right[i]; if (!(Math.abs(a) <= 1) || !(Math.abs(b) <= 1)) badAudio++; }
      for (const tr of r.trace) for (const k in tr.om) worstW = Math.max(worstW, Math.abs(tr.om[k]));
      if (badAudio || r.nanCount || r.nonFinite || !isFinite(r.preMax)) { fails++; notes.push('#' + n); }
    }
    return { pass: fails === 0 && built >= 15 && worstW <= 400.0001, detail: `${built} machines, ${fails} with non-finite or > 1.0 samples ${notes.join(',')}; max |omega| ${worstW.toFixed(1)} rad/s` };
  }));

  if (realtime) await run('AC15', async () => {
    await page.click('#presetList button:nth-child(4)');
    await page.waitForTimeout(1000);
    await page.click('#rec');
    await page.waitForTimeout(30000);
    await page.click('#rec');
    await page.waitForTimeout(800);
    return ev(async () => {
      const app = window.__ms.app, sr = app.lastWavRate, buf = new DataView(await app.lastWav.arrayBuffer());
      const tag = String.fromCharCode(buf.getUint8(0), buf.getUint8(1), buf.getUint8(2), buf.getUint8(3));
      const ch = buf.getUint16(22, true), bits = buf.getUint16(34, true), rate = buf.getUint32(24, true), bytes = buf.getUint32(40, true);
      const frames = bytes / 4, dur = frames / rate;
      let pk = 0, ss = 0; for (let i = 44; i < 44 + bytes; i += 2) { const v = buf.getInt16(i, true) / 32768; pk = Math.max(pk, Math.abs(v)); ss += v * v; }
      const rms = 20 * Math.log10(Math.sqrt(ss / (bytes / 2))), peak = 20 * Math.log10(pk);
      const ok = tag === 'RIFF' && ch === 2 && bits === 16 && rate === sr && Math.abs(dur - 30) <= 0.05 + 0.3 && rms > -40 && peak <= -0.9 && frames === app.lastWavFrames;
      return { pass: ok, detail: `${tag} ${ch} ch ${bits}-bit ${rate} Hz, ${dur.toFixed(3)} s (button-click timing), RMS ${rms.toFixed(1)} dBFS, peak ${peak.toFixed(2)} dBFS, frames match recorder ${frames === app.lastWavFrames}` };
    });
  });

  console.log('\n' + results.map(([n, p, d]) => (p ? 'PASS ' : 'FAIL ') + n.padEnd(5) + ' ' + d).join('\n'));
  console.log(`\n${results.filter(r => r[1]).length}/${results.length} passed`);
  await browser.close();
  process.exit(results.every(r => r[1]) ? 0 : 1);
})();
