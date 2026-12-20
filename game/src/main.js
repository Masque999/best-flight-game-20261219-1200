// Cinder Skies — Ring Runner. Game states, input (keyboard + mouse), engine
// audio, scoring and the main loop. ?shot=1..4 poses the plane for the
// maker's screenshots; normal play never uses it.

import { SORTIES, scatterTrees, scatterClouds, terrainHeight } from './world.js';
import { createPlane, stepFlight, threadedRing, gradeLanding } from './flight.js';
import {
  makeCamera, projector, drawSky, drawTerrain, drawRunway, drawBuildings,
  drawTrees, drawClouds, drawRings, drawPlaneChase, drawCockpit,
} from './render.js';
import { drawHud, drawMenu, drawDebrief, drawPaused } from './hud.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const trees = scatterTrees(900);
const clouds = scatterClouds(46);

const game = {
  state: 'menu',           // menu | flying | paused | debrief
  sortieIndex: 0,
  sortie: SORTIES[0],
  plane: createPlane(SORTIES[0].fuel),
  camera: 'chase',
  nextRing: 0,
  score: 0,
  elapsed: 0,
  time: 0,
  message: '',
  messageUntil: 0,
  won: false,
  endLine: '',
  debriefRows: [],
  ringSplits: [],
  bestScore: Number(localStorage.getItem('cinder-skies-best') || 0),
};

const keys = new Set();
const mouse = { x: 0, y: 0, active: false, seenAt: -10 };

function say(text, seconds = 2.6) {
  game.message = text;
  game.messageUntil = game.time + seconds;
}

function startSortie(index) {
  game.sortieIndex = index;
  game.sortie = SORTIES[index];
  game.plane = createPlane(game.sortie.fuel);
  game.nextRing = 0;
  game.score = 0;
  game.elapsed = 0;
  game.ringSplits = [];
  game.state = 'flying';
  say('Throttle up with SHIFT — rotate at 66 kt', 4);
  ensureAudio();
}

function endSortie(won, endLine, landing) {
  game.state = 'debrief';
  game.won = won;
  game.endLine = endLine;
  const p = game.plane;
  const timeBonus = won ? Math.max(0, Math.round((game.sortie.timePar - game.elapsed) * 12)) : 0;
  const fuelBonus = won ? Math.round(p.fuel * 9) : 0;
  const hullBonus = won ? Math.round(p.hull * 6) : 0;
  const landingPoints = landing ? landing.points : 0;
  game.score += timeBonus + fuelBonus + hullBonus + landingPoints;
  if (game.score > game.bestScore) {
    game.bestScore = game.score;
    localStorage.setItem('cinder-skies-best', String(game.bestScore));
  }
  const mins = Math.floor(game.elapsed / 60), secs = Math.floor(game.elapsed % 60);
  game.debriefRows = [
    ['Rings threaded', `${game.nextRing} / ${game.sortie.rings.length}`],
    ['Sortie time', `${mins}:${String(secs).padStart(2, '0')}  (par ${Math.floor(game.sortie.timePar / 60)}:${String(game.sortie.timePar % 60).padStart(2, '0')})`],
    ['Landing', landing ? `${landing.label}  +${landingPoints}` : '—'],
    ['Time bonus', `+${timeBonus}`],
    ['Fuel & hull bonus', `+${fuelBonus + hullBonus}`],
    ['SCORE', game.score.toLocaleString('en-US')],
    ['Best score', game.bestScore.toLocaleString('en-US')],
  ];
  playChime(won ? [523, 659, 784, 1047] : [392, 330, 262]);
}

// --- audio: a little two-oscillator engine and soft chimes, no files --------
let audio = null;
function ensureAudio() {
  if (audio) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
  try {
    const actx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = actx.createOscillator(); osc.type = 'sawtooth';
    const sub = actx.createOscillator(); sub.type = 'triangle';
    const filter = actx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
    const gain = actx.createGain(); gain.gain.value = 0;
    osc.connect(filter); sub.connect(filter); filter.connect(gain); gain.connect(actx.destination);
    osc.start(); sub.start();
    audio = { ctx: actx, osc, sub, filter, gain, muted: false };
  } catch { audio = null; }
}
function updateAudio() {
  if (!audio) return;
  const p = game.plane;
  const on = game.state === 'flying' && !audio.muted && !p.engineOut;
  const rpm = 42 + p.throttle * 96 + p.speed * 0.22;
  audio.osc.frequency.setTargetAtTime(rpm, audio.ctx.currentTime, 0.08);
  audio.sub.frequency.setTargetAtTime(rpm / 2, audio.ctx.currentTime, 0.08);
  audio.filter.frequency.setTargetAtTime(300 + p.throttle * 900, audio.ctx.currentTime, 0.1);
  audio.gain.gain.setTargetAtTime(on ? 0.028 + p.throttle * 0.05 : 0, audio.ctx.currentTime, 0.12);
}
function playChime(notes) {
  if (!audio || audio.muted) return;
  notes.forEach((freq, i) => {
    const osc = audio.ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = freq;
    const gain = audio.ctx.createGain();
    const t0 = audio.ctx.currentTime + i * 0.13;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
    osc.connect(gain); gain.connect(audio.ctx.destination);
    osc.start(t0); osc.stop(t0 + 0.6);
  });
}

