// TIDELINE 88 — every tuning number and every piece of track data lives here.
//
// The game is a pseudo-3D racer drawn on a flat canvas: the road is a list of segments in world
// space, each one projected to the screen from a camera that sits just behind the player's car.
// Nothing here depends on the window size; the renderer scales one fixed 1280x720 frame.

export const FIELD = { width: 1280, height: 720 };

/** The simulation advances in fixed steps, so a slow frame replays the steps it missed. */
export const STEP = 1 / 60;

/** Road geometry. Lengths are world units; the projection turns them into pixels. */
export const ROAD = {
  segmentLength: 200,
  rumbleLength: 3,
  width: 2000,
  lanes: 3,
  drawDistance: 240,
  cameraHeight: 1050,
  fieldOfView: 100,
  fogDensity: 4.4,
  /** Every recipe length is multiplied by this, so one lap is a lap and not a sprint. */
  trackScale: 2.2,
};

const MAX_SPEED = ROAD.segmentLength / STEP;

export const PHYSICS = {
  maxSpeed: MAX_SPEED,
  accel: MAX_SPEED / 4.4,
  brake: -MAX_SPEED / 1.6,
  decel: -MAX_SPEED / 6,
  offRoadDecel: -MAX_SPEED / 1.8,
  offRoadLimit: MAX_SPEED / 3.6,
  /** How hard the car is pulled toward the outside of a curve, per unit of curve and speed. */
  centrifugal: 0.32,
  /** Steering authority at a standstill and at top speed. */
  steerLow: 1.0,
  steerHigh: 0.42,
  /** Lateral metres per second at full lock, at the reference speed. */
  steerRate: 1.9,
  driftGrip: 0.62,
  nitroDrain: 0.42,
  nitroCharge: 0.07,
};

export const RACE = {
  laps: 3,
  countdown: 3.2,
  checkpointSeconds: 26,
  gridRivals: 7,
  gauntletGates: 9,
};

/** The six machines. Speeds are fractions of the engine's ceiling, so a slow car still drives. */
export const CARS = [
  {
    id: 'kestrel',
    name: 'Kestrel 4',
    team: 'Saltpan Works',
    body: '#e8e2d2',
    accent: '#c8452f',
    speed: 0.94,
    accel: 0.9,
    grip: 0.92,
    handling: 0.95,
    nitro: 1.0,
    blurb: 'Light alloy, twitchy at the limit, kind on the brakes.',
  },
  {
    id: 'marlin',
    name: 'Marlin GT',
    team: 'Dike Motors',
    body: '#2f6f8f',
    accent: '#f2c14e',
    speed: 1.0,
    accel: 0.82,
    grip: 0.88,
    handling: 0.82,
    nitro: 1.1,
    blurb: 'The long-legged one. Wins on straights, complains in hairpins.',
  },
  {
    id: 'cinder',
    name: 'Cinder 8',
    team: 'Ironline',
    body: '#8f2f2a',
    accent: '#f0a35e',
    speed: 0.9,
    accel: 0.97,
    grip: 0.95,
    handling: 0.9,
    nitro: 0.95,
    blurb: 'Short gears, huge torque, built for the first hundred metres.',
  },
  {
    id: 'gull',
    name: 'Gull S',
    team: 'Kelpline',
    body: '#dfe6e9',
    accent: '#2f9e8f',
    speed: 0.88,
    accel: 0.93,
    grip: 1.0,
    handling: 1.0,
    nitro: 0.9,
    blurb: 'The scalpel. Slow to arrive, impossible to shake once it does.',
  },
  {
    id: 'ember',
    name: 'Ember V6',
    team: 'Redline Pass',
    body: '#f0a35e',
    accent: '#3a2b2b',
    speed: 0.97,
    accel: 0.88,
    grip: 0.86,
    handling: 0.88,
    nitro: 1.05,
    blurb: 'A blunt instrument with a very loud exhaust note.',
  },
  {
    id: 'tide',
    name: 'Tide Runner',
    team: 'Meridian',
    body: '#5a6b7a',
    accent: '#8fe3d0',
    speed: 0.92,
    accel: 0.86,
    grip: 0.94,
    handling: 0.97,
    nitro: 1.0,
    blurb: 'The all-rounder the factory never admits it built for itself.',
  },
];

/**
 * Tracks are recipes, not hand-placed points: `build` reads the numbers in order and lays out
 * straights, curves and hills. `landmark` puts one named silhouette at a fixed distance so a
 * single screenshot is enough to tell the tracks apart.
 */
