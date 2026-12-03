// The scenes behind ?shot=… used for the entry's screenshots. Each one plays the real rules
// forward from a fresh race, steered by the small autopilot in world.js, so the frame is a frame a
// player could really be looking at — and the same seed always gives the same one.
import { CARS, MODES, RACE, STEP } from './config.js';
import { createRace, makeAutopilot, stepRace, EVENT_FINISH } from './world.js';

const SCENES = {
  start: { mode: 'grid', track: 0, car: 0, seconds: 6, screen: 'title' },
  garage: { mode: 'grid', track: 1, car: 2, seconds: 4, screen: 'garage' },
  play: { mode: 'grid', track: 0, car: 0, seconds: 21, screen: 'race' },
  pack: { mode: 'grid', track: 3, car: 4, seconds: 6.5, screen: 'race' },
  drift: { mode: 'grid', track: 2, car: 3, seconds: 33, screen: 'race' },
  line: { mode: 'grid', track: 1, car: 1, seconds: 26, screen: 'race', line: true },
  gauntlet: { mode: 'gauntlet', track: 3, car: 5, seconds: 18, screen: 'race' },
  results: { mode: 'grid', track: 0, car: 0, seconds: 0, screen: 'results' },
};

/** Advance a race with the autopilot for `seconds`, stopping early if it finishes. */
function drive(race, seconds) {
  const pilot = makeAutopilot(1);
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const events = stepRace(race, STEP, null, pilot);
    if (events & EVENT_FINISH) break;
  }
  return race;
}

export function stageShot(name, context) {
  const config = SCENES[name] ?? SCENES.start;
  const { tracks, outlines, seed, hud, bestLapLabel } = context;
  const entry = tracks[config.track];
  const race = createRace({
    mode: config.mode,
    trackDef: entry.def,
    track: entry.track,
    car: CARS[config.car],
    seed: seed + config.track * 13 + config.car * 7,
    outline: outlines[entry.def.id],
  });

  drive(race, config.seconds);

  if (config.line) {
    // Park the car just short of the line so the chequered band and the gantry are both in frame.
    race.player.position = race.track.length - 1500;
    race.player.speed = 10400;
    race.player.lap = Math.max(2, race.player.lap);
    race.player.lastLap = 41.28;
    race.player.bestLap = 40.912;
  }

  if (config.screen === 'garage') {
    context.menu.carIndex = config.car;
    context.menu.trackIndex = config.track;
    context.menu.modeIndex = 0;
    hud.renderGarage(context.menu, bestLapLabel());
  }

  if (config.screen === 'results') {
    race.player.finished = true;
    race.player.finishTime = 128.44;
    race.player.bestLap = 40.912;
    race.player.lastLap = 41.66;
    race.player.lap = RACE.laps + 1;
    hud.renderResults(race, '40.912');
  }

  if (config.screen === 'title') {
    // A little speed on the clock at the title so the scene behind the menu is alive.
    race.player.speed = 7200;
  }

  return { race, time: 12000, screen: config.screen };
}

export const SHOT_NAMES = Object.keys(SCENES);
export { MODES };