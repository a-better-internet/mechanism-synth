# Mechanism Synth — SPEC

Source: `docs/Mechanism_Synth_Brief.pdf` (Dec 2026). Code and visual rules: `CLAUDE.md`.
Status: approved by the user ("build with defaults"), 2026-12-24. Section 7 answers are now decisions.

## 1. Goals

- **The machine is the score.** Rhythm comes from gear ratios, tempo from spring
  tension, texture from materials. No sequencer.
- **It responds physically.** Braking, grabbing and overloading change speed, pitch
  and strain believably; overload stalls.
- **Rhythm becomes pitch.** A train spun up sweeps from ticks to a whine with no
  audible mode switch, and back as it coasts down.
- **One HTML file**, every sound synthesised, no samples, no network.
- Users: game/film sound designers (clocks, locks, doors, UI ticks), musicians
  (polyrhythms), tinkerers.

## 2. Prototype scope

The prototype must be something a sound designer can open from disk, load a preset,
play with hands and macros, edit, save, and bounce to WAV. So it spans all five
milestones at different depths. P0 = must ship, P1 = should, P2 = cut first if late.

| Area | In prototype | Deferred (reason) |
|---|---|---|
| M1 Gears | P0: bench, axle snapping, auto-mesh, compound gears, crank/motor, pins, modal clicks | — |
| M2 Clock | P0: mainspring + wind, escapement + pendulum, run-down | Balance-wheel visuals (pendulum drawing is enough to read) |
| M3 Parts | P0: brake, bell/plate/box resonator, ratchet + pawl. P1: cam + follower (single profile type) | Cam jam slip, drawn/punch-card cam profiles, multi-cam drums (need a cam editor; stretch idea) |
| M4 Feel | P0: grab, flick, rhythm-to-pitch crossfade, strain/stick-slip, stall latch, Wear + backlash rattle | — (this is the core of the instrument) |
| M5 Ship | P0: JSON save/load, real-time record + 16-bit WAV export, stereo pan by x. P1: undo/redo, localStorage autosave. P2: housing IR (4 types), Web MIDI brake | Virtual mics (pan-by-x covers the need for now), offline faster-than-real-time bounce, 24/32-bit WAV, in-app user preset library |
| Presets | P0: Two Gears 3:2, Pocket Watch, Mantel Clock, Factory Line. P1: Bulkhead Door | Music-box cam drum (needs multi-cam drum + tuned comb) |
| Stretch | — | Belts/chains, steam/pneumatics, MIDI out, punch-card cams |

Reasons: M4 is what makes it an instrument rather than a toy, so it is P0 in full.
Brake and bells are needed to perform and to give pins something to hit; ratchets are
needed by the mainspring anyway. Mics add a second spatial UI for little gain over
pan-by-x. Housings are one generated IR into a ConvolverNode, cheap enough to try
(P2), and they help against "sameness". Undo is P1 because building is unpleasant
without it.

## 3. Decisions

**D1 Units.** SI inside the engine. Bench scale 1 px = 0.5 mm. Angles in rad,
time in s, torque in N·m. Positive ω = clockwise on screen.

**D2 Common tooth module.** Every toothed rotor uses module 4 px: pitch radius
`r = 2·N` px, circular pitch `4π ≈ 12.57` px/tooth. Gear teeth N ∈ [8, 72] (r 16–144 px).
Any two gears can therefore mesh; the 12T/18T pair sits at exactly 60 px centre
distance. Escape wheel teeth ∈ [10, 40], ratchet teeth ∈ [8, 48], same module for
size, but they never mesh with gears.

**D3 Axles and layers.** An axle is a point on the bench holding up to **two rotors**
(gear, ratchet, cam or escape wheel), one on the **front** and one on the **back**
layer, plus at most one **drive** (motor *or* mainspring) and one **brake**
attachment. Rotors on one axle are rigidly coupled (compound). Rotors only mesh or
collide with rotors on the same layer; back-layer parts draw at 65% brightness under
front-layer parts.

**D4 Snapping while dragging** (in priority order, live ghost preview):
1. *Axle snap*: within 10 px of an existing axle with a free slot → join it (rotor goes to
   the free layer; attachment to its slot). This is how compound gears are made: drop a
   gear on a gear's centre. Inspector has "Swap layer" (key `L`).
2. *Double-mesh snap*: if two same-layer gears are each within 16 px of mesh distance,
   snap to the circle–circle intersection nearest the cursor (idler/train building).
3. *Mesh snap*: nearest same-layer gear within 16 px of mesh distance → snap to exact
   distance `r1 + r2` along the cursor's bearing (Shift: bearing in 15° steps).
4. Otherwise snap to a 10 px grid (dotted axle grid drawn every 20 px).
Snap highlight: brass ring on the partner pitch circles. **Mesh detection** after any
edit: same layer, both gears, `|d − (r1 + r2)| ≤ 0.5 px`. Positions are floats
(saved to 0.01 px), so snapped meshes are exact.

**D5 Refusals.** A drop is refused (red wobble, 3 cycles over 300 ms, part returns
to its origin) if: same-layer rotors overlap (`d < r1 + r2 − 0.5`) without meshing; an
axle slot is full; the mesh graph is inconsistent (e.g. a triangle of three meshed gears
— ratios contradict, the train would lock); a group would contain two escapements.
Changing tooth count keeps the axle fixed, recomputes meshes, and is refused the same
way if it causes an overlap.

**D6 Rigid groups.** On every topology change the main thread runs union-find over
mesh and coaxial links. For each group pick a reference rotor (k = 1) and propagate
ratios by BFS: coaxial `k_j = k_i`, mesh `k_j = −k_i·N_i/N_j`. A contradiction
(relative error > 1e-9) triggers D5. Each group has one state `(θ, ω)`; part i has
`θ_i = k_i·θ + φ_i`, where `φ_i` is a render phase chosen so meshed teeth interleave.

**D7 Inertia.** Rotor: solid disc `I = ½·ρ·π·t·r⁴`, t = 3 mm, ρ (kg/m³): brass 8500,
steel 7850, iron 7200, wood 700, plastic 1200. Motor rotor 2e-6, mainspring barrel
`I` of a 20T brass disc, brake drum none. Group inertia `I_g = Σ I_i·k_i²` (reflected
by ratio squared), so a large gear far down a step-up train feels heavy.

