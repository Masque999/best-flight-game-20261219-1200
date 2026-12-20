// Renderer: a hand-rolled 3D projection onto Canvas 2D. Chase and cockpit
// cameras, heightfield terrain with painter-sorted facets, the strip, ring
// gates with beacons, and the little monoplane drawn as layered shapes.

import { terrainHeight, hash2, RUNWAY, BUILDINGS } from './world.js';
import { forwardVector } from './flight.js';

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }

export function makeCamera(plane, mode, time) {
  const fwd = forwardVector(plane);
  if (mode === 'cockpit') {
    return {
      x: plane.x + fwd.x * 3, y: plane.y + 2.4, z: plane.z + fwd.z * 3,
      heading: plane.heading, pitch: plane.pitch - 0.03, roll: plane.roll,
    };
  }
  // Chase: tucked behind and above, lagging the bank so the world rolls
  // around the plane instead of the plane spinning in a fixed frame.
  const back = 40, up = 13;
  const bob = Math.sin(time * 1.7) * 0.35;
  return {
    x: plane.x - fwd.x * back, y: plane.y - fwd.y * back * 0.55 + up + bob,
    z: plane.z - fwd.z * back,
    heading: plane.heading, pitch: plane.pitch * 0.72 - 0.1, roll: plane.roll * 0.45,
  };
}

export function projector(cam, w, h) {
  const sh = Math.sin(cam.heading), ch = Math.cos(cam.heading);
  const sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
  const fwd = { x: sh * cp, y: sp, z: -ch * cp };
  const right0 = { x: ch, y: 0, z: sh };
  const up0 = {
    x: right0.y * fwd.z - right0.z * fwd.y,
    y: right0.z * fwd.x - right0.x * fwd.z,
    z: right0.x * fwd.y - right0.y * fwd.x,
  };
  const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
  const right = {
    x: right0.x * cr + up0.x * sr, y: right0.y * cr + up0.y * sr, z: right0.z * cr + up0.z * sr,
  };
  const up = {
    x: up0.x * cr - right0.x * sr, y: up0.y * cr - right0.y * sr, z: up0.z * cr - right0.z * sr,
  };
  const focal = h * 0.92;
  return function project(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const cz = dx * fwd.x + dy * fwd.y + dz * fwd.z;
    if (cz < 2) return null;
    const cx = dx * right.x + dy * right.y + dz * right.z;
    const cy = dx * up.x + dy * up.y + dz * up.z;
    return { x: w / 2 + focal * cx / cz, y: h / 2 - focal * cy / cz, z: cz, s: focal / cz };
  };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function fogged(rgb, dist, fog) {
  const t = clamp((dist - 700) / 3400, 0, 0.88);
  const r = Math.round(lerp(rgb[0], fog[0], t));
  const g = Math.round(lerp(rgb[1], fog[1], t));
  const b = Math.round(lerp(rgb[2], fog[2], t));
  return `rgb(${r},${g},${b})`;
}

// Terrain facet colour by height and a checker of field tones in the valley.
function groundColour(x, z, h, slope) {
  if (h < -2) {                                        // lake water, faintly varied
    const v = hash2(Math.floor(x / 95), Math.floor(z / 95)) * 14;
    return [46 + v, 104 + v, 152 + v];
  }
  if (h < 4 && Math.hypot(x + 1750, z - 1500) < 1150) return [196, 178, 128]; // lake shore
  if (h > 470) return [238, 242, 248];                 // snow
  if (h > 330) return slope > 0.55 ? [116, 108, 104] : [150, 146, 142];
  if (h > 215) return slope > 0.5 ? [122, 106, 88] : [104, 128, 84];
  const field = Math.floor(x / 260) + Math.floor(z / 260);
  const tones = [[96, 152, 74], [118, 168, 82], [86, 140, 70], [134, 172, 92], [104, 158, 96]];
  const base = tones[Math.abs(field * 7 + Math.floor(hash2(field, 3) * 5)) % tones.length];
  const shade = clamp(1 - slope * 0.35, 0.62, 1.05);
  return [base[0] * shade, base[1] * shade, base[2] * shade];
}

export function drawSky(ctx, w, h, sky, cam, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, sky.top);
  grad.addColorStop(0.52, sky.mid);
  grad.addColorStop(0.72, sky.horizon);
  grad.addColorStop(1, sky.horizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Sun disc with a soft halo, fixed in the west so turns feel like turns.
  const sunAz = -1.15, sunEl = 0.34;
  let rel = sunAz - cam.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.5) {
    const sx = w / 2 + Math.tan(rel) * h * 0.92;
    const sy = h / 2 - Math.tan(sunEl - cam.pitch) * h * 0.92;
    const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, 190);
    halo.addColorStop(0, 'rgba(255,244,200,0.95)');
    halo.addColorStop(0.18, 'rgba(255,230,170,0.55)');
    halo.addColorStop(1, 'rgba(255,230,170,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 200, sy - 200, 400, 400);
    ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2);
    ctx.fillStyle = sky.sun; ctx.fill();
  }
  void time;
}

