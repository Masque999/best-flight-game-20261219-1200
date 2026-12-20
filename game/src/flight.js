// Flight model for the little ring-runner monoplane: forgiving arcade physics
// with the decisions that matter — throttle discipline, stall, fuel, hull.

import { terrainHeight, isOnRunway, WORLD_RADIUS } from './world.js';

export const STALL_SPEED = 27;     // m/s, below this the wing lets go
export const ROTATE_SPEED = 34;    // m/s, pull up and she flies
export const MAX_SPEED = 118;      // m/s in a dive, drag sees to that

export function createPlane(fuel) {
  return {
    x: 0, y: 3, z: 395,           // parked on the strip, nose to the far end
    heading: 0,                    // radians, 0 = north (-z), clockwise
    pitch: 0, roll: 0,
    speed: 0, throttle: 0,
    verticalSpeed: 0,
    fuel, hull: 100,
    airborne: false, stalled: false, engineOut: false,
    gearBounce: 0,
  };
}

export function forwardVector(plane) {
  const cp = Math.cos(plane.pitch);
  return {
    x: Math.sin(plane.heading) * cp,
    y: Math.sin(plane.pitch),
    z: -Math.cos(plane.heading) * cp,
  };
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// input: { pitch: -1..1 (pull +), roll: -1..1 (right +), throttleDelta, brake }
// Returns an events object the game layer turns into sound, score and state.
export function stepFlight(plane, input, dt) {
  const events = { touchedDown: null, crashed: false, scraped: false, stalledNow: false };
  const groundY = terrainHeight(plane.x, plane.z) + 3;

  // --- engine and fuel -----------------------------------------------------
  plane.throttle = clamp(plane.throttle + input.throttleDelta, 0, 1);
  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - dt * (0.55 + plane.throttle * 2.1));
    plane.engineOut = false;
  } else {
    plane.engineOut = true;
  }
  const thrust = plane.engineOut ? 0 : plane.throttle * 16.5;

  // --- attitude ------------------------------------------------------------
  const authority = clamp(plane.speed / 46, 0.18, 1); // controls bite with airflow
  if (plane.airborne) {
    plane.roll += input.roll * 2.35 * authority * dt;
    plane.roll -= plane.roll * 1.15 * dt;              // gentle self-levelling
    plane.roll = clamp(plane.roll, -1.25, 1.25);
    plane.pitch += input.pitch * 0.92 * authority * dt;
    plane.pitch -= plane.pitch * 0.22 * dt;
    plane.pitch = clamp(plane.pitch, -0.72, 0.62);
    // Banked wings turn the nose; the steeper the bank, the faster the turn,
    // and the more speed it costs.
    plane.heading += Math.sin(plane.roll) * 0.62 * authority * dt * clamp(52 / Math.max(plane.speed, 20), 0.55, 1.5);
  } else {
    // On the ground: steer with the rudder, wings stay level, nose stays down
    // until rotation speed.
    plane.roll -= plane.roll * 6 * dt;
    plane.heading += input.roll * 0.42 * clamp(plane.speed / 22, 0, 1) * dt;
    if (plane.speed > ROTATE_SPEED && input.pitch > 0.25) {
      plane.pitch = clamp(plane.pitch + input.pitch * 0.8 * dt, 0, 0.3);
    } else {
      plane.pitch -= plane.pitch * 5 * dt;
    }
  }

  // --- speed: thrust against drag, gravity along the flight path -----------
  const drag = 0.0021 * plane.speed * plane.speed + (plane.airborne ? 0 : 1.1);
  const gravityAlong = -9.81 * Math.sin(plane.pitch) * (plane.airborne ? 1 : 0.25);
  plane.speed += (thrust - drag + gravityAlong) * dt;
  if (input.brake) plane.speed -= (plane.airborne ? 7 : 16) * dt;
  plane.speed = clamp(plane.speed, 0, MAX_SPEED);

  // --- stall ---------------------------------------------------------------
  const wasStalled = plane.stalled;
  plane.stalled = plane.airborne && plane.speed < STALL_SPEED;
  if (plane.stalled) {
    plane.pitch -= 0.85 * dt;                          // nose drops, recover with speed
    plane.roll += Math.sin(plane.z * 0.4 + plane.x * 0.3) * 0.5 * dt;
    events.stalledNow = !wasStalled;
  }

  // --- move ----------------------------------------------------------------
  const fwd = forwardVector(plane);
  const liftSink = plane.airborne ? clamp((plane.speed - 30) * 0.045, -7.5, 2.2) : 0;
  const prevY = plane.y;
  plane.x += fwd.x * plane.speed * dt;
  plane.z += fwd.z * plane.speed * dt;
  if (plane.airborne || plane.pitch > 0.04) {
    plane.y += (fwd.y * plane.speed + liftSink) * dt;
  }
  plane.verticalSpeed = dt > 0 ? (plane.y - prevY) / dt : 0;

  // Soft valley wall: nudge the nose back toward home at the rim.
  const distHome = Math.hypot(plane.x, plane.z);
  if (distHome > WORLD_RADIUS) {
    const home = Math.atan2(-plane.x, plane.z);
    let diff = home - plane.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    plane.heading += diff * 0.35 * dt;
  }
  plane.y = Math.min(plane.y, 1500);

  // --- ground contact ------------------------------------------------------
  if (plane.y <= groundY) {
    const impact = -plane.verticalSpeed;
    const onStrip = isOnRunway(plane.x, plane.z);
    if (plane.airborne) {
      events.touchedDown = {
        impact, onStrip, speed: plane.speed,
        roll: Math.abs(plane.roll), pitch: plane.pitch,
      };
      const gentle = impact < 4.2 && Math.abs(plane.roll) < 0.38 && plane.pitch > -0.16;
      if (!gentle) {
        const hurt = clamp((impact - 3) * 9 + Math.abs(plane.roll) * 55 + (onStrip ? 0 : 14), 6, 100);
        plane.hull -= hurt;
        events.scraped = true;
        if (impact > 11 || plane.hull <= 0) events.crashed = true;
      } else if (!onStrip && plane.speed > 46) {
        plane.hull -= 10;                              // rough-field arrival
        events.scraped = true;
      }
      plane.gearBounce = gentle ? 0.25 : 0.6;
    }
    plane.y = groundY;
    plane.airborne = false;
    if (plane.pitch < 0) plane.pitch = 0;
    // Rolling resistance off the strip is heavy and shakes the airframe.
    if (!onStrip && plane.speed > 6) {
      plane.speed -= 9 * dt;
      if (plane.speed > 30) plane.hull -= 3.2 * dt;
    }
  } else if (plane.y > groundY + 1.2 && plane.speed > ROTATE_SPEED - 6) {
    plane.airborne = true;
  }
  plane.gearBounce = Math.max(0, plane.gearBounce - dt);
  plane.hull = clamp(plane.hull, 0, 100);
  if (plane.hull <= 0) events.crashed = true;
  return events;
}