**D8 Equation of motion**, per group, at the reference rotor:
`I_g·dω/dt = Σ k_i·τ_drive,i − Σ k_i·τ_load,i − τ_c·sgn(ω) − b·ω`, where
`τ_c = Σ |k_i|·μ_i` (Coulomb bearing friction, default μ = 2e-5 per axle) and
`b = Σ k_i²·b_i` (viscous, default 2e-6). Loads: brake, grab, cam follower, ratchet
reverse stop. Integration: semi-implicit Euler (ω first, then θ). Friction may not
reverse ω within a step (clamp to 0). |ω| of every part is clamped to 400 rad/s
(~64 rev/s); any NaN/Inf resets that group to `ω = 0` and logs once.

**D9 Fixed sub-steps in the worklet.** Physics step = `S = round(sampleRate/2000)`
samples (24 at 48 kHz, 22 at 44.1 kHz), `dt = S/sampleRate`. A step accumulator
runs across 128-sample render quanta. Audio is synthesised per sample between steps;
events inside a step are placed at sub-step times (D13).

**D10 Crank / motor** (one part, `style: crank | motor`). Modes:
*speed*: servo `τ = clamp(K·(ω_target − ω_axle), ±τ_cap)` with `K = I_g·2π·20`
(20 Hz loop), so grab and brake can still slow it once `τ_cap` is reached;
*torque*: constant `τ_set`; *off*: freewheel (for flick tests). Defaults: 60 rpm,
`τ_cap = 2e-3`. Motor hum (motor style only): 3 sines at 6× and 12× rotation rate
plus 100 Hz, with lowpassed noise, level ∝ load, default −24 dB, 0 for crank.
Drive macro scales `ω_target` or `τ_set` (0–2×, default 1).

**D11 Mainspring.** State: wind `w ∈ [0, W]`, W = capacity (2–12 turns, default 6,
in rad). Torque `τ = τ_full·(w/W)·drive`, `τ_full` default 4e-3, falling linearly to 0.
Forward rotation of its axle decreases w; w never goes negative, and the spring never
drives backwards. Winding is decoupled from the train by a built-in click ratchet:
in Play mode, drag around the barrel; each pointer angle increment adds to w, and every
1/12 turn of winding fires a steel pawl click. Winding past W slips: release clunk
(iron, loud), w drops to 0.85·W.

**D12 Escapement + pendulum.** The part is a rotor (escape wheel, does not mesh)
with a pendulum drawn above; drive it via a gear on the other layer of its axle.
- Pendulum: `θ̈ = −ω0²·sin θ − (ω0/Q)·θ̇`, ω0 from beat rate (0.5–8 beats/s,
  one beat = half swing), Q default 60 (clock) / 30 (watch).
- Lock: while locked, the escape-wheel group has ω = 0 and is not integrated.
- Release: at each pendulum zero crossing, if the last peak |θ| > θ_unlock (2°), the
  wheel is released and integrates under D8 until it has advanced **one tooth**
  (2π/N_e, as the brief says — real anchors do half a tooth; only the ratio scales).
  Then it locks: drop event (tick/tock alternating) with level from ω at lock; ω = 0.
  An unlock during an unfinished advance is ignored.
- Impulse back: at release, the pendulum gains energy `E = η·τ_esc·2π/N_e`
  (η = 0.3, τ_esc = net drive torque reflected to the escape wheel):
  `θ̇ ← sgn(θ̇)·sqrt(θ̇² + 2E/I_p)`. As the spring unwinds, E falls, amplitude
  falls, ticks get quieter, and below θ_unlock the clock stops. That is the run-down.
- Isochronism (0–1, default 0): period lengthens by up to `50%·iso` as amplitude falls
  below its full-wind value, so the Pocket Watch preset (iso 0.6) audibly slows.
  Real escapements keep time; this control is a sound-design liberty.
- Clicking the pendulum in Play mode nudges it (+4° amplitude). Presets start at 8°.

**D13 Event detection.** Every event source maps its angle to a count `c(θ)`; an event
fires when `floor(c)` changes in the step, direction-aware. Tooth mesh: per mesh link,
`c = θ_i·N_i/2π`. Pin: gear with `pins ∈ [0, 8]` evenly spaced, `c = (θ_i − θ_strike)·pins/2π`,
θ_strike points at its target (D17) or 12 o'clock. Ratchet: `c = θ·T/2π`, forward only.
Cam drop: at each lobe end. Escapement: at lock (D12). Sub-step time by linear
interpolation `t = t0 + dt·(n − c0)/(c1 − c0)`, rounded to the nearest sample. At most
8 crossings per source per step (excess dropped; the source is fully in whine by then).

**D14 Modal voice.** Each sound is a bank of complex one-pole resonators
(rotating phasor, per mode amplitude, frequency, decay). Click voices: 6 modes. Body
banks (bells, plates, mesh whine, strain): 10 modes. Modes above 0.45·fs dropped;
denormals guarded by a 1e-20 offset. f0 by size: `f0 = 2400 Hz · (24 px / r) · m_f`.
Mode ratios by shape — disc (gear/ratchet/cam): 1, 1.59, 2.14, 2.30, 2.65, 2.92,
3.16, 3.50; bar (pawl, follower, pallet): 1, 2.76, 5.40, 8.93, 13.3, 18.6; bell:
0.5, 1, 1.18, 1.5, 2, 2.5, 2.66, 3.01, 4.1, 5.4; plate: 1, 1.6, 2.3, 2.7, 3.6, 4.2,
5.1, 5.8, 6.4, 7.3; box: 1, 1.4, 2.2, 2.9, 3.8 (wood air/panel).

| Material | m_f | T60 of f0 | High-mode decay | Brightness (excitation LP) |
|---|---|---|---|---|
| Brass | 1.00 | 0.35 s | ×0.5 per octave | 0.70 |
| Steel | 1.25 | 0.60 s | ×0.65 | 0.90 |
| Iron | 0.85 | 0.15 s | ×0.4 | 0.50 |
| Wood | 0.55 | 0.04 s | ×0.25 | 0.30 |
| Plastic | 0.70 | 0.03 s | ×0.3 | 0.40 |

Bells ×6 and plates ×3 on T60; resonator "decay" field multiplies further (0.25–4).

