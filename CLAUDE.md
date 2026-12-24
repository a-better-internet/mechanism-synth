# Mechanism Synth — agent rules

A browser instrument: build clockwork machines from gears, springs, escapements,
ratchets and cams, and hear them. Source brief: `docs/Mechanism_Synth_Brief.pdf`.

## Before and after every piece of work

- **Read `SPEC.md` before starting.** It holds goals, decisions, reasons and
  acceptance criteria. Do not build against anything the spec does not say.
- **Update `SPEC.md` after finishing.** Record new decisions with their reasons,
  tick acceptance criteria that now pass, and move anything left undone to
  "Open questions" or "Known gaps".
- Build with a single builder while the app is one file. Do not run editing
  agents in parallel on `index.html`.
- After a build, run the `reviewer` subagent (`.claude/agents/reviewer.md`),
  fix what it finds, then report what changed and what is still open.

## Code rules

- **One file:** the whole app is `index.html`, opened directly from disk
  (`file://`) or any static server. No build step, no bundler, no npm runtime deps,
  no CDN imports, no external fonts.
- **No samples.** Every sound is synthesised at run time (modal resonators,
  noise, oscillators). Impulse responses for housings are generated in code.
- Plain modern JavaScript (ES2020+), no frameworks. Organise the script into
  clearly headed sections: `CONFIG`, `MODEL` (parts, machine graph),
  `PHYSICS`, `AUDIO`, `RENDER`, `UI`, `PRESETS`, `IO` (save/load/export).
- The physics + audio engine runs in an **AudioWorklet** created from a Blob URL
  built from an inline string, so the single-file rule holds. Fixed physics
  sub-steps (target 2 kHz); events are timestamped to the sample.
- Main thread owns the editable machine model; it posts the compiled machine to
  the worklet and receives back state snapshots (angles, velocities, events) for
  rendering. Never block the audio thread on main-thread work.
- Simulation must be stable: clamp velocities, latch stalls, guard against NaN,
  and cap voices per part.
- Deterministic jitter: use a seeded PRNG, never `Math.random()` in the engine.
- Keep functions small and named for what they do. Comment the physics and DSP
  maths where it is not obvious; do not comment the obvious.
- The machine serialises to plain JSON (version field included) and presets are
  stored as that same JSON.

## Visual rules

- **Mood:** a dark watchmaker's workbench under a warm lamp. Brass, steel and
  iron parts on a dark walnut/charcoal surface.
- **Palette (CSS custom properties):**
  - `--bg` `#1d1a16` (bench charcoal), `--panel` `#26221c`, `--panel-2` `#2f2a22`
  - `--ink` `#ece4d6` (primary text), `--ink-dim` `#a39886`
  - `--brass` `#b8862f` (accent, matches the brief), `--brass-hi` `#e0b25a`
  - `--steel` `#9aa3ab`, `--iron` `#5d5a55`, `--wood` `#8a5a33`, `--plastic` `#c9584a`
  - `--flash` `#fff1c2` (contact flashes), `--danger` `#d9573f` (stall, refuse)
- **Type:** system UI stack for controls; a monospace stack
  (`ui-monospace, Menlo, Consolas, monospace`) for numbers, rates and the
  timeline. Numbers use tabular figures.
- **Layout (from the brief):** left parts tray + presets, centre workbench
  canvas, right inspector, bottom timeline lane with macros (brake, drive, wear),
  master meter, record/export. The bench takes all remaining space.
- Parts are drawn on `<canvas>` with real teeth, visible rotation, a flash at each
  contact, and a rotation-rate label. Material is readable from colour.
- Feedback for every interaction: ghost preview while dragging, snap highlight
  when a mesh will form, a red wobble when a placement is refused.
- Controls are compact (12–13 px labels), with clear hover and focus states, and
  every control reachable by keyboard. Respect `prefers-reduced-motion` for
  decorative animation only (the machine itself always animates).
- No emoji in the UI. Icons, if any, are inline SVG.

## Verifying

- Open `index.html` in headless Chromium (Playwright is pre-installed) to check
  for console errors and take screenshots; show before-and-after screenshots for
  UI changes.
- Audio cannot be heard in this environment: verify timing and rhythm from the
  engine's event log (e.g. the 12:18 gear pins firing 3:2), and render audio
  offline where useful to check levels and that output is not silent or clipped.