export const TRACKS = [
  {
    id: 'saltpan',
    side: 'salt',
    name: 'Saltpan Sweep',
    district: 'Meridian Flats',
    length: '4.2 km',
    sky: ['#20143a', '#7a3a63', '#e08a5a'],
    sun: '#ffd9a0',
    ground: ['#6b5a52', '#5a4a44'],
    road: ['#3a3330', '#38312e'],
    rumble: ['#f2e6d0', '#c8452f'],
    lane: '#f2e6d0',
    haze: '#e08a5a',
    landmark: { kind: 'masts', color: '#1b1226', at: 0.42 },
    mood: 'Dusk over a dry salt lake, the horizon a long smear of orange.',
    build: [
      ['straight', 40],
      ['curve', 3, 60],
      ['straight', 30],
      ['curve', -4, 70],
      ['hill', 30, 40],
      ['straight', 20],
      ['curve', 5, 80],
      ['straight', 40],
      ['curve', -2, 40],
      ['hill', -30, 50],
      ['straight', 30],
      ['curve', 2, 50],
      ['straight', 60],
    ],
  },
  {
    id: 'dike',
    side: 'sea',
    name: 'Dike Run',
    district: 'North Seawall',
    length: '5.8 km',
    sky: ['#070d1c', '#12294a', '#2f5f7a'],
    sun: '#cfe8ff',
    ground: ['#10202c', '#0c1822'],
    road: ['#22282c', '#1f2428'],
    rumble: ['#e8f4ff', '#2f6f8f'],
    lane: '#9fd8e8',
    haze: '#2f5f7a',
    landmark: { kind: 'lighthouse', color: '#0a1520', at: 0.55 },
    mood: 'Night on the sea wall, lamp posts ticking past like a metronome.',
    build: [
      ['straight', 50],
      ['curve', -3, 70],
      ['hill', 40, 30],
      ['curve', 4, 90],
      ['straight', 20],
      ['curve', -5, 60],
      ['straight', 50],
      ['hill', -40, 40],
      ['curve', 2, 50],
      ['straight', 30],
      ['curve', -3, 80],
      ['straight', 50],
      ['hill', 20, 30],
      ['straight', 40],
    ],
  },
  {
    id: 'kelp',
    side: 'kelp',
    name: 'Kelp Bridge',
    district: 'South Sound',
    length: '3.9 km',
    sky: ['#0d1f1c', '#2c5148', '#8fb8a8'],
    sun: '#d8f0e4',
    ground: ['#1b2f2a', '#162622'],
    road: ['#2a2f2b', '#262b27'],
    rumble: ['#dff0e6', '#2f9e8f'],
    lane: '#bfe8d8',
    haze: '#8fb8a8',
    landmark: { kind: 'arches', color: '#0d1c19', at: 0.36 },
    mood: 'Low fog on a timber bridge, the water the colour of old glass.',
    build: [
      ['straight', 30],
      ['curve', 6, 50],
      ['straight', 20],
      ['curve', -6, 50],
      ['hill', 50, 20],
      ['straight', 30],
      ['curve', 2, 90],
      ['straight', 40],
      ['curve', -2, 90],
      ['hill', -20, 30],
      ['straight', 50],
      ['curve', 4, 40],
      ['straight', 30],
    ],
  },
  {
    id: 'redline',
    side: 'rock',
    name: 'Redline Pass',
    district: 'East Scarp',
    length: '6.1 km',
    sky: ['#1a0b1e', '#5b1f3f', '#d9584f'],
    sun: '#ffb27a',
    ground: ['#3b2029', '#331a22'],
    road: ['#2e2626', '#2a2323'],
    rumble: ['#ffe0c8', '#8f2f2a'],
    lane: '#ffd0b0',
    haze: '#d9584f',
    landmark: { kind: 'pylons', color: '#14080e', at: 0.5 },
    mood: 'A cut through red rock, the sun going down in the only gap.',
    build: [
      ['straight', 40],
      ['curve', -6, 60],
      ['hill', 50, 30],
      ['curve', 6, 60],
      ['straight', 20],
      ['curve', -3, 100],
      ['straight', 40],
      ['hill', -40, 40],
      ['curve', 4, 50],
      ['straight', 30],
      ['curve', -4, 50],
      ['straight', 60],
      ['hill', 30, 30],
      ['straight', 30],
    ],
  },
];

export const MODES = [
  {
    id: 'grid',
    name: 'Gridline',
    tag: '8 cars, 3 laps',
    brief: 'A full grid, elbows out. Points for every place you take and every lap you lead.',
  },
  {
    id: 'time',
    name: 'Time Trial',
    tag: 'solo, 3 laps',
    brief: 'Nobody to blame. Three laps, a ghost of your best, and the clock.',
  },
  {
    id: 'gauntlet',
    name: 'Gauntlet',
    tag: '9 gates, one clock',
    brief: 'A gate every few hundred metres and a clock that never stops eating itself.',
  },
];

export const PALETTE = {
  ink: '#0b0d12',
  panel: 'rgba(9, 12, 18, 0.82)',
  panelLine: 'rgba(255, 255, 255, 0.14)',
  text: '#f4f1e8',
  muted: '#9aa3ad',
  gold: '#f2c14e',
  red: '#c8452f',
  green: '#4ec9a0',
};

export const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/** Where the best lap and the last-used car are kept (this browser only). */
export const STORE_KEY = 'tideline88.v1';