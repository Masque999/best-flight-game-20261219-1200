// Cinder Skies world data: the valley, its runway, ring courses and scenery.
// Everything is deterministic — the same valley every sortie, no assets loaded.

export const RUNWAY = {
  halfWidth: 34,          // metres either side of the centreline
  zNear: 460,             // threshold nearest the parked plane
  zFar: -460,             // far threshold, take-off roll runs toward -z
  elevation: 0,
};

export const WORLD_RADIUS = 5200; // soft edge of the flyable valley

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// A small deterministic hash so scenery placement never changes between runs.
export function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

// Height of the ground in metres. Rolling green hills rise to rocky ridges
// and snow caps at the valley rim; a river flat runs west of the runway and
// the airfield itself is graded perfectly level.
export function terrainHeight(x, z) {
  const d = Math.hypot(x, z);
  let h = 26 * Math.sin(x * 0.0016 + 1.7) * Math.cos(z * 0.0013 - 0.6)
        + 17 * Math.sin(x * 0.0042 - z * 0.0028)
        + 8 * Math.sin(x * 0.011 + z * 0.009)
        + 42;
  // The rim mountains: the further out, the taller and craggier.
  const rim = smoothstep(2100, 4800, d);
  h += rim * rim * 620;
  h += rim * 90 * Math.sin(Math.atan2(z, x) * 7 + d * 0.0011);
  h += rim * 46 * Math.sin(x * 0.006) * Math.sin(z * 0.005);
  // A lake basin to the south-west, below the waterline we draw at y = 6.
  const lake = Math.hypot(x + 1750, z - 1500);
  h = h * smoothstep(240, 980, lake) - 14 * (1 - smoothstep(240, 980, lake));
  // Grade the airfield flat: blend to runway elevation near the strip.
  const dxStrip = Math.max(0, Math.abs(x) - 150);
  const dzStrip = Math.max(0, Math.abs(z) - 620);
  const stripDist = Math.hypot(dxStrip, dzStrip);
  const flat = 1 - smoothstep(60, 620, stripDist);
  return h * (1 - flat) + RUNWAY.elevation * flat;
}

export function isOnRunway(x, z) {
  return Math.abs(x) <= RUNWAY.halfWidth && z <= RUNWAY.zNear && z >= RUNWAY.zFar;
}

// Ring courses. Each ring: centre, radius, and the heading you should be on
// as you thread it (the ring plane faces that heading).
function ring(x, y, z, radius, headingDeg) {
  return { x, y, z, radius, heading: headingDeg * Math.PI / 180 };
}

export const SORTIES = [
  {
    id: 'circuit',
    name: 'Sortie 1 — Valley Circuit',
    brief: 'Thread 8 rings around the valley, then land back on the strip.',
    fuel: 100, timePar: 210,
    sky: { top: '#2e6fc4', mid: '#7db6e8', horizon: '#dceefb', sun: '#fff3c4', fog: [210, 232, 248] },
    rings: [
      ring(0, 150, -1250, 46, 0),
      ring(620, 210, -1900, 44, 45),
      ring(1350, 260, -1650, 44, 95),
      ring(1650, 190, -700, 42, 150),
      ring(1250, 300, 250, 44, 205),
      ring(420, 230, 1050, 44, 245),
      ring(-520, 180, 1250, 44, 290),
      ring(-650, 150, 350, 46, 330),
    ],
  },
  {
    id: 'canyon',
    name: 'Sortie 2 — Low and Fast',
    brief: 'Smaller rings, flown low over the hills. Beat the clock, mind the ground.',
    fuel: 82, timePar: 165,
    sky: { top: '#3a5fa8', mid: '#e8a56b', horizon: '#f7d9ae', sun: '#ffd9a0', fog: [244, 205, 160] },
    rings: [
      ring(0, 95, -1050, 36, 0),
      ring(-560, 120, -1600, 34, 320),
      ring(-1250, 105, -1250, 34, 270),
      ring(-1500, 150, -350, 34, 205),
      ring(-1050, 95, 620, 34, 150),
      ring(-250, 130, 1150, 34, 95),
      ring(650, 110, 950, 34, 55),
      ring(700, 140, 120, 36, 345),
    ],
  },
  {
    id: 'dusk',
    name: 'Sortie 3 — Dusk Delivery',
    brief: 'Last light, thin fuel. Eight rings by beacon-light, then home.',
    fuel: 64, timePar: 240,
    sky: { top: '#232c5c', mid: '#7a4a7e', horizon: '#e88a5a', sun: '#ffb37a', fog: [150, 110, 140] },
    rings: [
      ring(0, 190, -1400, 48, 0),
      ring(900, 300, -2100, 46, 50),
      ring(1850, 240, -1200, 46, 110),
      ring(1750, 330, 150, 46, 175),
      ring(900, 220, 1150, 46, 230),
      ring(-150, 300, 1550, 46, 275),
      ring(-1150, 210, 900, 46, 320),
      ring(-900, 170, -150, 48, 350),
    ],
  },
];

// Scenery anchors, scattered once from the hash so every frame agrees.
export function scatterTrees(count) {
  const trees = [];
  for (let i = 0; i < count; i++) {
    const x = (hash2(i, 11) - 0.5) * 7600;
    const z = (hash2(i, 23) - 0.5) * 7600;
    const h = terrainHeight(x, z);
    if (h < 14 || h > 210) continue;              // not in the lake, not on the peaks
    if (Math.abs(x) < 190 && Math.abs(z) < 760) continue; // keep the strip clear
    trees.push({ x, z, h, s: 0.75 + hash2(i, 37) * 0.9, tone: hash2(i, 41) });
  }
  return trees;
}

export function scatterClouds(count) {
  const clouds = [];
  for (let i = 0; i < count; i++) {
    clouds.push({
      x: (hash2(i, 53) - 0.5) * 9000,
      y: 520 + hash2(i, 59) * 420,
      z: (hash2(i, 61) - 0.5) * 9000,
      s: 130 + hash2(i, 67) * 260,
      drift: 1.5 + hash2(i, 71) * 2.5,
    });
  }
  return clouds;
}

// The little airfield: hangars, a tower and fuel drums east of the strip.
export const BUILDINGS = [
  { x: 205, z: 310, w: 62, d: 42, h: 16, roof: '#8a4a3a', wall: '#cbb59a' },
  { x: 210, z: 195, w: 52, d: 38, h: 13, roof: '#5a6b7a', wall: '#b9c2c9' },
  { x: 185, z: 55, w: 15, d: 15, h: 36, roof: '#37424e', wall: '#d8dee4' },   // tower
  { x: -200, z: 335, w: 48, d: 34, h: 11, roof: '#7a5a3a', wall: '#c9b18c' },
  { x: -205, z: -245, w: 58, d: 40, h: 14, roof: '#6b4a5a', wall: '#c4a9a0' },
  { x: 215, z: -335, w: 44, d: 32, h: 10, roof: '#4a6b5a', wall: '#b5c4ae' },
];
