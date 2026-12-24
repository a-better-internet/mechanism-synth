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

  // ---------- Batch 2 (SPEC section 11) ----------
  page.on('dialog', d => d.accept());
  const ensureStarted = async () => { if (!(await ev(() => !!window.__ms.app.audio))) { await page.click('#startBtn'); await page.waitForTimeout(600); } };
  const loadPreset = async i => { await ensureStarted(); await page.click('#presetList button:nth-child(' + (i + 1) + ')'); };

  await run('AC19', async () => {
    await ensureStarted();
    await loadPreset(0); await page.waitForTimeout(3500);
    const a = await ev(() => window.__ms.app.tempo);
    await ev(() => { window.__ms.app.model.pulse = 'pin:p3'; }); await page.waitForTimeout(400);
    const b = await ev(() => window.__ms.app.tempo);
    await ev(() => { window.__ms.app.model.pulse = 'auto'; });
    // hold the 18T: the train slows and the reading follows within 2 s
    await ev(() => engineSend({ type: 'grab', part: 'p3', angle: 0 })); await page.waitForTimeout(2000);
    const c = await ev(() => window.__ms.app.tempo);
    await ev(() => engineSend({ type: 'grabEnd', vel: 0 }));
    await loadPreset(2); await page.waitForTimeout(5000);
    const d = await ev(() => window.__ms.app.tempo);
    const ok = a.key === 'pin:p2' && Math.abs(a.bpm - 180) <= 0.5 && b.key === 'pin:p3' && Math.abs(b.bpm - 120) <= 0.5 && c.bpm !== null && c.bpm < 0.85 * a.bpm && d.key === 'esc:p6' && Math.abs(d.bpm - 120) <= 1;
    const f = x => x.key + ' ' + (x.bpm ? x.bpm.toFixed(2) : '-');
    return { pass: ok, detail: `Two Gears auto ${f(a)}; pinned 18T ${f(b)}; while held ${f(c)}; Mantel Clock ${f(d)}` };
  });

  await run('AC20', async () => {
    const r = await ev(() => {
      const M = window.__ms, load = j => M.parseMachine(j).model;
      const m = load(M.PRESETS[0].json), c = M.compile(m, {}), plan = M.tempoPlan(m, c, 'pin:p2');
      const r1 = plan.apply(m, 120), rpm = m.parts.find(p => p.id === 'p1').rpm;
      const o = M.renderOffline(M.serializeMachine(m), 10, [], { silent: true }), si = o.sources.indexOf('pin:p2');
      const pins = o.events.filter(e => e.s === si && e.k === 'pin').length;
      const m2 = load(M.PRESETS[2].json), p2 = M.tempoPlan(m2, M.compile(m2, {}), 'esc:p6'); p2.apply(m2, 90);
      const beat = m2.parts.find(p => p.id === 'p6').beat;
      // a spring-driven train with no escapement
      const m3 = M.newModel(); m3.parts = [Object.assign(M.makePart('spring', 0, 0), { id: 'p1' }), Object.assign(M.makePart('gear', 0, 0, { teeth: 24, pins: 1 }), { id: 'p2' })];
      const p3 = M.tempoPlan(m3, M.compile(m3, {}), 'pin:p2');
      const m4 = load(M.PRESETS[0].json), r4 = M.tempoPlan(m4, M.compile(m4, {}), 'pin:p2').apply(m4, 1000);
      // a clock train pin: the plan sets the escapement beat
      const m5 = load(M.PRESETS[2].json), pk = M.compile(m5, {}).eng.sources.find(s => s.kind === 'pin').key, p5 = M.tempoPlan(m5, M.compile(m5, {}), pk);
      return { rpm, r1, pins, beat, p3: p3.kind + ' (' + p3.reason + ')', r4, rpm4: m4.parts.find(p => p.id === 'p1').rpm, p5kind: p5.kind, p5bpm: p5.bpm };
    });
    // one Undo per change, live
    await loadPreset(0); await page.waitForTimeout(300);
    const u = await ev(() => { const a = window.__ms.app, n = a.undo.length; for (const b of [130, 140, 150]) setTempo('pin:p2', b); const n2 = a.undo.length, rpm = a.model.parts.find(p => p.id === 'p1').rpm; undo(); return { added: n2 - n, rpm, back: a.model.parts.find(p => p.id === 'p1').rpm }; });
    const ok = r.rpm === 120 && Math.abs(r.pins - 20) <= 1 && r.beat === 1.5 && r.p3.startsWith('none') && r.r4.clamped && r.rpm4 === 600 && Math.abs(r.r4.bpm - 600) < 1e-6 && r.p5kind === 'esc' && u.added === 1 && u.rpm === 150 && u.back === 180;
    return { pass: ok, detail: `120 BPM -> ${r.rpm} rpm, ${r.pins} pins in 10 s; Mantel 90 BPM -> beat ${r.beat}; spring train: ${r.p3}; 1000 BPM clamped ${r.r4.clamped} at ${r.rpm4} rpm (${r.r4.bpm.toFixed(0)} BPM); clock-train pin plan ${r.p5kind} (${r.p5bpm.toFixed(2)} BPM); live: ${u.added} undo entry for a 3-step drag, 150 BPM -> ${u.rpm} rpm, undo -> ${u.back}` };
  });

  await run('AC21', async () => {
    const r = await ev(() => {
      const M = window.__ms, out = []; let ok = true;
      const rms = (o, from) => { let s = 0, n = 0; for (let i = Math.round(from * o.sr); i < o.left.length; i++) { s += o.left[i] ** 2 + o.right[i] ** 2; n += 2; } return 20 * Math.log10(Math.sqrt(s / n) + 1e-30); };
      for (const pr of M.PRESETS) {
        const base = JSON.parse(pr.json); for (const p of base.parts) if (p.type === 'motor') p.hum = false;
        const keys = M.compile(M.parseMachine(JSON.stringify(base)).model, {}).eng.sources.map(s => s.key);
        const mk = (mute, solo) => Object.assign(JSON.parse(JSON.stringify(base)), { mute, solo });
        const a = M.renderOffline(mk([], []), 3), b = M.renderOffline(mk(keys, []), 3);
        const x = keys.find(k => /^(pin|esc|mesh|cam)/.test(k)) || keys[0];
        const s1 = M.renderOffline(mk([], [x]), 3), s2 = M.renderOffline(mk(keys.filter(k => k !== x), []), 3);
        const evSame = JSON.stringify(a.events) === JSON.stringify(b.events) && JSON.stringify(a.events) === JSON.stringify(s1.events);
        let same = s1.left.length === s2.left.length; for (let i = 0; same && i < s1.left.length; i++) if (s1.left[i] !== s2.left[i] || s1.right[i] !== s2.right[i]) same = false;
        const quiet = rms(b, 0.2), loud = rms(a, 0.2);
        const rt = M.roundTrip(JSON.stringify(mk([x], [x])));
        const kept = JSON.parse(rt).mute[0] === x && JSON.parse(rt).solo[0] === x;
        const pass = evSame && same && quiet < -100 && kept; ok = ok && pass;
        out.push(`${pr.name}: events same ${evSame}, solo==mute-others ${same}, all muted ${quiet.toFixed(0)} dB (open ${loud.toFixed(0)}), saved ${kept}`);
      }
      return { ok, out };
    });
    // the toggles by mouse and keyboard
    await loadPreset(0); await page.waitForTimeout(400);
    const box = await page.locator('#timeline').boundingBox();
    const L = await ev(() => window.__ms.app.tlLayout);
    await page.mouse.click(box.x + L.mx + 7, box.y + 4 + L.rh * 1.5);
    const afterClick = await ev(() => window.__ms.app.model.mute.slice());
    await page.locator('#timeline').focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('s');
    const afterKey = await ev(() => ({ solo: window.__ms.app.model.solo.slice(), label: document.getElementById('timeline').getAttribute('aria-label') }));
    await page.keyboard.press('0');
    const cleared = await ev(() => window.__ms.app.model.mute.length + window.__ms.app.model.solo.length);
    const ui = afterClick[0] === L.keys[1] && afterKey.solo[0] === L.keys[2] && cleared === 0 && /soloed/.test(afterKey.label);
    return { pass: r.ok && ui, detail: r.out.join('; ') + `; mouse mutes ${afterClick}, keyboard solos ${afterKey.solo}, 0 clears: ${cleared === 0}` };
  });

  await run('AC22', async () => {
    await loadPreset(0); await page.waitForTimeout(1500);
    const r = await ev(async () => {
      const app = window.__ms.app, sent = [];
      app.midi.out = { id: 'fake', name: 'fake', send(d, t) { sent.push([d[0], d[1], d[2], t]); } };
      const seen = new Map(), grabEv = () => { for (const e of app.tl) if (e.k === 'pin' && e.key === 'pin:p2') seen.set(e.t, e.t); };
      const t0 = engineTime(); for (let i = 0; i < 8; i++) { await new Promise(res => setTimeout(res, 500)); grabEv(); } const t1 = engineTime();
      app.model.mute = ['pin:p3']; sendMix(); const n0 = sent.length;
      await new Promise(res => setTimeout(res, 1500));
      const afterMute = sent.slice(n0).filter(s => (s[0] & 0xf0) === 0x90 && s[1] === 72).length;
      app.model.mute = []; sendMix(); app.midi.out = null;
      await new Promise(res => setTimeout(res, 500));
      const ons = sent.slice(0, n0).filter(s => (s[0] & 0xf0) === 0x90), offs = sent.slice(0, n0).filter(s => (s[0] & 0xf0) === 0x80);
      const evs = [...seen.values()].sort((a, b) => a - b);
      const bell = ons.filter(s => s[1] === 88).map(s => s[3]);
      // match each sent note to its engine onset: the offset (sent ms - engine ms) must be constant
      let bestK = 0, bestN = -1;
      for (const e of evs) { const K = bell[0] - e * 1000, m = bell.filter(b => evs.some(x => Math.abs(b - x * 1000 - K) < 0.05)).length; if (m > bestN) { bestN = m; bestK = K; } }
      const offs2 = bell.map(b => { let d = Infinity; for (const x of evs) { const v = b - x * 1000 - bestK; if (Math.abs(v) < Math.abs(d)) d = v; } return d; }).filter(d => Math.abs(d) < 0.05);
      const worst = offs2.length ? Math.max(...offs2) - Math.min(...offs2) : 99, n = offs2.length;
      const pairs = ons.every(on => offs.some(of => of[1] === on[1] && (of[0] & 15) === (on[0] & 15) && Math.abs(of[3] - on[3] - 60) < 1e-6));
      const notes = [...new Set(ons.map(s => (s[0] & 15) + ':' + s[1]))].sort();
      return { ons: ons.length, bells: bell.length, plates: ons.filter(s => s[1] === 72).length, notes, worst, pairs, afterMute, span: t1 - t0, n };
    });
    const w = await ev(() => {
      const M = window.__ms, m = M.parseMachine(M.PRESETS[0].json).model, c = M.compile(m, {});
      const o = M.renderOffline(M.PRESETS[0].json, 2, [], { silent: true });
      const slow = new Map(c.eng.sources.map(x => [x.key, 3])), fast = new Map(c.eng.sources.map(x => [x.key, x.kind === 'mesh' ? 36 : 3]));
      const discrete = o.events.filter(e => ['pin', 'mesh'].includes(e.k)).length;
      return { all: M.midiNotesFor(o.events, c, m, slow).length, noWhine: M.midiNotesFor(o.events, c, m, fast).length, discrete, pins: o.events.filter(e => e.k === 'pin').length };
    });
    const ok = w.all === w.discrete && w.noWhine === w.pins && r.ons === r.bells + r.plates && r.notes.join(',') === '0:72,0:88' && r.bells >= 11 && r.plates >= 7 && r.pairs && r.worst < 0.1 && r.n === r.bells && r.afterMute === 0 && logs.length === 0;
    return { pass: ok, detail: `note-ons ${r.ons} (bell ${r.bells}, plate ${r.plates}) as ch:note ${r.notes.join(' ')}; timing spread ${r.worst.toFixed(4)} ms over ${r.n} matched notes; note-offs at +60 ms ${r.pairs}; offline: ${w.all} notes for ${w.discrete} pin+mesh events, ${w.noWhine} when the mesh whines (pins ${w.pins}); plate notes while muted ${r.afterMute}; console ${logs.length ? logs.join('|') : 'clean'}` };
  });

  await run('AC23', async () => {
    const r = await ev(() => {
      const M = window.__ms, out = []; let ok = true;
      for (const pr of M.PRESETS) {
        const run = () => {
          let m = M.parseMachine(pr.json).model; const base = M.evolveBase(m), pos0 = JSON.stringify(m.parts.map(p => [p.id, p.x, p.y, p.layer]));
          let changes = 0, bad = 0;
          for (let n = 0; n < 200; n++) {
            const s = M.evolveStep(m, base, n); if (!s) continue; changes++; m = s.model;
            if (!M.analyze(m).ok || !M.compile(m, {}).ok) bad++;
            if (JSON.stringify(m.parts.map(p => [p.id, p.x, p.y, p.layer])) !== pos0) bad++;
            const j = M.serializeMachine(m); if (M.roundTrip(j) !== j) bad++;   // round-trip clamps nothing => all values in range
          }
          return { j: M.serializeMachine(m), changes, bad };
        };
        const a = run(), b = run(), pass = a.bad === 0 && a.j === b.j && a.changes > 150;
        ok = ok && pass; out.push(`${pr.name} ${a.changes} changes, ${a.bad} bad, repeatable ${a.j === b.j}`);
      }
      return { ok, out };
    });
    await loadPreset(0); await page.waitForTimeout(300);
    const before = await ev(() => JSON.stringify(window.__ms.app.model.parts));
    const t0 = Date.now();
    await ev(() => { knobs.evolve.set(30, true); });
    let changed = false, toastText = '', flashed = false;
    while (Date.now() - t0 < 5000 && !changed) { await page.waitForTimeout(100); const s = await ev(() => ({ c: JSON.stringify(window.__ms.app.model.parts), t: document.getElementById('toast').textContent, f: !!window.__ms.app.evoFlash })); changed = s.c !== before; toastText = s.t; flashed = flashed || s.f; }
    const dt = (Date.now() - t0) / 1000;
    await page.waitForTimeout(2300);
    const after = await ev(() => { undo(); return { parts: JSON.stringify(window.__ms.app.model.parts), evolve: window.__ms.app.model.evolve, knob: knobs.evolve.v }; });
    await page.waitForTimeout(2500);
    const still = await ev(() => JSON.stringify(window.__ms.app.model.parts));
    const ok = r.ok && changed && /^Evolve: /.test(toastText) && flashed && after.parts === before && after.evolve === 0 && after.knob === 0 && still === before;
    return { pass: ok, detail: r.out.join('; ') + `; live: changed after ${dt.toFixed(1)} s, "${toastText}", flash ${flashed}, one Undo (while running) restores: ${after.parts === before}, turns Evolve off: ${after.evolve === 0 && after.knob === 0}, no further change: ${still === before}` };
  });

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
