Build a complete, production-ready mobile web game called "Scoop Sort" — an endless 
ice-cream sorting puzzle (water-sort mechanic, reskinned with waffle cones and ice cream 
scoops). Build the entire game end-to-end, runnable with `npm install && npm run dev`.

IMPORTANT: Keep it simple and focused. It is ONLY this sorting game. No accounts, no 
shop, no ads, no timers, no extra modes, no feature bloat.

## Stack & constraints
- React + TypeScript + Vite. No game engine, no UI library, no backend.
- No external image/audio assets — all visuals are CSS/SVG, all sounds are synthesized 
  with the Web Audio API.
- Render cones/scoops as DOM + CSS. One fixed full-screen <canvas> overlay 
  (pointer-events: none) for particles.
- Persistence via localStorage (versioned key, try/catch wrapped, corruption-safe).
- Fonts: "Baloo 2" (display) + "Nunito" (body) via Google Fonts with system fallbacks.
- Keep game logic as pure functions in src/game/ (no React imports): board types, 
  move validation, win/deadlock detection, level generator, storage.

## Core rules (implement EXACTLY)
1. Each cone holds max 4 scoops. Board = array of stacks, index 0 = bottom.
2. Tap a cone → select it and lift the ENTIRE contiguous run of same-flavor scoops 
   from the top (multi-scoop move, like Magic Sort).
3. Tap a destination → legal iff destination is empty OR its top flavor matches, AND 
   it has free space. Move min(runLength, freeSpace) scoops.
4. Tap the selected cone again → cancel selection.
5. Invalid destination → shake animation + soft error sound, keep selection.
6. Level complete when EVERY cone is empty or contains only one flavor.
7. After each move, detect hard deadlock (no legal move between any pair of cones). 
   If stuck and not won → "No moves left" overlay with Undo and Restart.

## Endless mode, difficulty curve, level tracking
- Single endless mode. Level starts at 1, increments forever, saved and shown in HUD.
- Flavor count: flavors = Math.min(12, 3 + Math.ceil((level - 1) / 2)) 
  → L1: 3 flavors, L2–3: 4, L4–5: 5 ... L18+: 12. Always exactly 2 empty cones. 
  Capacity always 4.
- Difficulty label in HUD: 3–4 "Sunny", 5–6 "Classic", 7–8 "Tricky", 9–10 "Expert", 
  11–12 "Master".
- Every level is randomly generated AND guaranteed solvable. Use reverse-scramble 
  generation:
  - Start solved: each flavor fills one cone (4 scoops) + 2 empty cones.
  - Repeat N steps (N ≈ 40 + flavors*14 + level*2, cap ~260): pick cone X whose top 
    run is flavor F with length r; choose m in 1..r; move m scoops of F from X onto 
    cone Y where: space(Y) ≥ m, top(Y) ≠ F (empty counts), and after removal X's top 
    is still F OR X becomes empty (i.e. m < r, or m == r and X had exactly r scoops). 
    Never immediately reverse the previous step.
  - These constraints make every scramble step exactly invertible by a legal forward 
    move → the final board is provably solvable. Do NOT skip these constraints.
  - Accept only if: no cone is full single-flavor at start, and ≥ ~60% of cones contain 
    2+ flavors. Otherwise extend scrambling / regenerate (bounded attempts, then accept 
    best — never block gameplay).
- Restart resets the CURRENT level to its stored initial layout (same puzzle), moves = 0, 
  history cleared. "Next Level" generates a fresh random board.

## Persistence
Save after every mutation: level, current board, initial board, move count, undo history, 
totalScoopsServed, muted, tutorialSeen. On reload, resume mid-level exactly where the 
player left off. Validate shape on load; on corruption start fresh without crashing.

## Controls — minimal, always visible
- Sound toggle top-right: ON by default, shows current state, persisted, mutes everything.
- Undo: unlimited, restores previous board AND previous move count, disabled when empty.
- Restart level.
- HUD: level number, difficulty tag, move counter. Nothing else.

