// Heads-up display: compass tape, speed and altitude tapes, sortie status,
// throttle/fuel/hull bars, a moving-map inset and the menu/debrief overlays.

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function pad(n, len) { return String(Math.round(n)).padStart(len, '0'); }

export function headingDegrees(plane) {
  return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
}

function panel(ctx, x, y, w, h, alpha = 0.68) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = `rgba(10,16,26,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,240,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function tape(ctx, x, y, w, h, value, step, format, label) {
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.clip();
  const cy = y + h / 2;
  const pxPerUnit = h / (step * 6);
  const first = Math.floor((value - step * 3.4) / step) * step;
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let v = first; v < value + step * 3.6; v += step) {
    if (v < 0) continue;
    const ty = cy - (v - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(200,224,248,0.9)';
    ctx.fillText(format(v), x + w / 2, ty + 5);
    ctx.fillRect(x + 6, ty - 1, 10, 2);
    ctx.fillRect(x + w - 16, ty - 1, 10, 2);
  }
  ctx.restore();
  // Current-value window.
  ctx.beginPath(); ctx.roundRect(x + 4, cy - 17, w - 8, 34, 6);
  ctx.fillStyle = 'rgba(255,196,64,0.92)'; ctx.fill();
  ctx.font = '800 21px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#1c2430';
  ctx.fillText(format(value), x + w / 2, cy + 7);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = '#cfe4fa';
  ctx.fillText(label, x + w / 2, y - 8);
}

export function drawCompass(ctx, w, plane) {
  const bw = 460, x = w / 2 - bw / 2, y = 16;
  panel(ctx, x, y, bw, 46);
  const hdg = headingDegrees(plane);
  const pxPerDeg = bw / 120;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, bw, 46, 10); ctx.clip();
  ctx.textAlign = 'center';
  for (let d = Math.floor((hdg - 62) / 10) * 10; d < hdg + 64; d += 10) {
    const shown = ((d % 360) + 360) % 360;
    const tx = w / 2 + (d - hdg) * pxPerDeg;
    const cardinal = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[shown];
    ctx.fillStyle = cardinal ? '#ffd479' : 'rgba(200,224,248,0.85)';
    ctx.font = cardinal ? '800 20px system-ui, sans-serif' : '600 14px system-ui, sans-serif';
    ctx.fillText(cardinal || pad(shown / 10, 2), tx, y + 30);
    ctx.fillRect(tx - 1, y + 36, 2, 7);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 9, y + 2); ctx.lineTo(w / 2 + 9, y + 2); ctx.lineTo(w / 2, y + 15);
  ctx.closePath(); ctx.fillStyle = '#ffb02a'; ctx.fill();
  ctx.font = '800 17px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${pad(hdg, 3)}°`, w / 2, y + 66);
}

function bar(ctx, x, y, w, frac, colour, label, valueText) {
  ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillStyle = '#cfe4fa';
  ctx.fillText(label, x, y - 5);
  ctx.textAlign = 'right';
  ctx.fillText(valueText, x + w, y - 5);
  ctx.beginPath(); ctx.roundRect(x, y, w, 13, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(8, w * clamp(frac, 0, 1)), 13, 6);
  ctx.fillStyle = colour; ctx.fill();
}

