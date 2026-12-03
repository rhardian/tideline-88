// The race itself, with no drawing in it: one car the player drives, a handful of rivals on rails
// with a small amount of sense, laps, clocks, gates and the odd collision.
import { PHYSICS, RACE, ROAD, CARS } from './config.js';
import { segmentAt } from './road.js';

const SEG = ROAD.segmentLength;
const MAX_SPEED = PHYSICS.maxSpeed;

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_GATE = 4;
export const EVENT_COLLIDE = 8;
export const EVENT_COUNTDOWN = 16;
export const EVENT_GO = 32;

/** Seconds as m:ss.mmm — the clock the HUD and the results share. */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00.000';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

/** A rival's car, picked from the same six so the grid is never two identical machines. */
function rivalCars(seed) {
  const pool = CARS.slice();
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = (seed * (i + 7)) % (i + 1);
    const swap = pool[i];
    pool[i] = pool[j];
    pool[j] = swap;
  }
  return pool;
}

export function createRace({ mode, trackDef, track, car, seed = 1, outline }) {
  const rivals = [];
  if (mode === 'grid') {
    const cars = rivalCars(seed);
    for (let i = 0; i < RACE.gridRivals; i += 1) {
      const rivalCar = cars[(i + 1) % cars.length];
      rivals.push({
        id: `rival-${i}`,
        car: rivalCar,
        // The field starts ahead of the player, so the first lap is a climb through the pack.
        position: 8 * SEG + SEG * (2.4 + i * 1.9),
        offset: i % 2 === 0 ? -0.42 : 0.42,
        lane: i % 2 === 0 ? -0.42 : 0.42,
        speed: 0,
        targetSpeed: MAX_SPEED * (0.78 + ((i * 13) % 17) / 100) * rivalCar.speed,
        lap: 1,
        finishTime: null,
        bump: 0,
      });
    }
  }

  const gates = [];
  if (mode === 'gauntlet') {
    for (let i = 0; i < RACE.gauntletGates; i += 1) {
      gates.push({ position: (track.length / RACE.gauntletGates) * (i + 0.55), passed: false });
    }
  }

  return {
    mode,
    trackDef,
    track,
    outline,
    car,
    seed,
    rivals,
    gates,
    segment: track.segments[0],
    player: {
      position: 8 * SEG,
      offset: 0,
      speed: 0,
      gear: 1,
      nitro: 1,
      drift: 0,
      steer: 0,
      lap: 1,
      finished: false,
      finishTime: null,
      bump: 0,
      bestLap: Infinity,
      lastLap: null,
      leadLaps: 0,
    },
    countdown: RACE.countdown,
    raceTime: 0,
    lapStart: 0,
    gateClock: RACE.checkpointSeconds,
    gateIndex: 0,
    events: 0,
    finishedOrder: [],
    message: null,
    messageUntil: 0,
  };
}

/** Rank of the player among the field, 1-based, by lap then by distance down the road. */
export function playerPlace(race) {
  if (race.mode !== 'grid') return 1;
  const playerProgress = (race.player.lap - 1) * race.track.length + race.player.position;
  let ahead = 0;
  for (const rival of race.rivals) {
    const rivalProgress = (rival.lap - 1) * race.track.length + rival.position;
    if (rivalProgress > playerProgress) ahead += 1;
  }
  return ahead + 1;
}

export function fieldSize(race) {
  return race.mode === 'grid' ? race.rivals.length + 1 : 1;
}

/** Nitro can only be spent while there is some, and refills with clean, fast, on-road running. */
function nitroStep(race, dt, throttle, boost, onRoad) {
  const player = race.player;
  if (boost && player.nitro > 0 && player.speed > MAX_SPEED * 0.12) {
    player.nitro = Math.max(0, player.nitro - PHYSICS.nitroDrain * dt);
    return true;
  }
  if (onRoad && throttle && player.speed > MAX_SPEED * 0.4) {
    player.nitro = Math.min(1, player.nitro + PHYSICS.nitroCharge * dt);
  }
  return false;
}

/**
 * One fixed step. `keys` is the live input map; `autopilot` drives the car instead when a
 * screenshot scene needs a human-looking frame without a human at the keyboard.
 */