**D15 Excitation.** Burst = unit impulse + white noise, exp decay τ = 0.5 ms, length
3 ms, through a one-pole LP at `2 kHz + 14 kHz·brightness·v`. Level `v^0.7` where
`v = clamp(surface speed |ω|·r / 300 px/s, 0, 2)` (escapement: ω at lock). Tick vs tock:
mode weights `|sin(kπx)|` with contact point x = 0.30 vs 0.45 and f0 ×0.94 on tock,
so they differ for free.

**D16 Jitter and Wear.** PRNG: mulberry32, seeded by `hash(global seed, part id)`.
Per-tooth offsets are fixed per tooth index (each wheel has a repeatable fingerprint);
per-event noise is added on top. At Wear = w: level ±(2 + 25w)%, timing ±(0.02 + 2w) ms,
f0 ±(0.3 + 3w)%. Backlash rattle: with probability w, a second click 2–8 ms after a mesh
event at −8 to −20 dB. `Math.random()` is never used in the engine.

**D17 Strikers and targets.** A bell/plate/box whose centre lies within `r_gear + 40 px`
of a pinned gear's axle (nearest wins) is that gear's target; pins then strike it, and
θ_strike points at it. A cam follower's target is the nearest resonator within 80 px of
its tip. Without a target, pins make a small click on the gear's own material and the
follower drops onto the bench (wood box thunk). A thin dashed line shows each link.

**D18 Click-to-whine crossfade.** Every repetitive source (mesh, pin, ratchet) has
a rate `R = |dc/dt|` events/s. Blend `g = smoothstep(log R; log 18, log 35)` (centred
near 25/s). Two paths are driven by the *same* crossings:
- *Discrete*: pooled click voices with full jitter, gain `(1 − g)`. Not allocated at g = 1.
- *Stream*: the source's persistent body bank, tuned to the same modes as its clicks,
  receives a deterministic impulse at every crossing (sub-sample placement split across
  two samples), gain `g·(25/max(R, 25))^0.35` so loudness rises gently, not ∝ R. Timing
  jitter on this path scales with Wear only, so the pitch stays clean.
Because the buzz is literally the tooth crossings, its fundamental is exactly the mesh
rate and its harmonics are shaped by the same resonators: no mode switch, and grabbing
drags the pitch down. Visual flashes above 25/s become a steady glow.

**D19 Strain / stick-slip.** Per group, load ratio `ρ = τ_resist/τ_drive` (resist =
brake + grab + cam + friction). Strain `s = smoothstep(ρ; 0.7, 1.0)` while moving.
Creaks: stick-slip events at `clamp(|ω_axle|·40, 3, 80)` Hz with Poisson jitter, level
∝ s, each a 5–20 ms rough noise burst into a strain bank (iron for brakes, wood for
wood shoes; modes 180–900 Hz, T60 0.25 s). Groan: when s > 0.5 and |ω| < 2 rad/s, noise
LP 300 Hz continuously excites the same bank at gain s².

**D20 Stall latch.** Enter when `|ω| < 0.05 rad/s` and |net drive| ≤ static friction +
load: set ω = 0, mark stalled (part outlines in `--danger`), stop integrating, emit
one stall clunk if entry speed > 1 rad/s. Leave when |net drive| > 1.15 × (static +
load) or on a flick. Prevents jitter around zero.

**D21 Grab and flick** (one mechanism). Pointer down on a rotor in Play mode couples it
to the pointer angle by a spring-damper `τ = clamp(k·(θ_ptr − θ_i) − c·ω_i, ±τ_grabmax)`,
`k = I_g·(2π·60)²`, `c = 2·I_g·2π·60` (60 Hz, critically damped — stable at 2 kHz for
any inertia), `τ_grabmax = 2×` the group's max drive (min 2e-3). Holding still = grab:
the train slows and strains. Moving then releasing = flick: the train keeps the
velocity it had and coasts down by friction. The crank handle is just a rotor to grab.

**D22 Brake.** Axle attachment. `τ = amount·brakeMacro·τ_max·sgn(ω)` (Coulomb, also
holds at rest via static friction), `τ_max` default 4e-3 (> default drives, so full brake
stalls them). Brake macro 0–1 scales all brakes; disabled with a tooltip if none exist.

**D23 Ratchet + pawl.** Rotor with pawl drawn beside it, direction CW/CCW. Reverse
motion is a one-way constraint: if the axle's ω would go backwards, ω = 0 (clunk if
|ω| > 1 rad/s). Forward tooth crossings fire pawl clicks: bar modes, steel, plus a
spring tail (2–4 kHz, T60 60 ms).

**D24 Cam + follower.** Rotor with lobes 1–8. Per lobe: cosine rise over 70% of the
lobe angle to lift h (5–30 px), then instant drop. Load torque during rise
`τ = F·dh/dθ` (F from follower spring), zero during drop — so the cam visibly and
audibly loads the train. Rise: soft creak into the strain bank at level ∝ lift speed.
Drop: strike event on the target (D17) with level ∝ h.

**D25 Mix and space.** Pan by bench x: `pan = 0.8·(2x/W − 1)`, equal-power; per-part
pan override in the inspector; mesh sources pan at the midpoint. Per-part volume
(−∞ to +6 dB). Master: DC blocker → peak limiter (5 ms attack, 150 ms release, ceiling
−1 dBFS) → hard clamp ±1. P2 housing: ConvolverNode after the worklet, IR generated in
code (open bench = dry; wooden case 0.12 s, steel cabinet 0.25 s bright, glass dome
0.4 s, filtered decaying noise plus 3 body modes), 30% wet default.

**D26 Voice caps.** Click voices: 4 per source, 48 global; steal the quietest. Body banks
sleep when energy < −90 dB. One body bank per mesh link, resonator, strain source.