export function drawHud(ctx, w, h, game) {
  const { plane, sortie, nextRing, score, elapsed, message, messageUntil, time } = game;
  drawCompass(ctx, w, plane);
  tape(ctx, 22, h * 0.3, 86, h * 0.38, plane.speed * 1.944, 20,
    (v) => pad(v, 3), 'SPEED KT');
  tape(ctx, w - 108, h * 0.3, 86, h * 0.38, Math.max(0, plane.y * 3.281), 200,
    (v) => pad(v, 4), 'ALTITUDE FT');

  // Vertical-speed readout under the altitude tape.
  const vsFpm = plane.verticalSpeed * 196.85;
  ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = Math.abs(vsFpm) < 60 ? '#cfe4fa' : vsFpm > 0 ? '#7ae8a0' : '#ffb02a';
  ctx.fillText(`VS ${vsFpm >= 0 ? '+' : ''}${Math.round(vsFpm)} fpm`, w - 65, h * 0.3 + h * 0.38 + 26);

  // Sortie status, top-left.
  panel(ctx, 22, 16, 300, 108);
  ctx.textAlign = 'left';
  ctx.font = '800 19px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText(sortie.name.replace('Sortie ', 'S'), 38, 44);
  ctx.font = '600 16px system-ui, sans-serif'; ctx.fillStyle = '#cfe4fa';
  const ringText = nextRing < sortie.rings.length
    ? `Ring ${nextRing + 1} of ${sortie.rings.length}`
    : 'All rings — land on the strip!';
  ctx.fillText(ringText, 38, 70);
  const mins = Math.floor(elapsed / 60), secs = Math.floor(elapsed % 60);
  ctx.fillText(`Time ${mins}:${pad(secs, 2)}   Score ${score.toLocaleString('en-US')}`, 38, 96);
  // Ring pips.
  sortie.rings.forEach((_, i) => {
    ctx.beginPath(); ctx.arc(44 + i * 26, 114, 8, 0, Math.PI * 2);
    ctx.fillStyle = i < nextRing ? '#3aff7a' : i === nextRing ? '#ffb02a' : 'rgba(255,255,255,0.22)';
    ctx.fill();
    ctx.font = '800 10px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#16202e'; ctx.fillText(String(i + 1), 44 + i * 26, 118);
    ctx.textAlign = 'left';
  });

  // Next-ring bearing arrow, top-right.
  if (nextRing < sortie.rings.length) {
    const r = sortie.rings[nextRing];
    const dist = Math.hypot(r.x - plane.x, r.y - plane.y, r.z - plane.z);
    const bearing = Math.atan2(r.x - plane.x, -(r.z - plane.z));
    let rel = bearing - plane.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    panel(ctx, w - 262, 16, 240, 84);
    ctx.save();
    ctx.translate(w - 208, 58);
    ctx.rotate(rel);
    ctx.beginPath();
    ctx.moveTo(0, -26); ctx.lineTo(13, 12); ctx.lineTo(0, 4); ctx.lineTo(-13, 12);
    ctx.closePath(); ctx.fillStyle = '#ffb02a'; ctx.fill();
    ctx.restore();
    ctx.font = '800 18px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#fff';
    ctx.fillText(`Ring ${nextRing + 1}`, w - 168, 50);
    ctx.font = '600 16px system-ui, sans-serif'; ctx.fillStyle = '#cfe4fa';
    ctx.fillText(`${(dist / 1000).toFixed(2)} km`, w - 168, 74);
    ctx.fillText(`at ${Math.round(r.y * 3.281)} ft`, w - 168, 94);
  } else {
    panel(ctx, w - 262, 16, 240, 84);
    ctx.font = '800 19px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#7ae8a0';
    ctx.fillText('LAND ON THE STRIP', w - 142, 52);
    const dist = Math.hypot(plane.x, plane.z);
    ctx.font = '600 16px system-ui, sans-serif'; ctx.fillStyle = '#cfe4fa';
    ctx.fillText(`${(dist / 1000).toFixed(2)} km to airfield`, w - 142, 78);
  }

  // Engine bars, bottom-left.
  panel(ctx, 22, h - 132, 250, 116);
  bar(ctx, 38, h - 92, 218, plane.throttle, '#ffb02a', 'THROTTLE', `${Math.round(plane.throttle * 100)}%`);
  bar(ctx, 38, h - 58, 218, plane.fuel / sortie.fuel,
    plane.fuel < 18 ? '#ff5a4a' : '#4ac8e8', 'FUEL', `${Math.round(plane.fuel)}`);
  bar(ctx, 38, h - 24, 218, plane.hull / 100,
    plane.hull < 35 ? '#ff5a4a' : '#7ae8a0', 'HULL', `${Math.round(plane.hull)}%`);

  drawMinimap(ctx, w, h, game);

  // Centre reticle: where the nose points.
  ctx.strokeStyle = 'rgba(255,212,121,0.85)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 13, 0, Math.PI * 2);
  ctx.moveTo(w / 2 - 30, h / 2); ctx.lineTo(w / 2 - 17, h / 2);
  ctx.moveTo(w / 2 + 17, h / 2); ctx.lineTo(w / 2 + 30, h / 2);
  ctx.stroke();

  // Warnings and transient messages.
  ctx.textAlign = 'center';
  if (plane.stalled) {
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillStyle = Math.sin(time * 10) > 0 ? '#ff4a4a' : '#ffd479';
    ctx.fillText('STALL — NOSE DOWN, ADD POWER', w / 2, h * 0.24);
  } else if (plane.engineOut) {
    ctx.font = '900 30px system-ui, sans-serif'; ctx.fillStyle = '#ffb02a';
    ctx.fillText('ENGINE OUT — GLIDE HOME', w / 2, h * 0.24);
  } else if (plane.fuel < 18 && plane.airborne) {
    ctx.font = '800 24px system-ui, sans-serif'; ctx.fillStyle = '#ffb02a';
    ctx.fillText('LOW FUEL', w / 2, h * 0.24);
  }
  if (message && time < messageUntil) {
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(10,16,26,0.55)';
    const tw = ctx.measureText(message).width;
    ctx.beginPath(); ctx.roundRect(w / 2 - tw / 2 - 22, h * 0.66 - 36, tw + 44, 52, 12); ctx.fill();
    ctx.fillStyle = '#ffd479';
    ctx.fillText(message, w / 2, h * 0.66);
  }
}