export function drawTerrain(ctx, project, cam, sky) {
  const step = 88, span = 21;                 // 42x42 facets around the camera
  const ox = Math.round(cam.x / step) * step;
  const oz = Math.round(cam.z / step) * step;
  const heights = [];
  for (let i = -span; i <= span; i++) {
    heights.push([]);
    for (let j = -span; j <= span; j++) {
      heights[i + span].push(terrainHeight(ox + i * step, oz + j * step));
    }
  }
  const facets = [];
  for (let i = -span; i < span; i++) {
    for (let j = -span; j < span; j++) {
      const x0 = ox + i * step, z0 = oz + j * step;
      const h00 = heights[i + span][j + span], h10 = heights[i + span + 1][j + span];
      const h01 = heights[i + span][j + span + 1], h11 = heights[i + span + 1][j + span + 1];
      const cx = x0 + step / 2, cz = z0 + step / 2;
      const dist = Math.hypot(cx - cam.x, cz - cam.z);
      if (dist > 3300) continue;
      const p00 = project(x0, Math.max(h00, 6), z0);
      const p10 = project(x0 + step, Math.max(h10, 6), z0);
      const p11 = project(x0 + step, Math.max(h11, 6), z0 + step);
      const p01 = project(x0, Math.max(h01, 6), z0 + step);
      if (!p00 || !p10 || !p11 || !p01) continue;
      if (Math.max(p00.x, p10.x, p11.x, p01.x) < -80 || Math.min(p00.x, p10.x, p11.x, p01.x) > 1400) continue;
      const midH = (h00 + h10 + h01 + h11) / 4;
      const slope = (Math.abs(h10 - h00) + Math.abs(h01 - h00)) / step;
      facets.push({ pts: [p00, p10, p11, p01], dist, colour: groundColour(cx, cz, midH, slope) });
    }
  }
  facets.sort((a, b) => b.dist - a.dist);
  for (const f of facets) {
    const fill = fogged(f.colour, f.dist, sky.fog);
    poly(ctx, f.pts, fill);
    ctx.strokeStyle = fill; ctx.lineWidth = 1.2; ctx.stroke(); // seal facet seams
  }
}

