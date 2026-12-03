// Boot, input and the one loop.
//
// The loop reads the keyboard once a frame, advances the race in fixed 1/60 s steps (a slow frame
// replays the steps it missed, a fast one does not), then paints the world and lets the HUD catch
// up. Five screens: title, garage, race, paused, results.
//
// ?shot=<scene>&seed=N stages a scene instead of running the loop and sets window.__shotReady once
// two frames are on the canvas, which is what the screenshot script waits for.
import { CARS, MODES, RACE, STEP, STORE_KEY, TRACKS } from './config.js';
import { createAllTracks, trackOutline } from './road.js';
import { createRace, stepRace, formatTime, EVENT_FINISH } from './world.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const hud = createHud();

const tracks = createAllTracks();
const outlines = {};
for (const entry of tracks) outlines[entry.def.id] = trackOutline(entry.def);

const menu = {
  carIndex: 0,
  trackIndex: 0,
  modeIndex: 0,
  pick: 0,
};

function readStore() {
  try {
    return JSON.parse(window.localStorage.getItem(STORE_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

function writeStore(patch) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ ...readStore(), ...patch }));
  } catch {
    // Private windows have no storage: the choice then lasts this visit only.
  }
}

const store = readStore();
if (Number.isInteger(store.carIndex) && CARS[store.carIndex]) menu.carIndex = store.carIndex;
if (Number.isInteger(store.trackIndex) && TRACKS[store.trackIndex]) menu.trackIndex = store.trackIndex;
if (Number.isInteger(store.modeIndex) && MODES[store.modeIndex]) menu.modeIndex = store.modeIndex;

let screen = 'title';
let race = null;

// ---- input -----------------------------------------------------------------------------------

const KEYS = new Map();
const pressed = new Set();

const BINDINGS = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
  Space: 'boost',
  Enter: 'confirm',
  KeyP: 'pause',
  Escape: 'pause',
  KeyR: 'restart',
};

window.addEventListener('keydown', (event) => {
  const action = BINDINGS[event.code];
  if (!action) return;
  event.preventDefault();
  if (!KEYS.get(action)) pressed.add(action);
  KEYS.set(action, true);
});

window.addEventListener('keyup', (event) => {
  const action = BINDINGS[event.code];
  if (!action) return;
  KEYS.set(action, false);
});

window.addEventListener('blur', () => KEYS.clear());

function takePressed(action) {
  if (!pressed.has(action)) return false;
  pressed.delete(action);
  return true;
}

function controls() {
  return {
    left: Boolean(KEYS.get('left')),
    right: Boolean(KEYS.get('right')),
    up: Boolean(KEYS.get('up')),
    down: Boolean(KEYS.get('down')),
    boost: Boolean(KEYS.get('boost')),
  };
}

// ---- screens ---------------------------------------------------------------------------------

function announce(text) {
  if (status) status.textContent = text;
}

function bestLapLabel() {
  const value = store.bestLap;
  return Number.isFinite(value) ? formatTime(value) : null;
}

function toTitle() {
  screen = 'title';
  hud.show('title');
  announce('TIDELINE 88. Press Enter to choose a car and a track.');
}

function toGarage() {
  screen = 'garage';
  hud.renderGarage(menu, bestLapLabel());
  hud.show('garage');
  announce('Garage. Arrow keys choose. Enter races.');
}

function startRace() {
  const car = CARS[menu.carIndex];
  const entry = tracks[menu.trackIndex];
  const mode = MODES[menu.modeIndex].id;
  race = createRace({
    mode,
    trackDef: entry.def,
    track: entry.track,
    car,
    seed,
    outline: outlines[entry.def.id],
  });
  writeStore({ carIndex: menu.carIndex, trackIndex: menu.trackIndex, modeIndex: menu.modeIndex });
  screen = 'race';
  hud.show('race');
  announce(`${mode} on ${entry.def.name} in the ${car.name}.`);
}