// --- input -------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (game.state === 'menu') {
    if (e.code === 'Digit1') game.sortieIndex = 0;
    if (e.code === 'Digit2') game.sortieIndex = 1;
    if (e.code === 'Digit3') game.sortieIndex = 2;
    if (e.code === 'Enter') startSortie(game.sortieIndex);
  } else if (game.state === 'debrief') {
    if (e.code === 'Enter') startSortie(game.sortieIndex);
    if (e.code === 'Escape') { game.state = 'menu'; resetBackdrop(); }
  } else {
    if (e.code === 'KeyC') game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
    if (e.code === 'KeyM') { ensureAudio(); if (audio) audio.muted = !audio.muted; }
    if (e.code === 'KeyR') startSortie(game.sortieIndex);
    if (e.code === 'KeyP') game.state = game.state === 'paused' ? 'flying' : 'paused';
    if (e.code === 'Escape') { game.state = 'menu'; resetBackdrop(); }
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
  mouse.active = true;
  mouse.seenAt = game.time;
});
canvas.addEventListener('pointerdown', () => {
  ensureAudio();
  if (game.state === 'menu') startSortie(game.sortieIndex);
  else if (game.state === 'debrief') startSortie(game.sortieIndex);
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (game.state === 'flying') {
    game.plane.throttle = Math.min(1, Math.max(0, game.plane.throttle - Math.sign(e.deltaY) * 0.07));
  }
}, { passive: false });

function readInput(dt) {
  let pitch = 0, roll = 0, throttleDelta = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) pitch += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) pitch -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) roll += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) roll -= 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleDelta += dt * 0.55;
  if (keys.has('ControlLeft') || keys.has('ControlRight')) throttleDelta -= dt * 0.7;
  // Mouse steering blends in when the pointer has moved recently: push the
  // nose toward the cursor, bank toward its horizontal offset.
  if (mouse.active && game.time - mouse.seenAt < 4 && game.state === 'flying') {
    const dead = 0.07;
    if (Math.abs(mouse.x) > dead) roll += (mouse.x - Math.sign(mouse.x) * dead) * 1.5;
    if (Math.abs(mouse.y) > dead) pitch += -(mouse.y - Math.sign(mouse.y) * dead) * 1.25;
  }
  const clamp11 = (v) => Math.max(-1, Math.min(1, v));
  return { pitch: clamp11(pitch), roll: clamp11(roll), throttleDelta, brake: keys.has('Space') };
}

// --- simulation step ---------------------------------------------------------
function simulate(dt) {
  const p = game.plane;
  const prev = { x: p.x, y: p.y, z: p.z };
  const events = stepFlight(p, readInput(dt), dt);
  game.elapsed += dt;

  if (game.nextRing < game.sortie.rings.length) {
    const ring = game.sortie.rings[game.nextRing];
    if (threadedRing(prev, p, ring)) {
      const centred = 1 - Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z) / (ring.radius * 1.6);
      const points = 1000 + Math.max(0, Math.round(centred * 400));
      game.score += points;
      game.ringSplits.push(game.elapsed);
      game.nextRing += 1;
      playChime([880, 1319]);
      say(game.nextRing >= game.sortie.rings.length
        ? `Final ring +${points} — bring her home and land!`
        : `Ring ${game.nextRing} threaded +${points}`);
    }
  }
  if (events.stalledNow) playChime([196, 196]);
  if (events.scraped && !events.crashed) say(`Heavy contact — hull ${Math.round(p.hull)}%`);
  if (events.crashed) {
    endSortie(false, p.hull <= 0 ? 'The airframe gave up.' : 'She went in hard.', null);
    return;
  }
  if (events.touchedDown && game.nextRing >= game.sortie.rings.length) {
    const landing = gradeLanding(events.touchedDown);
    if (events.touchedDown.onStrip && p.speed < 58) {
      endSortie(true, `${landing.label} — welcome home, pilot.`, landing);
    } else if (!events.touchedDown.onStrip) {
      say('That is not the strip — go around if you can');
    }
  }
  // Parked and out of fuel with rings still out there: sortie over.
  if (!p.airborne && p.speed < 2 && p.engineOut && game.elapsed > 20) {
    endSortie(false, 'Out of fuel on the valley floor.', null);
  }
}

function resetBackdrop() {
  game.sortie = SORTIES[game.sortieIndex];
  game.plane = createPlane(game.sortie.fuel);
  poseBackdrop();
}

// Menu backdrop: the plane cruising toward ring 1, so the title sits over
// live scenery instead of a blank page.
function poseBackdrop() {
  const p = game.plane;
  const r = game.sortie.rings[0];
  p.x = r.x * 0.25; p.z = r.z + 620; p.y = r.y + 26;
  p.heading = Math.atan2(r.x - p.x, -(r.z - p.z));
  p.pitch = -0.02; p.roll = 0.22; p.speed = 62; p.throttle = 0.72;
  p.airborne = true;
  game.nextRing = 0;
}