**D27 Thread split and messages.** Main thread owns the editable model; it compiles
it (groups, ratios, inertias, sources, targets) and posts `{type:'load', machine}`.
On edit, the worklet keeps state by part id (group ω taken from the old reference
rotor, wind, pendulum state). Other messages: `param {id, key, value}`, `macro`,
`grab {partId, angle, active}`, `wind {partId, delta}`, `nudge`, `run/pause`,
`record start/stop`. Worklet → main every 6 quanta (~16 ms): Float32Array of θ/ω per
part, wind, pendulum angle, stall flags, meter peak/RMS, and events since last post
`(source, kind, time, level)` capped at 256 (transferred buffers). No
SharedArrayBuffer (needs cross-origin isolation, unavailable on file://). Rendering
extrapolates θ by ω·Δt from the latest snapshot.

**D28 Engine core is one plain class** in an inline source string: the worklet wraps
it, a ScriptProcessorNode fallback wraps it, and `window.__ms.renderOffline(json,
seconds, actions)` runs it synchronously on the main thread for tests (returns event log,
stereo Float32 audio, group states). `actions` is a timed list (grab, flick, macro, wind)
so ACs are scripted and deterministic.

**D29 Worklet loading and fallback.** AudioContext is created on the first user
gesture (no autoplay warning). Load the module via `addModule(blobURL)` (works on
file:// in Chromium, Firefox, Safari); on failure try a `data:` URL; on failure fall back
to ScriptProcessorNode (2048 frames) with a status chip "engine: fallback (higher
latency)". Status chip always shows `worklet` / `fallback` / `no audio`.

**D30 Save format.** `{format:'mechanism-synth', version:1, seed, macros, housing,
parts:[{id, type, x, y, layer, axle, ...params}], state:{wind, angles, omegas, pendulum}}`.
Keys written in a fixed order, numbers rounded to 4 significant decimals, positions to
0.01 px. Presets are exactly this JSON in `PRESETS`. Load validates `format`/`version`
and refuses with a message otherwise. Save = download `.json`; load = file picker or drop
onto the bench. P1: autosave to localStorage every 5 s and restore on open; "New" clears.

**D31 Recording.** A tiny recorder worklet (same Blob module) taps the final output
(after housing and limiter), posts 4096-frame stereo chunks to main. Max 5 min. Export
= 16-bit PCM WAV at the context rate, stereo, `mechanism-synth-YYYYMMDD-HHMMSS.wav`.

**D32 Build vs Play.** Two pointer tools, segmented control and keys `B` / `P`.
Build: drag moves parts, tray drag places. Play: grab/flick rotors, wind springs, nudge
pendulums. Click without drag selects in both. Avoids the move-vs-grab ambiguity.

## 4. Interface

Desktop layout, min 1100×680, designed at 1440×900. Palette and type per CLAUDE.md.

- **Top bar (36 px):** title, Build/Play toggle, Run/Pause (`Space`), Undo/Redo
  (`Ctrl+Z`, `Ctrl+Shift+Z`), New, Save, Load, housing select (P2), MIDI (P2),
  engine status chip.
- **Left (200 px):** parts tray — Gear, Crank/Motor, Mainspring, Escapement, Ratchet,
  Cam, Bell/Plate/Box, Brake — each a drawn icon, draggable, also `Enter` to place at
  bench centre. Below: presets list (click to load; asks to confirm if unsaved edits).
- **Centre:** bench canvas fills the rest. Dotted 20 px axle grid on walnut/charcoal.
  Real teeth, rotation, flash per contact (`--flash`), rev/s label under each rotor
  (mono, tabular), mesh rate on hover, stall outline in `--danger`, wind gauge arc on
  mainsprings, pendulum swing, follower lift, striker links dashed.
- **Right (260 px):** inspector for the selection. Common: name, material, volume,
  pan (auto / −1..1), layer + Swap layer, Delete. Per type:
  Gear: teeth 8–72, pins 0–8, target (read-only). Motor: style, mode, rpm 0–600 or
  torque %, torque cap, direction, hum level. Mainspring: capacity turns, strength,
  wind bar (read-only), direction. Escapement: wheel teeth 10–40, beat rate, Q,
  isochronism, tick/tock contrast, Nudge. Ratchet: teeth 8–48, direction. Cam: lobes
  1–8, lift, follower spring, target. Resonator: shape bell/plate/box, pitch 80–4000 Hz,
  decay ×. Brake: amount, max torque, shoe wood/iron. No selection: seed, master volume.
  Numbers are typed or dragged; invalid values are clamped and the field flashes.
- **Bottom (180 px):** timeline lane (4 s scrolling window, one row per event source,
  up to 12 rows then scroll; tick height = level; sources in whine show a shaded band
  with rate in Hz). Macro strip: Brake 0–1, Drive 0–2, Wear 0–1 knobs (drag vertical,
  arrows, `Shift` fine). Stereo peak/RMS meter with clip LED. Record (`R`), time readout,
  Export WAV.
- **Bench interactions:** place (tray drag, ghost + D4 snapping), move (Build drag),
  select (click; `Tab` focuses bench, `[` / `]` cycle parts), nudge (arrows, 10 px, refused
  per D5), delete (`Delete`/`Backspace`; deleting a rotor deletes its axle's attachments
  if no rotor remains), grab/flick/wind/nudge (Play, D11/D12/D21).
- **P2 MIDI:** MIDI button requests access on click only; "learn" then any CC moves the
  brake macro.

**Presets shipped:** Two Gears 3:2 (crank 180 rpm on the 12T, i.e. pins at 3 Hz : 2 Hz; 12T + 18T brass, one pin each on a
steel bell and a brass plate), Pocket Watch (mainspring, small brass/steel train,
escapement 5 beats/s, iso 0.6, ~60 s run), Mantel Clock (mainspring, compound train,
escapement 2 beats/s, pin on a bell every 15 s, ~90 s run), Factory Line (four motors at
different speeds, iron/steel trains, plates and boxes, motor hum on), Bulkhead Door (P1:
motor with hum → step-up train for whine → ratchet → 1-lobe cam dropping onto an iron
plate; brake on the motor axle; performed with Drive and Brake). Deferred: music-box
cam drum. Presets deliberately differ in material and size (sameness risk).

## 5. Acceptance criteria

Tests use headless Chromium via Playwright on `file://` and `window.__ms` (D28) unless
"manual" is noted. "Offline" = `renderOffline` at 48 kHz.

- [x] **AC1** Load `index.html` from file://, click once, load every preset and run 3 s:
  zero console errors or warnings; status chip reads `worklet`.
- [x] **AC2** Network log shows only the HTML file (and blob:/data: URLs). Source has no
  `fetch`/XHR/audio file data/`decodeAudioData`.
- [x] **AC3 (M1)** Two Gears preset, offline 10 s, Wear 0: pin events 12T : 18T = 3:2
  exactly over every whole cycle (30 : 20 in 10 s with the 12T at 180 rpm), and pin
  inter-onset intervals deviate from their mean by < 0.1 ms after 0.5 s settle.
- [x] **AC4** Dragging an 18T gear near a 12T gear snaps to centre distance 60.00 px
  (± 0.01) and forms a mesh; dropping overlapped refuses with wobble; a three-gear
  mesh triangle is refused; a gear dropped on an axle centre forms a compound and both
  rotors share ω.
- [x] **AC5** Reflected inertia: driving a 12T→72T pair from the 12T with constant
  torque gives angular acceleration within 1% of `τ / (I_12 + I_72·(12/72)²)`.
- [x] **AC6 (M2)** Mantel Clock fully wound, offline: beat interval within ±1% of the
  set rate for the first 80% of the run; tick level at 90% of run time ≥ 6 dB below
  first 10 s (F6); ticks stop within 60–120 s; afterwards no events for 5 s and the
  train is at rest (locked by the escapement, not "stalled", per F1).
- [x] **AC7** Pocket Watch: beat interval near the end of the run ≥ 1.2× the initial one.
- [x] **AC8** Winding a mainspring by drag adds wind and fires a click every 1/12 turn;
  winding past capacity fires one slip clunk and leaves wind at 85%.
- [x] **AC9 (M4)** Flick: Two Gears with motor off, set the 12T to a mesh rate of 400/s
  and coast to stop, offline. (a) In 100 ms RMS windows hopped every 20 ms, no step > 3 dB between
  consecutive windows while the rate passes 10–100/s; (b) above 60/s the autocorrelation
  pitch of the mesh output is within 3% of mesh rate; (c) below 15/s the discrete onset
  count equals the crossing count. Manual: listening shows no audible switch.
- [x] **AC10** Grab: Two Gears at 180 rpm, hold the 18T still for 2 s: 12T ω drops ≥ 30%,
  mesh rate drops by the same ratio (± 2%), strain events > 0; on release speed
  recovers to within 5% of target in < 1 s.
- [x] **AC11** Brake: ramp brake 0 → 1 over 5 s on Bulkhead Door (or Two Gears with a
  brake): strain events begin once ρ ≥ 0.7, then the group stalls with ω exactly 0 and
  `stalled` set; brake back to 0.3 resumes motion within 0.5 s.
- [x] **AC12** Ratchet blocks reverse (ω never < 0 on its axle under a reverse grab);
  forward clicks = teeth crossed. Cam drop events = lobes × revolutions; the follower
  target is struck.
- [x] **AC13** Wear 0 → 1 raises pin inter-onset jitter to 0.5–2 ms and adds rattle events;
  the same seed gives a byte-identical event log on two runs.
- [x] **AC14** Save/load: for every preset, load → save → load → save gives identical
  JSON strings, and 5 s offline event logs of original and reloaded machine match.
- [x] **AC15 (M5)** Record 30 s of Factory Line in real time and export: valid RIFF WAV,
  2 ch, 16-bit, context rate, duration 30.0 ± 0.05 s, RMS > −40 dBFS, peak ≤ −0.9 dBFS,
  no gaps (sample count matches elapsed recording time).
- [x] **AC16** CPU: offline render of 10 s of Factory Line completes in < 2.5 s on the
  test machine (≥ 4× real time); global click voices never exceed 48.
- [x] **AC17** Stability fuzz: 200 random valid machines × 5 s offline with random
  grabs/macros: no NaN/Inf in audio or state, |ω| ≤ clamp, no sample > 1.0.
- [ ] **AC18** Every control is reachable and operable by keyboard; screenshots of the
  layout at 1440×900 match section 4 (manual review).

## 6. Risks and mitigations

- **Meshing UX is fiddly** → one module (D2), ghost + snap ring + double-mesh snap
  (D4), refusals with wobble (D5).
- **Event density** → D18 stops discrete voices above 35/s; D13 caps crossings per step;
  D26 voice caps; sleeping banks.
- **Simulation stability** → fixed sub-steps, semi-implicit Euler, velocity clamp, NaN
  reset, stall latch with hysteresis (D20), grab spring scaled to group inertia (D21).
- **Sameness** → per-tooth fingerprints (D16), tick/tock contact points (D15), presets
  that contrast materials and sizes; P2 housings.
- **Loudness jump at the crossover** → both paths share excitation level and modes;
  AC9 measures it. Tune the stream gain law if the 3 dB test fails.
- **Edits while running desync the worklet** → recompile with state carried over by part
  id (D27); undo snapshots are JSON so they recompile the same way.
- **Wagon-wheel aliasing** of fast gears at 60 fps → rev/s labels and whine glow tell the
  truth; motion blur deferred.
- **Real clocks are slow** → presets compress run-down to 60–90 s; capacity field extends it.
- **Escapement vs constant-speed motor fight** → servo torque cap (D10) makes it a load,
  not an instability.
- **Headless has no audio output** → all timing/level ACs run on `renderOffline`; only
  AC1/AC15 use the live graph (Chromium flag `--autoplay-policy=no-user-gesture-required`).
- **Single file grows large (est. 3–4k lines)** → strict CLAUDE.md sections; engine core
  self-contained as a string so it can be read and tested alone.
- **Sample-rate differences** (44.1 vs 48 kHz change S) → determinism is promised only
  per sample rate; ACs fix 48 kHz.

## 7. Open questions — resolved (user approved all defaults)

- **Q1/QF Browsers:** desktop Chrome/Edge are the target. No ScriptProcessor fallback:
  without AudioWorklet the bench still runs silently and the status chip reads `no audio`.
- **Q2 Desktop only:** min 1100×680, no mobile layout.
- **Q3 MIDI:** Web MIDI brake "learn" is in as P2, permission asked only on click.
- **Q4 Motor hum:** off on a new motor; on in Factory Line and Bulkhead Door.
- **Q5 Time scale:** compressed; clocks run down in about 60–90 s.
- **Q6 Pocket Watch slows** as it runs down (iso 0.8), as the brief asks.
- **QB/Q7 Scope:** cam and Bulkhead Door are in (P0), performed with Drive/Brake.
- **Q8 M5:** JSON save/load, real-time 16-bit WAV, pan by x, housings (P2). Mics deferred.
- **QA Grab:** slows and strains, does not stop dead (grab torque ≤ 0.8 × available drive,
  unless hand acceleration needs more for light trains).
- **QC Flick assist:** about ×4 on release, plus a Spin-up preset.
- **QD Opening state:** Two Gears 3:2 behind a "Click to start sound" overlay.
- **QE Striker targets:** nearest by proximity, with an inspector override.

- **Later batch (not yet scheduled):** Randomize (new machine / add part / mutate selected),
  nine more presets, scale snap for bells, preset library, share-by-link, recorded knob moves.

## 8. Known gaps

- **AC18 not verified, and keyboard play is incomplete.** Every control has a tab stop,
  knobs are `role=slider` with arrow keys, and the inspector slider keeps focus (tested in
  `tests/ui.cjs`). But grab, flick, wind, bench pan/zoom and timeline scroll are pointer-only.
- **Shift 15° snapping (D4) not built.** Dragging snaps to meshes, axles and the grid only.
- **"Escapement too heavy" compile warning (F1) not built.** A heavy train still runs; it just
  loses beat accuracy without saying why.
- **AC6 "no events after stop"** is weakly tested: it proves ticks stop at 99 s of a 150 s
  render, not that the train never creeps.
- **AC9(c)** compares engine onsets with travelled teeth, not detected audio onsets.
- **AC16 voice cap is by design, not measured.** Each source owns one persistent modal bank
  (D33), so "click voices" is bounded by the source count (≤ 48 sources per machine is not
  yet enforced in the UI; it is in `analyze` only as a warning-free limit of parts).
- **AC15 duration** is checked against the recorder's own frame count; the 30 s is set by
  button clicks in the test, so it lands at 30.0 to 30.1 s.
- **AC17** runs 20 seeded machines (F10), not 200.
- Housing impulse responses, MIDI and the hum layer are present but only smoke-tested
  (no console errors); not listened to.
- **MIDI out is tested only with a fake port.** Headless Chromium refuses Web MIDI, so no real
  device or DAW has received notes.
- **Tempo BPM slider spans 1–3000**, so the slider handle sits near the left for normal tempi;
  typing is the practical way to set it.
- **Batch 2 test gaps (reviewer pass 2):** AC19 slows the train by grab, not brake; AC21 checks
  the mix offline, not the live `mix` message's audio; MIDI notes on one pitch closer than
  60 ms are cut short by the earlier note-off.
- **Evolve changes settings only.** It never adds, removes or moves parts (by design, D50).
- Not tested in Firefox or Safari (Chrome/Edge only, per Q1).
- Rate labels can overlap parts on dense machines (Factory Line); no label collision
  avoidance.
- Mantel Clock and Pocket Watch show 0.00 r/s on the slow train between ticks because the
  label shows instantaneous rate; an averaged rate would read better.

## 9. Critique fixes (accepted; these override the decisions above where they conflict)

An independent critique of draft 1 found these problems. They are technical, not
user decisions, so they are adopted for the build.

- **F1 Escapement (D12):** give the impulse at *lock*, only after a completed tooth
  advance, sized `E = η·∫τ dθ` over that tooth; define pendulum inertia `I_p`.
  Compile-time warning "escapement too heavy" if one-tooth advance time exceeds
  0.4 × half period. Constraint order each sub-step: escapement lock → ratchet → stall.
  A locked group is never "stalled". A braked clock must actually stop.
- **F2 Strain (D19):** `ρ = τ_resist / τ_available` (servo `τ_cap`, torque-mode `τ_set`,
  or current spring torque); strain = 0 with no drive. Static friction = 1.2 × Coulomb.
- **F3 Grab/servo gains (D10, D21):** divide stiffness and damping by `k_i²` for the
  grabbed rotor; store grab offset at pointer-down; unwrap pointer angle on the main
  thread; interpolate the pointer target inside the worklet.
- **F4 Hand torque:** `τ_grabmax = max(2 × drive, I_g·α_hand)` with `α_hand ≈ 300 rad/s²`
  at the grabbed rotor, so big gears are still flickable. Add a "Spin-up" preset
  built for flicking to whine.
- **F5 Live edits (D27):** carry ω through any surviving part (`ω_ref = ω_part/k_part`);
  on merge conserve reflected momentum and clunk on large |Δω|; phase only the newly
  dropped rotor so teeth interleave, never re-phase existing rotors.
- **F6 Clock run-down:** derive preset ratios from
  `T_run ≈ W·|k_esc|·N_e / (2π·beat_rate)`; escapement tick level scales with
  pendulum amplitude (power 1); AC6 compares against the first 10 s; isochronism is
  `period × (1 + 0.5·iso·(1 − A/A_full))` with Pocket Watch iso = 0.8.
- **F7 Signal chain (D25, D31):** engine worklet → (optional housing Convolver) →
  small master worklet (limiter, clamp, recording tap, frame-exact) → destination.
- **F8 Crossfade (D18):** the stream bank uses the same modes as the clicks (+ ≤ 4
  high modes) and the same burst shape minus noise; no per-tooth fingerprint on the
  stream path at Wear 0; a mesh bank uses the smaller gear's modes; crossings re-arm
  only after 0.25 tooth of hysteresis.
- **F9 Acceptance criteria:** AC14 saves state at full precision; AC13 jitter is the
  standard deviation of inter-onset intervals; AC5 zeroes motor rotor inertia and
  friction; AC9 uses a `setOmega` test action; AC10 caps grab torque below drive so
  the test is not trivially passed; AC17 tests the pre-clamp signal; AC3 allows ±1
  event at window edges; AC18 names the controls it covers. Inspector shows radius
  read-only; timeline draws beat grid lines.
- **F10 Scope order:** undo/redo moves to P0 (JSON snapshots). ScriptProcessor
  fallback, double-mesh snap, full keyboard operation and the 200-machine fuzz test
  move down (20 hand-seeded machines). Build D12, D18, D27 first behind offline ACs.
- **F11 Onboarding:** open with a "Click to start sound" overlay and a one-line hint;
  `resume()` on visibility change and every gesture; shortcuts ignored while an input
  has focus; confirm before New.
- **F12 Build UX:** dragging a compound rotor moves the axle, Alt-drag detaches it;
  motor/spring/brake dropped on empty bench creates a bare hub axle; Play-mode hit
  zones: spring inner disc = wind, gear ring = grab, pendulum bob = nudge; refusal
  shown live as a red ghost before drop; resonators can't overlap parts; dragging
  from the tray in Play switches to Build; holding Shift temporarily switches tool.
  Main thread returns snapshot buffers to the worklet (no per-frame allocation).
  Mainspring winding counts forward drag only.

## 10. Build decisions (made while building; reasons given)

- **D33 One persistent modal bank per sound source** instead of a click-voice pool plus a
  separate whine stream. Clicks and whine are the same resonator, so the click-to-whine
  change (D18) can never jump in spectrum; it is a gain and jitter crossfade on one bank.
- **D34 Contact pulse and contact damping on mesh and ratchet banks.** Each event also
  adds an unresonated 0.4 ms pulse, and a fast mesh raises the bank's decay rate
  (`1 + max(0, rate − 15)/25`). Without them a fast train's pitch locked to the
  resonator's mode instead of the tooth rate (AC9b measured 17–25% off); with them
  the autocorrelation pitch tracks mesh rate within 1%.
- **D35 Speed-mode motor is a DC-motor droop**, `τ = ff + cap·clamp((ω_t − ω)/(0.5|ω_t| + 2))`,
  not a stiff servo, so a hand can drag it down by the ≥ 30% AC10 asks for and it
  recovers in about 20 ms.
- **D36 Grab torque cap:** 0.8 × available drive on a driven train (QA); on an undriven
  train the hand uses `I_e · 600 rad/s²` so spinning a loose gear works. An earlier
  `max(...)` form let the hand stop a driven train dead, against QA.
- **D37 Bearing friction scales with inertia:** `μ = 1.5e-6 + 4·I` N·m per axle,
  viscous 2e-8. A flat μ made light gears stop in about 1 s and heavy ones run on; the
  scaled form gives a 400/s flick on Two Gears about a 5 s coast-down.
- **D38 3 ms scheduling lookahead** for events, so wear jitter can move an onset earlier
  as well as later.
- **D39 Axles are derived** from parts sharing x,y exactly, not stored as ids, so JSON
  stays flat and moving a compound moves every rotor on it.
- **D40 Cam and ratchet direction "auto"** follow the drive's direction.
- **D41 Silent main-thread engine** runs the same engine code before sound is started and
  wherever AudioWorklet is missing, so the bench animates behind the start overlay; its
  state is handed to the worklet on start.
- **D42 Pendulum length** = 2r + 56 px on screen (visual only; the period is set by beat).
- **D44 Review fixes (reviewer pass 1).**
  - Inspector edits keep their controls and focus; the inspector rebuilds only on a change
    of kind or when focus leaves.
  - Loaded files are validated: ids must be `[A-Za-z0-9_-]{1,32}`; every field is clamped
    to the inspector's ranges and options; unknown housing falls back to open; at most
    200 parts; the file is compiled before it replaces the bench. The DOM helper writes
    text, not markup.
  - Undo/redo restore macros, knobs, housing and master volume as well as parts, and
    re-phase moved gears.
  - Loading a machine without saved angles phases every mesh breadth-first, so teeth
    interleave (D6).
  - Brake knob enables as soon as a brake is added; `pointercancel` ends a grab; wobble and
    field shake honour `prefers-reduced-motion`; bank event queues compact while busy.
  - Autosave copies the previous session's bench to `mechanism-synth:previous` on startup,
    so editing before pressing Restore can't overwrite it.
- **D52 MIDI clock mapping:** `getOutputTimestamp()` jitters by about 0.07 ms in Chromium (with
  `performance.now()` at 0.1 ms resolution), so the audio→performance offset is a running mean
  (then a slow follower) that resets only on a jump of more than 5 ms. A per-note lookup gave
  0.2 ms of timing spread.
- **D53 Timeline is cleared when the worklet takes over** from the silent pre-start engine. The two
  run on different clocks, and mixing them showed doubled ticks and a doubled BPM.
- **D43 Tests:** `tests/acceptance.cjs` (AC1–AC17; `--realtime` adds AC15) and
  `tests/ui.cjs` (pointer-driven build/grab/undo with screenshots).

## 11. Batch 2: tempo, mute/solo, MIDI out, Evolve (requested by the user 2026-12-24)

Goal: make the instrument easier to play with others and to leave running. The user chose
these four from a list of options; Randomize, more presets and scale snap stay in Open
questions for a later batch.

### Decisions

- **D45 Main pulse.** The tempo shown is the rate of one event source, the *pulse*.
  - **Auto choice:**
    1. The escapement if there is one.
    2. Otherwise the busiest discrete source that strikes something (pin or cam) at
       0.5–12 events/s.
    3. Otherwise the busiest other discrete source (ratchet, or a mesh below the whine
       threshold).
  - **Override:** the machine inspector can pin the pulse to any row. The choice is saved
    in the model as `pulse` (`"auto"` or a source key).
  - *Reason:* a clock's tick is what people count. On a geared machine the pins are the
    rhythm; a 36 Hz mesh is a pitch, not a tempo.
- **D46 Tempo is measured, not computed.** BPM = 60 / median of the pulse's last 4
  inter-onset intervals (8 reacted too slowly: a held train still read full speed after 2 s) (engine timestamps, so sample-exact). It shows "—" when the pulse
  has been silent for longer than max(2 s, 2.5 × its interval), or is in whine. The auto pulse is
  sticky: it stays on the chosen source while that source still sounds (within 3 s), so a grab
  or stall does not swap it.
  - *Reason:* a spring clock slows as it runs down and a grabbed train slows. The readout
    must show what you hear, not the nominal speed.
- **D47 Set speed from a target BPM** (inspector field "Tempo BPM" on the pulse part, and
  on the machine inspector for the pulse).
  - **Escapement pulse:** sets `beat = BPM/60`.
  - **Motor-driven pulse in speed mode:** sets each speed-mode motor on the train to the rpm
    that gives the target through its own ratio (for one motor, the same as scaling its rpm by
    `target / nominal`; with several, it keeps them in agreement). The nominal rate comes from the gear ratios:
    `events/s = |k_src / k_motor| · rpm/60 · mult`. It is clamped to the motor's
    0–600 rpm; if the clamp bites, the field flashes and shows the reachable BPM.
  - **Spring-driven trains without an escapement, torque-mode motors and undriven
    trains:** the field is read-only, with a reason. Their speed is set by load, not by a
    setting.
  - It is one undoable edit.
- **D48 Mute and solo per timeline row.**
  - Each row's label column has M and S toggles. The keyboard reaches them through the
    timeline (focusable; Up/Down chooses a row, `M` mutes, `S` solos, `0` clears all).
  - **Rules:** if any row is soloed, only soloed rows sound; otherwise every unmuted row
    sounds. Under solo, sounds with no row (motor hum, winding clicks, overload clunks)
    are silent too. Striking a bell by hand always sounds.
  - **Mixer only:** mute/solo never changes physics, event detection or the random
    streams, so the event log is identical with any mix (needed for MIDI and
    determinism). A silenced source skips its bank excitation; muted rows' ticks are
    drawn at 30% opacity.
  - The mix is saved in the model (`mute`, `solo`: arrays of source keys). Keys that no
    longer exist are dropped after every compile, so a reused part id can't inherit an old
    mute. Mix, pulse and Evolve rate are session settings: Undo and Redo keep the current ones.
  - Winding clicks and clunks follow their train's strain row.
- **D49 MIDI out.**
  - The MIDI button opens a small panel: output port (None or each port), MIDI delay
    (0–200 ms, default 40), Learn brake CC (the old behaviour), and a "notes off" panic
    button.
  - **Note mapping:**
    - pins and cams that strike a bell, plate or box send the target's pitch as the
      nearest note (`69 + 12·log2(f/440)`) on channel 1;
    - unpitched sources go on channel 10 with General MIDI percussion notes: tick 76,
      tock 77, ratchet 69, mesh 42, untargeted pin 75, untargeted cam 36;
    - creaks and rattles send nothing.
  - **Velocity** = `round(clamp(sqrt(level), 0.05, 1) · 127)`; note length 60 ms.
  - Sources in whine (> 25 events/s) send nothing, so a fast train cannot flood the
    port. Muted rows send nothing; MIDI follows the mix.
  - **Timing:** engine time maps to audio-context time exactly (the worklet reports the
    offset), then to `performance.now()` through `getOutputTimestamp()` averaged as in D52.
    Without the worklet, it falls back to the least-delayed snapshot of the last 2 s.
    Each note is scheduled with `output.send(data, ts)` at that time plus the MIDI delay,
    so relative timing stays sample-exact and is not affected by snapshot jitter.
  - The port choice is not saved in the machine file (it belongs to the computer).
- **D50 Evolve.**
  - A fourth footer knob, *Evolve*, sets 0–30 changes per minute; 0 is off.
  - **What a step does:** picks one part and changes one setting. It never moves, adds or
    removes parts, so the machine stays valid and recognisable. Possible changes:
    - bell, plate or box pitch by a just interval (9/8, 6/5, 5/4, 4/3, 3/2, up or down,
      within 80–4000 Hz);
    - resonator decay or material;
    - gear pins ±1 (0–4) or material;
    - motor rpm by ×4/3, ×3/2, ×3/4 or ×2/3, kept within 0.5–2× of its rpm when Evolve
      was turned on;
    - escapement beat ±10%, again within 0.5–2× of its start;
    - cam lobes ±1.
  - **Safety and determinism:** every candidate is checked with `analyze` and compile;
    a step tries up to 8 candidates. The PRNG is seeded from `seed + step count`, so the
    same machine and seed evolve the same way.
  - **Undo:** all steps since Evolve was turned on form one undo entry, so one Undo
    returns to the machine as it was. An Undo while Evolve runs also turns Evolve off;
    otherwise the next step would change the machine again. A manual edit starts a new entry.
  - Evolve also steps from engine snapshots while the tab is hidden, so it keeps going in
    the background.
  - **Feedback:** the changed part flashes on the bench and the hint bar names the
    change (e.g. "Evolve: bell p4 1320 → 1485 Hz").
  - The knob value is saved as `evolve`.
- **D51 File format** stays version 1. `pulse`, `mute`, `solo` and `evolve` are optional
  fields; older files load with their defaults.

### Acceptance criteria

- [x] **AC19** Tempo readout:
  - Two Gears auto pulse is the 12T pin and reads 180 ± 0.5 BPM;
  - Mantel Clock reads 120 ± 1 BPM;
  - pinning the pulse to the 18T pin reads 120 ± 0.5 BPM;
  - a grab or brake that slows the train lowers the reading within 2 s.
- [x] **AC20** Set speed from BPM:
  - Two Gears, target 120 on the 12T: motor rpm becomes 120, and a 10 s offline render
    gives 20 ± 1 12T pin events;
  - Mantel Clock, target 90: `beat` = 1.5;
  - a spring train without an escapement shows the field read-only;
  - a target that needs more than 600 rpm is clamped and flagged;
  - each change is one Undo.
- [x] **AC21** Mute/solo:
  - for every preset, the offline event log is byte-identical for no mix, all muted and
    one soloed;
  - all muted gives silence (RMS < −100 dBFS after the first 0.2 s tail; hum off, as hum has no
    row and only solo silences it);
  - soloing row X gives sample-identical audio to muting every row but X (with hum off);
  - the mix survives save/load;
  - the timeline toggles work by mouse and by keyboard.
- [x] **AC22** MIDI out (fake output in the test):
  - Two Gears for 4 s sends one note-on per pin event, channel 1;
  - the 1320 Hz bell maps to note 88 and the 520 Hz plate to note 72;
  - every sent timestamp keeps a constant offset from its engine onset, within 0.1 ms
    (measured spread 0.006–0.008 ms);
  - every note-on has a note-off 60 ms later;
  - muted rows and whining sources send nothing;
  - with no output chosen, nothing is sent and nothing throws.
- [x] **AC23** Evolve:
  - 200 steps on every preset keep `analyze` and compile ok, never move a part, keep
    every value within its inspector range, and are identical on two runs with the same
    seed;
  - in the live UI, Evolve at 30/min changes the model within 5 s, flashes the part and
    names the change;
  - one Undo restores the pre-Evolve machine.
- [x] **AC24** No regressions: AC1–AC17 and `tests/ui.cjs` still pass. No console errors.
  The footer and toolbar still fit at 1100×680 and 1440×900.