function drawMinimap(ctx, w, h, game) {
  const { plane, sortie, nextRing } = game;
  const size = 168, x = w - size - 22, y = h - size - 16;
  panel(ctx, x, y, size, size, 0.62);
  const scale = size / 5600;
  const mx = (wx) => x + size / 2 + wx * scale;
  const mz = (wz) => y + size / 2 + wz * scale;
  // Lake and strip.
  ctx.beginPath(); ctx.ellipse(mx(-1750), mz(1500), 620 * scale, 520 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(74,140,200,0.75)'; ctx.fill();
  ctx.fillStyle = '#e8eef7';
  ctx.fillRect(mx(0) - 2.5, mz(-460), 5, 920 * scale);
  sortie.rings.forEach((r, i) => {
    ctx.beginPath(); ctx.arc(mx(r.x), mz(r.z), i === nextRing ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = i < nextRing ? '#3aff7a' : i === nextRing ? '#ffb02a' : '#60c8f0';
    ctx.fill();
    ctx.font = '800 9px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#16202e'; ctx.fillText(String(i + 1), mx(r.x), mz(r.z) + 3);
  });
  // The plane as a heading wedge.
  ctx.save();
  ctx.translate(mx(plane.x), mz(plane.z));
  ctx.rotate(plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6, 8); ctx.lineTo(0, 4); ctx.lineTo(-6, 8);
  ctx.closePath(); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.strokeStyle = '#e85d2a'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
  ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillStyle = '#cfe4fa'; ctx.fillText('N ↑  VALLEY', x + 10, y + 18);
}

export function drawMenu(ctx, w, h, sorties, selected) {
  ctx.fillStyle = 'rgba(8,12,20,0.42)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('CINDER SKIES', w / 2, h * 0.2);
  ctx.font = '700 27px system-ui, sans-serif'; ctx.fillStyle = '#ffd479';
  ctx.fillText('R I N G   R U N N E R', w / 2, h * 0.2 + 42);
  ctx.font = '600 19px system-ui, sans-serif'; ctx.fillStyle = '#dbe9f8';
  ctx.fillText('Take off, thread every ring in order, and bring her home in one piece.', w / 2, h * 0.2 + 82);

  sorties.forEach((s, i) => {
    const bw = 880, bh = 74, x = w / 2 - bw / 2, y = h * 0.36 + i * 92;
    panel(ctx, x, y, bw, bh, i === selected ? 0.82 : 0.55);
    if (i === selected) {
      ctx.beginPath(); ctx.roundRect(x, y, bw, bh, 10);
      ctx.strokeStyle = '#ffb02a'; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.textAlign = 'left';
    ctx.font = '800 24px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
    ctx.fillText(`${i + 1}.  ${s.name.split('— ')[1]}`, x + 28, y + 34);
    ctx.font = '600 17px system-ui, sans-serif'; ctx.fillStyle = '#cfe4fa';
    ctx.fillText(s.brief, x + 28, y + 60);
    ctx.textAlign = 'right';
    ctx.font = '700 16px system-ui, sans-serif'; ctx.fillStyle = '#ffd479';
    ctx.fillText(`fuel ${s.fuel} · par ${Math.floor(s.timePar / 60)}:${pad(s.timePar % 60, 2)}`, x + bw - 26, y + 34);
  });

  ctx.textAlign = 'center';
  ctx.font = '800 23px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('Press 1–3 to choose · ENTER or click to fly', w / 2, h * 0.36 + 3 * 92 + 26);
  ctx.font = '600 17px system-ui, sans-serif'; ctx.fillStyle = '#cfe4fa';
  ctx.fillText('Shift throttle up · W/S pitch · A/D bank · mouse steers · C cockpit · Space brake', w / 2, h * 0.36 + 3 * 92 + 58);
}

export function drawDebrief(ctx, w, h, game) {
  ctx.fillStyle = 'rgba(8,12,20,0.5)';
  ctx.fillRect(0, 0, w, h);
  const bw = 640, bh = 430, x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 0.88);
  ctx.textAlign = 'center';
  ctx.font = '900 46px system-ui, sans-serif';
  ctx.fillStyle = game.won ? '#7ae8a0' : '#ff8a7a';
  ctx.fillText(game.won ? 'SORTIE COMPLETE' : 'DOWN IN THE VALLEY', w / 2, y + 70);
  ctx.font = '700 21px system-ui, sans-serif'; ctx.fillStyle = '#ffd479';
  ctx.fillText(game.endLine, w / 2, y + 108);
  const rows = game.debriefRows;
  ctx.font = '600 20px system-ui, sans-serif';
  rows.forEach(([label, value], i) => {
    const ry = y + 158 + i * 36;
    ctx.textAlign = 'left'; ctx.fillStyle = '#cfe4fa';
    ctx.fillText(label, x + 70, ry);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff';
    ctx.fillText(value, x + bw - 70, ry);
  });
  ctx.textAlign = 'center';
  ctx.font = '800 22px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('ENTER — fly again · ESC — choose sortie', w / 2, y + bh - 34);
}

export function drawPaused(ctx, w, h) {
  ctx.fillStyle = 'rgba(8,12,20,0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.font = '900 54px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('PAUSED', w / 2, h / 2);
  ctx.font = '600 20px system-ui, sans-serif'; ctx.fillStyle = '#cfe4fa';
  ctx.fillText('P to resume · R to restart the sortie', w / 2, h / 2 + 42);
}
