[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Masque999/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Masque999/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

# Cinder Skies — Ring Runner

An original browser flight game: take off from a valley airstrip, thread
eight air-race rings in order over hills, a lake and a snow-rimmed ridge,
then bring the little orange-tipped monoplane home and land her gently.

## Play

Serve the `game/` folder with any static HTTP server and open `index.html`
in a desktop browser. No build step, no network, no libraries — the 3D
projection, terrain, aircraft and instruments are all hand-drawn on
Canvas 2D.

## Controls

- **Shift / Ctrl** or **mouse wheel** — throttle up / down
- **W / S** or **↑ / ↓** — pitch (pull up to rotate at ~66 kt)
- **A / D** or **← / →** — bank and turn (rudder steering on the ground)
- **Mouse** — steer toward the cursor
- **C** — chase / cockpit camera (live attitude, airspeed, altimeter, RPM)
- **Space** — brake · **P** — pause · **R** — restart · **M** — mute

## Sorties

1. **Valley Circuit** — eight generous rings in daylight.
2. **Low and Fast** — smaller rings flown low at golden hour, thinner fuel.
3. **Dusk Delivery** — last light, least fuel, beacon-lit gates.

Fuel burns with throttle, the wing stalls below ~52 kt, hard arrivals bend
the hull, and an empty tank means gliding home. Score rewards centred
rings, a landing you can walk away from smiling, time in hand, and fuel
and hull to spare.

## Layout

- `game/index.html`, `game/style.css` — page shell
- `game/src/world.js` — valley, runway, ring courses, scenery
- `game/src/flight.js` — flight model, stall, landing judgement
- `game/src/render.js` — projection, terrain, rings, aircraft, cockpit
- `game/src/hud.js` — compass, tapes, minimap, menus
- `game/src/main.js` — states, input, engine audio, scoring
- `main.ts` — copies `game/` and `screenshots/` to the output directory
  and writes `dossier.json` via `vendor/makefun-game.ts`