// Did the segment the plane just flew pass through this ring's disc?
// prev/cur are positions before and after the step.
export function threadedRing(prev, cur, ring) {
  const nx = Math.sin(ring.heading), nz = -Math.cos(ring.heading);
  const dPrev = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const dCur = (cur.x - ring.x) * nx + (cur.z - ring.z) * nz;
  if ((dPrev < 0 && dCur < 0) || (dPrev > 0 && dCur > 0)) return false;
  const t = Math.abs(dPrev) / (Math.abs(dPrev) + Math.abs(dCur) + 1e-9);
  const px = prev.x + (cur.x - prev.x) * t;
  const py = prev.y + (cur.y - prev.y) * t;
  const pz = prev.z + (cur.z - prev.z) * t;
  const off = Math.hypot(px - ring.x, py - ring.y, pz - ring.z);
  return off < ring.radius;
}

// How good was that arrival, in words and points, for the debrief.
export function gradeLanding(td) {
  if (!td || !td.onStrip) return { label: 'Off-strip arrival', points: 150 };
  if (td.impact < 1.6 && td.speed < 46) return { label: 'Greased it on', points: 1500 };
  if (td.impact < 2.8) return { label: 'Smooth touchdown', points: 1100 };
  if (td.impact < 4.2) return { label: 'Firm but fair', points: 750 };
  return { label: 'Heavy arrival', points: 300 };
}