export function drawRunway(ctx, project, time) {
  const hw = RUNWAY.halfWidth;
  // Drawn in slabs so the strip still renders when its near end is behind
  // the camera, as it is on the take-off roll and short final.
  for (let z = RUNWAY.zNear; z > RUNWAY.zFar; z -= 46) {
    const slab = [
      project(-hw, 0.4, z), project(hw, 0.4, z),
      project(hw, 0.4, z - 46), project(-hw, 0.4, z - 46),
    ];
    if (slab.some((p) => !p)) continue;
    poly(ctx, slab, '#3c4148');
    ctx.strokeStyle = 'rgba(240,244,248,0.9)';
    ctx.lineWidth = Math.max(1, slab[0].s * 1.1);
    ctx.beginPath();
    ctx.moveTo(slab[0].x, slab[0].y); ctx.lineTo(slab[3].x, slab[3].y);
    ctx.moveTo(slab[1].x, slab[1].y); ctx.lineTo(slab[2].x, slab[2].y);
    ctx.stroke();
  }
  for (const zEdge of [RUNWAY.zNear - 26, RUNWAY.zFar + 26]) {
    for (let i = -3; i <= 3; i++) {
      const a = project(i * 8.5 - 2.6, 0.5, zEdge);
      const b = project(i * 8.5 + 2.6, 0.5, zEdge);
      const c = project(i * 8.5 + 2.6, 0.5, zEdge + (zEdge > 0 ? -34 : 34));
      const d = project(i * 8.5 - 2.6, 0.5, zEdge + (zEdge > 0 ? -34 : 34));
      if (a && b && c && d) poly(ctx, [a, b, c, d], 'rgba(240,244,248,0.92)');
    }
  }
  // Centreline dashes marching down the strip.
  for (let z = RUNWAY.zNear - 90; z > RUNWAY.zFar + 70; z -= 72) {
    const a = project(-1.6, 0.5, z), b = project(1.6, 0.5, z);
    const c = project(1.6, 0.5, z - 36), d = project(-1.6, 0.5, z - 36);
    if (a && b && c && d) poly(ctx, [a, b, c, d], 'rgba(255,212,121,0.95)');
  }
  // Runway edge lights, amber and breathing.
  const glow = 0.65 + 0.35 * Math.sin(time * 2.4);
  for (let z = RUNWAY.zNear; z >= RUNWAY.zFar; z -= 92) {
    for (const side of [-1, 1]) {
      const p = project(side * (hw + 5), 1.6, z);
      if (!p) continue;
      const r = clamp(p.s * 1.5, 1.2, 6);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,176,66,${glow})`; ctx.fill();
    }
  }
}

export function drawBuildings(ctx, project, cam) {
  const sorted = [...BUILDINGS].sort((a, b) =>
    Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
  for (const b of sorted) {
    const base = terrainHeight(b.x, b.z);
    const hw = b.w / 2, hd = b.d / 2;
    const c = [
      [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd],
    ].map(([dx, dz]) => ({
      lo: project(b.x + dx, base, b.z + dz),
      hi: project(b.x + dx, base + b.h, b.z + dz),
    }));
    if (c.some((p) => !p.lo || !p.hi)) continue;
    for (let i = 0; i < 4; i++) {
      const n = c[(i + 1) % 4];
      poly(ctx, [c[i].lo, n.lo, n.hi, c[i].hi], i % 2 ? b.wall : shadeHex(b.wall, 0.82));
    }
    poly(ctx, c.map((p) => p.hi), b.roof);
    // Tower cab glass.
    if (b.h > 30) {
      const cab = c.map((p) => ({ x: p.hi.x, y: p.hi.y + (p.lo.y - p.hi.y) * 0.16 }));
      poly(ctx, cab, 'rgba(140,210,240,0.85)');
    }
  }
}

function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f);
  const g = Math.round(((n >> 8) & 255) * f);
  const b = Math.round((n & 255) * f);
  return `rgb(${r},${g},${b})`;
}

export function drawTrees(ctx, project, trees, cam) {
  const near = trees
    .map((t) => ({ t, d: Math.hypot(t.x - cam.x, t.z - cam.z) }))
    .filter((e) => e.d < 1900)
    .sort((a, b) => b.d - a.d);
  for (const { t } of near) {
    const base = project(t.x, t.h, t.z);
    const top = project(t.x, t.h + 17 * t.s, t.z);
    if (!base || !top) continue;
    const wdt = clamp(base.s * 6.5 * t.s, 1, 26);
    const green = t.tone > 0.5 ? '#2f6b3a' : '#3c7d44';
    poly(ctx, [
      { x: base.x - wdt, y: base.y }, { x: base.x + wdt, y: base.y }, { x: top.x, y: top.y },
    ], green);
    const midY = base.y + (top.y - base.y) * 0.45;
    poly(ctx, [
      { x: base.x - wdt * 0.72, y: midY }, { x: base.x + wdt * 0.72, y: midY },
      { x: top.x, y: top.y - (base.y - top.y) * 0.12 },
    ], t.tone > 0.5 ? '#357a42' : '#468c4e');
  }
}

export function drawClouds(ctx, project, clouds, time) {
  const sorted = [...clouds].sort((a, b) => b.z - a.z);
  for (const cloud of sorted) {
    const x = cloud.x + ((time * cloud.drift) % 9000);
    const p = project(x > 4500 ? x - 9000 : x, cloud.y, cloud.z);
    if (!p || p.z > 6500) continue;
    const wdt = clamp(p.s * cloud.s, 8, 420);
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    for (const [dx, dy, r] of [[-0.42, 0.06, 0.34], [0, -0.1, 0.46], [0.44, 0.05, 0.36], [0.12, 0.14, 0.4]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + dx * wdt, p.y + dy * wdt * 0.4, r * wdt, r * wdt * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(214,228,244,0.5)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + wdt * 0.13, wdt * 0.52, wdt * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawRings(ctx, project, rings, nextIndex, plane, time) {
  // Far rings first so the next gate always reads on top.
  const order = rings.map((r, i) => ({ r, i, d: Math.hypot(r.x - plane.x, r.z - plane.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { r, i } of order) {
    const done = i < nextIndex, isNext = i === nextIndex;
    const rx = Math.cos(r.heading), rz = Math.sin(r.heading); // ring's right vector
    const pts = [];
    const seg = 40;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const px = r.x + rx * Math.cos(a) * r.radius;
      const py = r.y + Math.sin(a) * r.radius;
      const pz = r.z + rz * Math.cos(a) * r.radius;
      pts.push(project(px, py, pz));
    }
    if (pts.some((p) => !p)) continue;
    const centre = project(r.x, r.y, r.z);
    const pulse = isNext ? 0.75 + 0.25 * Math.sin(time * 4.2) : 1;
    const colour = done ? 'rgba(110,220,140,0.35)'
      : isNext ? `rgba(255,196,64,${pulse})` : 'rgba(96,200,240,0.75)';
    // Beacon pillar for the next ring: a shaft of light to steer by.
    if (isNext && centre) {
      const foot = project(r.x, terrainHeight(r.x, r.z), r.z);
      if (foot) {
        const grad = ctx.createLinearGradient(0, centre.y, 0, foot.y);
        grad.addColorStop(0, 'rgba(255,196,64,0.34)');
        grad.addColorStop(1, 'rgba(255,196,64,0)');
        ctx.fillStyle = grad;
        const bw = clamp(centre.s * 7, 2, 26);
        ctx.fillRect(centre.x - bw / 2, centre.y, bw, foot.y - centre.y);
      }
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.strokeStyle = colour;
    ctx.lineWidth = clamp((centre ? centre.s : 1) * (isNext ? 3.4 : 2.4), 1.4, 15);
    ctx.stroke();
    // Alternating chevron blocks around the hoop, like a real air-race gate.
    if (!done) {
      for (let k = 0; k < seg; k += 5) {
        const p = pts[k];
        const s = clamp(p.s * 3.2, 1.2, 11);
        ctx.fillStyle = k % 10 === 0 ? 'rgba(255,255,255,0.92)' : colour;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
    }
    if (centre && !done) {
      ctx.font = `700 ${clamp(centre.s * 9, 11, 30)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = isNext ? '#ffd479' : 'rgba(190,230,250,0.9)';
      ctx.fillText(String(i + 1), centre.x, centre.y - clamp(centre.s * r.radius, 8, 130) - 8);
    }
  }
}