## Flavors (12, introduced in this order — early ones maximally distinct)
1 Strawberry #ff7bac (white sprinkles) · 2 Blueberry #5b6ee8 · 3 Mango #ff9f2e · 
4 Mint Chip #6fe0b2 (dark chips) · 5 Grape #9b5de5 · 6 Chocolate #7c4a2d (drizzle) · 
7 Lemon #ffd93d · 8 Cherry #f43f5e (drizzle) · 9 Blue Moon #4cc9f0 · 10 Matcha #3f9d5a · 
11 Cookies & Cream #e8e4ef (cookie bits) · 12 Vanilla #f7e8c3
- Scoops: glossy blob shape (irregular border-radius), radial-gradient highlight, 
  per-flavor topping pattern (chips/drizzle/sprinkles in CSS) so flavors are 
  distinguishable beyond color alone (color-blind friendly).
- Cone becomes full single-flavor → cherry pops on top + sparkle burst + chime + 
  toast "🍨 {Flavor} served!".

## Art direction — ice-cream parlour, bold and cohesive
- Warm cream base #fff3e0, strawberry/mint/mango accents, chocolate-brown text #4a2c2a. 
  No default grays anywhere.
- Scalloped strawberry-and-cream awning strip across the top (pure CSS).
- Waffle cones: clip-path triangle with crosshatched repeating-linear-gradients + rim.
- Ambient background: slow-drifting pastel blobs, subtle SVG grain, a few floating 
  sprinkles. Cheap, behind everything.
- Chunky rounded display font; candy-style 3D buttons (gradient + darker bottom border, 
  press-down effect).
- Feedback on every action: selection lift + gentle bob, soft glow ring on valid 
  targets, shake on invalid, scoops fly in an arc between cones (stagger ~55ms per 
  scoop, 250–400ms flight), squash-and-stretch landing, crumb particles per landing, 
  confetti on win.
- Respect prefers-reduced-motion: skip flights/confetti, keep instant moves + sound.

## Sound design (Web Audio, synthesized, no files)
- Lazy AudioContext created/resumed on first user gesture (iOS-safe). Master gain; 
  mute = gain 0.
- Plop on each scoop landing: sine pitch-drop ~420→120 Hz over ~0.12s + tiny filtered 
  noise burst; slight pitch variation per scoop in a multi-move.
- Soft pluck on pickup, low thud on invalid, two-note chime on cone complete, short 
  cheerful pentatonic jingle on win, tiny click on buttons.
- Every sound tied to a visible event. Optional navigator.vibrate(8) on landing.

## Layout / responsive (critical)
- Mobile-first; must work great on iPad/tablets and desktop. 100dvh shell, safe-area 
  insets, no page scroll — board scrolls internally only if unavoidable, with 
  palette-styled scrollbars.
- Dynamically compute grid columns + scoop size from available board width/height and 
  cone count so ALL cones fit without scrolling whenever possible (up to 14 cones → 
  ≤3 rows on phones). Min tap target ≈ 44px; cap scoop size ~68px on tablets. 
  Recompute on resize/orientation change.
- touch-action: manipulation, no tap highlight, no text selection, no long-press 
  callout on the board.

## Interaction engineering
- Lock input during flight (~350ms). Commit the model immediately, animate visual 
  clones (Web Animations API) from source rects to destination rects, reveal real 
  scoops per landing with plop. Fallback to instant move if WAAPI unavailable.
- Particle canvas: single rAF loop that stops when no particles alive, DPR capped at 2, 
  particle count capped ~250. No leaked loops/listeners/timers across level changes.
- Win flow: confetti + jingle → overlay card ("Level N cleared!", moves used, scoops 
  served this level, running total) with big "Next Level" and secondary "Replay".
- First-run coach hint ("Tap a cone to lift scoops → tap another to stack matching 
  flavours") that disappears after the first successful move, persisted.
- Accessibility: cones are real buttons with aria-labels listing contents, 
  focus-visible styles, aria-live announcements for moves and level completion.

## Definition of done — verify all of these before finishing
- Fresh load → Level 1 with 3 flavors, playable immediately.
- Full loop works: play → win overlay → Next Level → harder board → reload page → 
  resumes exact state.
- Undo, restart, mute all work and persist; restart reproduces the same layout.
- Generated boards are always solvable; deadlock overlay appears only when truly no 
  legal moves exist.
- No console errors; resize/rotate keeps every cone visible and tappable; repeated 
  levels don't duplicate rAF loops or listeners.