// Screenshot poses (?shot=1..4): real game states, frozen for the camera.
function poseShot(n) {
  const sortie = SORTIES[n === 4 ? 1 : 0];
  game.sortie = sortie;
  game.sortieIndex = n === 4 ? 1 : 0;
  game.plane = createPlane(sortie.fuel);
  const p = game.plane;
  game.state = 'flying';
  // Place the plane behind a ring, on its approach axis, slightly offset so
  // the gate reads as a hoop to fly through rather than a flat circle.
  const behindRing = (r, dist, side, above) => {
    const fx = Math.sin(r.heading), fz = -Math.cos(r.heading);
    const rx = Math.cos(r.heading), rz = Math.sin(r.heading);
    p.x = r.x - fx * dist + rx * side;
    p.z = r.z - fz * dist + rz * side;
    p.y = r.y + above;
    p.heading = Math.atan2(r.x - p.x, -(r.z - p.z));
  };
  if (n === 1) {
    // Climbing away over the strip, ring 1's gold gate filling the view.
    p.x = 0; p.z = -640; p.y = 96; p.heading = 0; p.pitch = 0.1; p.roll = 0.1;
    p.speed = 54; p.throttle = 1; p.airborne = true; p.fuel = sortie.fuel - 6;
    game.nextRing = 0; game.score = 0; game.elapsed = 24;
    say('Climbing out — thread the gold ring ahead', 99);
  } else if (n === 2) {
    // Banked in the valley, lined up on ring 3 over the patchwork fields.
    behindRing(sortie.rings[2], 430, -70, 26);
    p.pitch = -0.02; p.roll = 0.4; p.speed = 63; p.throttle = 0.78;
    p.airborne = true; p.fuel = sortie.fuel - 31; p.hull = 94;
    game.nextRing = 2; game.score = 2680; game.elapsed = 74;
    say('Ring 3 ahead — hold the bank, watch the speed', 99);
  } else if (n === 3) {
    // Cockpit on final approach: strip, lights and instruments lit.
    game.camera = 'cockpit';
    p.x = 14; p.z = 1050; p.y = 104; p.heading = -0.015;
    p.pitch = -0.08; p.roll = -0.05; p.speed = 43; p.throttle = 0.34;
    p.airborne = true; p.fuel = 38; p.hull = 88;
    game.nextRing = sortie.rings.length; game.score = 9840; game.elapsed = 196;
    say('Final approach — all rings done, land her gently', 99);
  } else {
    // Golden-hour sortie, low over the hills toward a small ring.
    behindRing(sortie.rings[4], 460, 80, 40);
    p.pitch = -0.04; p.roll = -0.32; p.speed = 72; p.throttle = 0.92;
    p.airborne = true; p.fuel = sortie.fuel - 26; p.hull = 100;
    game.nextRing = 4; game.score = 5210; game.elapsed = 96;
    say('Low and fast — ring 5 over the ridge', 99);
  }
  game.time = 12.4; // fixed phase for lights, beacon pulse and prop blur
}

function render() {
  const p = game.plane;
  const cam = makeCamera(p, game.camera, game.time);
  const project = projector(cam, W, H);
  drawSky(ctx, W, H, game.sortie.sky, cam, game.time);
  drawTerrain(ctx, project, cam, game.sortie.sky);
  drawRunway(ctx, project, game.time);
  drawBuildings(ctx, project, cam);
  drawTrees(ctx, project, trees, cam);
  drawRings(ctx, project, game.sortie.rings, game.nextRing, p, game.time);
  drawClouds(ctx, project, clouds, game.time);
  if (game.camera === 'cockpit') drawCockpit(ctx, W, H, p, game.time);
  else drawPlaneChase(ctx, W, H, p, game.time);
  if (game.state === 'menu') drawMenu(ctx, W, H, SORTIES, game.sortieIndex);
  else {
    drawHud(ctx, W, H, game);
    if (game.state === 'paused') drawPaused(ctx, W, H);
    if (game.state === 'debrief') drawDebrief(ctx, W, H, game);
  }
}

const shotParam = new URLSearchParams(location.search).get('shot');
const shotMode = shotParam ? Number(shotParam) : 0;
if (shotMode >= 1 && shotMode <= 4) poseShot(shotMode);
else { resetBackdrop(); }

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shotMode) {
    game.time += dt;
    if (game.state === 'flying') simulate(dt);
    else if (game.state === 'menu') {
      // Slow cinematic drift behind the title.
      game.plane.heading += dt * 0.012;
      game.plane.roll = 0.22 + Math.sin(game.time * 0.4) * 0.08;
      const fwdX = Math.sin(game.plane.heading), fwdZ = -Math.cos(game.plane.heading);
      game.plane.x += fwdX * game.plane.speed * dt * 0.35;
      game.plane.z += fwdZ * game.plane.speed * dt * 0.35;
      if (Math.hypot(game.plane.x, game.plane.z) > 2600) poseBackdrop();
    }
    updateAudio();
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A tiny handle for the maker's own play-tests; harmless in normal play.
window.__cinder = { game, startSortie, terrainHeight };