// The aeroplane, chase view: layered shapes, banked with the roll, prop
// disc blurred, nav lights blinking. Drawn last, big and centre-frame.
export function drawPlaneChase(ctx, w, h, plane, time) {
  const cx = w / 2, cy = h * 0.6 - plane.pitch * 46;
  const S = (h / 720) * 1.16;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.82);
  ctx.scale(S, S);
  // Soft shadow of the airframe against the sky haze.
  ctx.fillStyle = 'rgba(20,30,45,0.18)';
  ctx.beginPath(); ctx.ellipse(6, 46, 210, 26, 0, 0, Math.PI * 2); ctx.fill();
  // Main wing with cinder-orange tips.
  const wing = ctx.createLinearGradient(-235, 0, 235, 0);
  wing.addColorStop(0, '#e85d2a'); wing.addColorStop(0.16, '#f4f6f8');
  wing.addColorStop(0.5, '#dfe6ec'); wing.addColorStop(0.84, '#f4f6f8');
  wing.addColorStop(1, '#e85d2a');
  poly(ctx, [
    { x: -238, y: 16 }, { x: -52, y: -12 }, { x: 52, y: -12 }, { x: 238, y: 16 },
    { x: 226, y: 34 }, { x: 46, y: 16 }, { x: -46, y: 16 }, { x: -226, y: 34 },
  ], wing);
  // Aileron hinge lines.
  ctx.strokeStyle = 'rgba(70,84,98,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-218, 22); ctx.lineTo(-84, 4); ctx.moveTo(218, 22); ctx.lineTo(84, 4);
  ctx.stroke();
  // Tailplane and fin.
  poly(ctx, [
    { x: -86, y: 58 }, { x: -14, y: 44 }, { x: 14, y: 44 }, { x: 86, y: 58 },
    { x: 78, y: 70 }, { x: -78, y: 70 },
  ], '#e8edf2');
  poly(ctx, [
    { x: -7, y: 66 }, { x: 0, y: 6 }, { x: 9, y: 66 },
  ], '#e85d2a');
  // Fuselage, tapering away from the camera.
  const body = ctx.createLinearGradient(0, -58, 0, 72);
  body.addColorStop(0, '#ffffff'); body.addColorStop(0.55, '#dde5ec'); body.addColorStop(1, '#aebac6');
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.bezierCurveTo(30, -52, 36, -8, 30, 34);
  ctx.bezierCurveTo(26, 58, 14, 70, 0, 72);
  ctx.bezierCurveTo(-14, 70, -26, 58, -30, 34);
  ctx.bezierCurveTo(-36, -8, -30, -52, 0, -64);
  ctx.fillStyle = body; ctx.fill();
  // Cheatline stripe.
  ctx.beginPath();
  ctx.moveTo(-31, 8); ctx.quadraticCurveTo(0, 20, 31, 8);
  ctx.lineTo(29, 24); ctx.quadraticCurveTo(0, 36, -29, 24);
  ctx.closePath(); ctx.fillStyle = '#e85d2a'; ctx.fill();
  // Canopy glass with a sky reflection.
  const glass = ctx.createLinearGradient(0, -56, 0, -6);
  glass.addColorStop(0, '#bfe6fb'); glass.addColorStop(0.5, '#4a86b8'); glass.addColorStop(1, '#274b6e');
  ctx.beginPath();
  ctx.moveTo(0, -58);
  ctx.bezierCurveTo(19, -50, 22, -26, 17, -8);
  ctx.quadraticCurveTo(0, 0, -17, -8);
  ctx.bezierCurveTo(-22, -26, -19, -50, 0, -58);
  ctx.fillStyle = glass; ctx.fill();
  ctx.beginPath(); ctx.ellipse(-7, -40, 5, 13, 0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fill();
  // Propeller disc at the nose, blurred by throttle.
  if (plane.throttle > 0.03 && !plane.engineOut) {
    ctx.beginPath(); ctx.ellipse(0, -62, 74, 15, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(40,46,56,${0.1 + plane.throttle * 0.16})`; ctx.fill();
    const a = time * (14 + plane.throttle * 46);
    ctx.strokeStyle = 'rgba(40,46,56,0.5)'; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -70, -62 + Math.sin(a) * 13);
    ctx.lineTo(Math.cos(a) * 70, -62 - Math.sin(a) * 13);
    ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(0, -62, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#37424e'; ctx.fill();
  // Nav lights: red left, green right, white tail strobe.
  const blink = Math.sin(time * 5.2) > 0.55;
  ctx.beginPath(); ctx.arc(-236, 24, 5, 0, Math.PI * 2); ctx.fillStyle = '#ff4a4a'; ctx.fill();
  ctx.beginPath(); ctx.arc(236, 24, 5, 0, Math.PI * 2); ctx.fillStyle = '#3aff7a'; ctx.fill();
  if (blink) {
    ctx.beginPath(); ctx.arc(0, 70, 6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
  }
  // Exhaust shimmer at full chat.
  if (plane.throttle > 0.75 && !plane.engineOut) {
    ctx.fillStyle = 'rgba(255,170,90,0.35)';
    ctx.beginPath(); ctx.ellipse(16, 66, 7, 15 + Math.sin(time * 31) * 4, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Cockpit view: nose, glareshield and a lit instrument panel with live
// attitude ball, altimeter and airspeed dials.
export function drawCockpit(ctx, w, h, plane, time) {
  const S = h / 720;
  ctx.save();
  ctx.translate(w / 2, h);
  ctx.scale(S, S);
  ctx.rotate(plane.roll * 0.12);
  // Nose cowling stretching to the horizon.
  const nose = ctx.createLinearGradient(0, -330, 0, -120);
  nose.addColorStop(0, '#f2f5f8'); nose.addColorStop(1, '#b9c4cf');
  poly(ctx, [
    { x: -34, y: -332 }, { x: 34, y: -332 }, { x: 118, y: -150 }, { x: -118, y: -150 },
  ], nose);
  poly(ctx, [{ x: -9, y: -332 }, { x: 9, y: -332 }, { x: 26, y: -150 }, { x: -26, y: -150 }], '#e85d2a');
  if (plane.throttle > 0.03 && !plane.engineOut) {
    ctx.beginPath(); ctx.ellipse(0, -322, 150, 26, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(40,46,56,${0.08 + plane.throttle * 0.14})`; ctx.fill();
  }
  // Glareshield and panel.
  poly(ctx, [
    { x: -660, y: 0 }, { x: -620, y: -196 }, { x: -240, y: -238 },
    { x: 240, y: -238 }, { x: 620, y: -196 }, { x: 660, y: 0 },
  ], '#232a33');
  poly(ctx, [
    { x: -620, y: -196 }, { x: -240, y: -238 }, { x: 240, y: -238 }, { x: 620, y: -196 },
    { x: 600, y: -176 }, { x: -600, y: -176 },
  ], '#313a45');
  drawGauge(ctx, -246, -112, 63, 'ATTITUDE', (g) => {
    g.save();
    g.beginPath(); g.arc(0, 0, 58, 0, Math.PI * 2); g.clip();
    g.rotate(-plane.roll);
    g.translate(0, plane.pitch * 90);
    g.fillStyle = '#4a90c4'; g.fillRect(-70, -90, 140, 90);
    g.fillStyle = '#8a6a44'; g.fillRect(-70, 0, 140, 90);
    g.fillStyle = '#fff'; g.fillRect(-70, -1.5, 140, 3);
    g.restore();
    g.strokeStyle = '#ffd479'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(-34, 0); g.lineTo(-10, 0); g.lineTo(0, 7); g.lineTo(10, 0); g.lineTo(34, 0); g.stroke();
  });
  drawGauge(ctx, -82, -112, 63, 'KNOTS', (g) => {
    needle(g, -2.35 + clamp(plane.speed * 1.944, 0, 230) / 230 * 4.7, '#ffd479');
    dialNumbers(g, ['0', '60', '120', '180']);
  });
  drawGauge(ctx, 82, -112, 63, 'ALT FT', (g) => {
    needle(g, -Math.PI / 2 + (plane.y * 3.281 % 1000) / 1000 * Math.PI * 2, '#e8eef7');
    needle(g, -Math.PI / 2 + (plane.y * 3.281 % 10000) / 10000 * Math.PI * 2, '#ffd479', 0.55);
    dialNumbers(g, ['0', '2', '4', '6', '8']);
  });
  drawGauge(ctx, 246, -112, 63, 'RPM x100', (g) => {
    const rpm = plane.engineOut ? 0 : 6 + plane.throttle * 19;
    needle(g, -2.35 + rpm / 27 * 4.7, '#7ae8a0');
    dialNumbers(g, ['0', '9', '18', '27']);
  });
  // Warning lamps.
  const lamps = [
    ['STALL', plane.stalled, '#ff4a4a'], ['FUEL', plane.fuel < 18, '#ffb02a'],
    ['GEAR', !plane.airborne, '#3aff7a'],
  ];
  lamps.forEach(([label, lit, colour], i) => {
    const x = -90 + i * 90;
    ctx.beginPath(); ctx.arc(x, -216, 9, 0, Math.PI * 2);
    ctx.fillStyle = lit && (label !== 'STALL' || Math.sin(time * 9) > -0.2) ? colour : '#3a434e';
    ctx.fill();
    ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#c8d4e2'; ctx.fillText(label, x, -196);
  });
  ctx.restore();
}

function drawGauge(ctx, x, y, r, label, paint) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = '#141a21'; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = '#4a5563'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r - 8, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,212,121,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  paint(ctx);
  ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#9fb2c8'; ctx.fillText(label, 0, r - 16);
  ctx.restore();
}

function needle(g, angle, colour, scale = 1) {
  g.strokeStyle = colour; g.lineWidth = 4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 0);
  g.lineTo(Math.cos(angle) * 50 * scale, Math.sin(angle) * 50 * scale);
  g.stroke();
  g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.fillStyle = '#e8eef7'; g.fill();
}

function dialNumbers(g, labels) {
  g.font = '700 16px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#c8d4e2';
  labels.forEach((label, i) => {
    const a = -2.35 + (i / (labels.length - 1)) * 4.7;
    g.fillText(label, Math.cos(a) * 40, Math.sin(a) * 40 + 6);
  });
}