export function stepRace(race, dt, keys, autopilot = null) {
  const player = race.player;
  const events = { fired: 0 };
  const controls = autopilot ? autopilot(race) : keys;

  if (race.countdown > 0) {
    const before = Math.ceil(race.countdown);
    race.countdown = Math.max(0, race.countdown - dt);
    const after = Math.ceil(race.countdown);
    if (before !== after) {
      race.events |= after > 0 ? EVENT_COUNTDOWN : EVENT_GO;
      race.message = after > 0 ? String(after) : 'GO';
      race.messageUntil = race.raceTime + (after > 0 ? 0.9 : 0.7);
    }
    // The engine still turns over on the line: the needle lifts a little, the car does not move.
    player.speed = Math.max(player.speed, MAX_SPEED * 0.02);
    return race.events;
  }

  race.raceTime += dt;

  // ---- steering, throttle, brakes ------------------------------------------------------------
  const speedFraction = player.speed / MAX_SPEED;
  const steerAuthority = PHYSICS.steerLow + (PHYSICS.steerHigh - PHYSICS.steerLow) * speedFraction;
  let steer = 0;
  if (controls.left) steer -= 1;
  if (controls.right) steer += 1;

  const segmentNow = segmentAt(race.track, player.position);
  race.segment = segmentNow;

  const curvePull = segmentNow.curve * PHYSICS.centrifugal * speedFraction * speedFraction * 0.01;
  player.steer += (steer * steerAuthority - player.steer) * Math.min(1, dt * 9);
  player.offset += (player.steer * PHYSICS.steerRate * dt) / 1.6 - curvePull * dt;
  player.drift = clamp(player.offset ** 2 * 2.4 + Math.abs(segmentNow.curve) * 0.08 * speedFraction, 0, 1);

  const boosting = nitroStep(race, dt, controls.up, controls.boost, Math.abs(player.offset) < 1);
  const topSpeed = MAX_SPEED * race.car.speed * (boosting ? 1.16 : 1);

  if (controls.up) player.speed += PHYSICS.accel * race.car.accel * dt * (boosting ? 1.5 : 1);
  else if (controls.down) player.speed += PHYSICS.brake * dt;
  else player.speed += PHYSICS.decel * dt;

  const offRoad = Math.abs(player.offset) > 1;
  if (offRoad) {
    if (player.speed > PHYSICS.offRoadLimit) player.speed += PHYSICS.offRoadDecel * dt;
    player.offset = clamp(player.offset, -1.6, 1.6);
  }

  player.speed = clamp(player.speed, 0, topSpeed);
  player.gear = Math.max(1, Math.min(6, 1 + Math.floor(speedFraction * 6)));
  player.position += player.speed * dt;
  player.boost = boosting;

  // ---- rivals ---------------------------------------------------------------------------------
  for (const rival of race.rivals) {
    if (rival.finishTime !== null) continue;
    const rivalCurve = segmentAt(race.track, rival.position).curve;
    const wobble = Math.sin((rival.position / 9000 + rival.id.length) * 1.7) * 0.16;
    rival.offset += ((rival.lane + wobble) - rival.offset) * Math.min(1, dt * 1.4);
    rival.offset = clamp(rival.offset, -0.9, 0.9);
    // Slower through the bends, and quick to get back on the throttle.
    const bendPenalty = 1 - Math.min(0.22, Math.abs(rivalCurve) * 0.02);
    const wanted = rival.targetSpeed * bendPenalty;
    rival.speed += (wanted - rival.speed) * Math.min(1, dt * 0.9);
    rival.position += rival.speed * dt;

    // A rival that has run a whole lap goes round again.
    const before = Math.floor(rival.position / race.track.length);
    if (before > 0) {
      rival.lap += 1;
      rival.position -= race.track.length;
      if (rival.lap > RACE.laps) {
        rival.finishTime = race.raceTime;
        race.finishedOrder.push(rival.id);
      }
    }
  }

  // ---- contact between the player and a rival ----------------------------------------------
  for (const rival of race.rivals) {
    if (rival.finishTime !== null) continue;
    const gap = rival.position - player.position;
    if (Math.abs(gap) < SEG * 1.15 && Math.abs(rival.offset - player.offset) < 0.34) {
      const push = Math.sign(player.offset - rival.offset) || 1;
      player.offset += push * dt * 1.6;
      rival.offset -= push * dt * 1.1;
      player.speed *= 0.986;
      rival.bump = 1;
      race.events |= EVENT_COLLIDE;
      player.bump = 1;
    }
    rival.bump = Math.max(0, rival.bump - dt * 3);
  }
  player.bump = Math.max(0, player.bump - dt * 3);

  // ---- the lap line ---------------------------------------------------------------------------
  const lapIndex = Math.floor(player.position / race.track.length);
  if (lapIndex >= 1) {
    player.position -= race.track.length;
    const lapSeconds = race.raceTime - race.lapStart;
    player.lastLap = lapSeconds;
    if (lapSeconds < player.bestLap) player.bestLap = lapSeconds;
    race.lapStart = race.raceTime;
    player.lap += 1;
    if (player.lap > RACE.laps) {
      player.finished = true;
      player.finishTime = race.raceTime;
      race.finishedOrder.push('player');
      race.events |= EVENT_FINISH;
    } else {
      // No centre banner here: the gantry over the line and the lap counter both carry it, and a
      // third copy in the middle of the screen only reads as debug text.
      race.events |= EVENT_LAP;
    }
  }

  // ---- gauntlet gates --------------------------------------------------------------------------
  if (race.mode === 'gauntlet') {
    race.gateClock -= dt;
    const gate = race.gates[race.gateIndex];
    if (gate) {
      const distance = gate.position - player.position;
      if (distance < SEG && distance > -SEG) {
        race.events |= EVENT_GATE;
        race.gateIndex += 1;
        race.gateClock = Math.min(RACE.checkpointSeconds, race.gateClock + 14);
        race.message = `GATE ${race.gateIndex} / ${race.gates.length}`;
        race.messageUntil = race.raceTime + 1.2;
      }
    }
    if (race.gateClock <= 0) {
      player.finished = true;
      player.finishTime = race.raceTime;
      race.finishedOrder.push('player');
      race.events |= EVENT_FINISH;
    }
  }

  return race.events;
}

/**
 * A tiny pilot used by the screenshot scenes: hold the throttle, steer toward the middle of the
 * road and back off when a bend is tight. It is not a good driver, it is a believable one.
 */
export function makeAutopilot(aggression = 1) {
  return (race) => {
    const segment = segmentAt(race.track, race.player.position);
    const want = -segment.curve * 0.06 * aggression;
    const delta = want - race.player.offset;
    return {
      up: race.player.speed < MAX_SPEED * 0.94,
      down: false,
      left: delta < -0.03,
      right: delta > 0.03,
      boost: race.player.nitro > 0.25 && Math.abs(segment.curve) < 1.5,
    };
  };
}

/** Where the player's car should sit on the road, in segments, for drawing. */
export function playerDepth(race) {
  return race.player.position;
}