function toResults() {
  screen = 'results';
  const lap = race.player.bestLap;
  const best = Number.isFinite(lap) && (!Number.isFinite(store.bestLap) || lap < store.bestLap) ? lap : store.bestLap;
  if (Number.isFinite(lap)) writeStore({ bestLap: best });
  hud.renderResults(race, Number.isFinite(best) ? formatTime(best) : null);
  hud.show('results');
  announce(`Race over. ${race.player.finished ? 'Finished' : 'Retired'}.`);
}

// ---- menus react to the mouse as well as the keyboard ----------------------------------------

document.addEventListener('click', (event) => {
  const trackButton = event.target.closest?.('[data-track]');
  const modeButton = event.target.closest?.('[data-mode]');
  if (trackButton) {
    menu.trackIndex = Number(trackButton.dataset.track);
    hud.renderGarage(menu, bestLapLabel());
    return;
  }
  if (modeButton) {
    menu.modeIndex = Number(modeButton.dataset.mode);
    hud.renderGarage(menu, bestLapLabel());
    return;
  }
  if (screen === 'title') toGarage();
  else if (screen === 'garage') startRace();
  else if (screen === 'results') toGarage();
  else if (screen === 'paused') screen = 'race';
  hud.show(screen);
});

// ---- the loop --------------------------------------------------------------------------------

let accumulator = 0;
let last = performance.now();

function handleMenuInput() {
  if (screen !== 'garage') return;
  if (takePressed('left')) menu.carIndex = (menu.carIndex + CARS.length - 1) % CARS.length;
  if (takePressed('right')) menu.carIndex = (menu.carIndex + 1) % CARS.length;
  if (takePressed('up')) menu.trackIndex = (menu.trackIndex + TRACKS.length - 1) % TRACKS.length;
  if (takePressed('down')) menu.trackIndex = (menu.trackIndex + 1) % TRACKS.length;
  hud.renderGarage(menu, bestLapLabel());
}

function frame(now) {
  const elapsed = Math.min((now - last) / 1000, MAX_FRAME);
  last = now;
  time += elapsed * 1000;

  handleMenuInput();

  if (screen === 'title' && (takePressed('confirm') || takePressed('up'))) toGarage();
  else if (screen === 'garage' && takePressed('confirm')) startRace();
  else if (screen === 'results' && (takePressed('confirm') || takePressed('restart'))) toGarage();
  else if (screen === 'race') {
    if (takePressed('pause')) {
      screen = 'paused';
      hud.show('paused');
      announce('Paused.');
    } else {
      accumulator += elapsed;
      const keys = controls();
      race.player.braking = keys.down;
      while (accumulator >= STEP) {
        const events = stepRace(race, STEP, keys);
        accumulator -= STEP;
        if (events & EVENT_FINISH) {
          toResults();
          accumulator = 0;
          break;
        }
      }
    }
  } else if (screen === 'paused') {
    if (takePressed('pause') || takePressed('confirm')) {
      screen = 'race';
      hud.show('race');
    }
    if (takePressed('restart')) {
      accumulator = 0;
      startRace();
    }
  }

  if (race) {
    renderer.draw(race, time);
    hud.update(race, menu, time);
  }
  requestAnimationFrame(frame);
}

let time = 0;

// ---- boot ----------------------------------------------------------------------------------

if (shotName) {
  const scene = stageShot(shotName, {
    renderer,
    hud,
    menu,
    tracks,
    outlines,
    seed,
    bestLapLabel,
  });
  let painted = 0;
  const paint = () => {
    renderer.draw(scene.race, scene.time);
    hud.update(scene.race, menu, scene.time);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  hud.show(scene.screen);
  requestAnimationFrame(paint);
} else {
  renderer.draw(createRace({
    mode: 'grid',
    trackDef: tracks[0].def,
    track: tracks[0].track,
    car: CARS[0],
    seed,
    outline: outlines[tracks[0].def.id],
  }), 0);
  toTitle();
  requestAnimationFrame(frame);
}
