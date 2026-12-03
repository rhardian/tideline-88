// The HUD and the menus are DOM, not canvas: the type stays sharp at every window size, the
// layout is CSS, and a screenshot captures exactly what a player sees. This module only writes
// text and widths into elements that index.html already holds.
import { CARS, MODES, PALETTE, RACE, TRACKS } from './config.js';
import { paintShowroom } from './render.js';
import { formatTime, playerPlace, fieldSize } from './world.js';

const $ = (id) => document.getElementById(id);

export function createHud() {
  const el = {
    hud: $('hud'),
    speed: $('speed-value'),
    gear: $('gear-value'),
    lap: $('lap-value'),
    place: $('place-value'),
    clock: $('clock-value'),
    lastLap: $('lastlap-value'),
    bestLap: $('bestlap-value'),
    nitro: $('nitro-fill'),
    drift: $('drift-pill'),
    gate: $('gate-wrap'),
    gateClock: $('gate-clock'),
    gateCount: $('gate-count'),
    trackName: $('track-name'),
    modeName: $('mode-name'),
    message: $('message'),
    minimap: $('minimap'),
    title: $('screen-title'),
    garage: $('screen-garage'),
    results: $('screen-results'),
    paused: $('screen-paused'),
    resultsBody: $('results-body'),
    carName: $('car-name'),
    carTeam: $('car-team'),
    carBlurb: $('car-blurb'),
    carStats: $('car-stats'),
    carSwatch: $('car-preview'),
    trackList: $('track-list'),
    modeList: $('mode-list'),
    titleBest: $('title-best'),
  };

  const mapCtx = el.minimap ? el.minimap.getContext('2d') : null;
  let lastHud = 0;

  function show(screen) {
    for (const [key, node] of [
      ['title', el.title],
      ['garage', el.garage],
      ['results', el.results],
      ['paused', el.paused],
    ]) {
      if (node) node.classList.toggle('shown', key === screen);
    }
    if (el.hud) el.hud.classList.toggle('shown', screen === 'race');
    el.gate?.classList.toggle('hidden', !(screen === 'race'));
  }

  /** Update the in-race HUD. Throttled: the numbers do not need 60 updates a second. */
  function update(race, menu, time) {
    if (!race || !el.speed) return;
    if (time - lastHud < 40) return;
    lastHud = time;

    const player = race.player;
    const kmh = Math.round((player.speed / 12000) * 292);
    el.speed.textContent = String(kmh).padStart(3, '0');
    el.gear.textContent = String(player.gear);
    el.lap.textContent = `${Math.min(player.lap, RACE.laps)}/${RACE.laps}`;
    el.place.textContent = race.mode === 'grid' ? `${playerPlace(race)}/${fieldSize(race)}` : '—';
    el.clock.textContent = formatTime(race.raceTime - race.lapStart);
    el.lastLap.textContent = player.lastLap === null ? '—' : formatTime(player.lastLap);
    el.bestLap.textContent = Number.isFinite(player.bestLap) ? formatTime(player.bestLap) : '—';
    el.nitro.style.width = `${Math.round(player.nitro * 100)}%`;
    el.trackName.textContent = race.trackDef.name;
    el.modeName.textContent = race.mode.toUpperCase();

    const drifting = player.drift > 0.42;
    el.drift.classList.toggle('on', drifting);

    if (race.mode === 'gauntlet') {
      el.gate.classList.remove('hidden');
      el.gateClock.textContent = race.gateClock.toFixed(1);
      el.gateCount.textContent = `${race.gateIndex}/${race.gates.length}`;
      el.gateClock.classList.toggle('low', race.gateClock < 6);
    } else {
      el.gate.classList.add('hidden');
    }

    const showMessage = race.message && race.raceTime < race.messageUntil;
    el.message.textContent = showMessage ? race.message : race.countdown > 0 ? String(Math.ceil(race.countdown)) : '';
    el.message.classList.toggle('shown', Boolean(showMessage) || race.countdown > 0);

    drawMinimap(race);
  }

  function drawMinimap(race) {
    if (!mapCtx) return;
    const size = el.minimap.width;
    mapCtx.clearRect(0, 0, size, size);
    mapCtx.fillStyle = 'rgba(6, 9, 14, 0.72)';
    mapCtx.beginPath();
    mapCtx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    mapCtx.fill();
    mapCtx.strokeStyle = 'rgba(255,255,255,0.18)';
    mapCtx.lineWidth = 2;
    mapCtx.stroke();

    const pad = 22;
    const toX = (v) => pad + v * (size - pad * 2);
    mapCtx.strokeStyle = 'rgba(244,241,232,0.5)';
    mapCtx.lineWidth = 3;
    mapCtx.beginPath();
    race.outline.forEach((point, index) => {
      const x = toX(point.x);
      const y = toX(point.z);
      if (index === 0) mapCtx.moveTo(x, y);
      else mapCtx.lineTo(x, y);
    });
    mapCtx.closePath();
    mapCtx.stroke();

    // The player, at the fraction of the lap travelled.
    const fraction = (race.player.position % race.track.length) / race.track.length;
    const point = race.outline[Math.floor(fraction * race.outline.length) % race.outline.length];
    if (point) {
      mapCtx.fillStyle = PALETTE.gold;
      mapCtx.beginPath();
      mapCtx.arc(toX(point.x), toX(point.z), 5, 0, Math.PI * 2);
      mapCtx.fill();
    }
    for (const rival of race.rivals) {
      const rf = (rival.position % race.track.length) / race.track.length;
      const rp = race.outline[Math.floor(rf * race.outline.length) % race.outline.length];
      if (!rp) continue;
      mapCtx.fillStyle = 'rgba(220,120,90,0.85)';
      mapCtx.beginPath();
      mapCtx.arc(toX(rp.x), toX(rp.z), 3, 0, Math.PI * 2);
      mapCtx.fill();
    }
  }

  // ---- menus --------------------------------------------------------------------------------

  function renderGarage(menu, best) {
    const car = CARS[menu.carIndex];
    el.carName.textContent = car.name;
    el.carTeam.textContent = car.team;
    el.carBlurb.textContent = car.blurb;
    if (el.carSwatch) paintShowroom(el.carSwatch, car);
    const rows = [
      ['Top speed', car.speed],
      ['Acceleration', car.accel],
      ['Grip', car.grip],
      ['Handling', car.handling],
      ['Nitro', car.nitro / 1.1],
    ];
    el.carStats.innerHTML = rows
      .map(
        ([label, value]) =>
          `<div class="stat"><span>${label}</span><i><b style="width:${Math.round(Math.min(1, value) * 100)}%"></b></i></div>`,
      )
      .join('');
    el.trackList.innerHTML = TRACKS.map(
      (track, index) =>
        `<button class="pick${index === menu.trackIndex ? ' on' : ''}" data-track="${index}">
           <strong>${track.name}</strong><small>${track.district} · ${track.length}</small>
         </button>`,
    ).join('');
    el.modeList.innerHTML = MODES.map(
      (mode, index) =>
        `<button class="pick${index === menu.modeIndex ? ' on' : ''}" data-mode="${index}">
           <strong>${mode.name}</strong><small>${mode.tag}</small>
         </button>`,
    ).join('');
    el.titleBest.textContent = best ? `best lap ${best}` : 'no lap set yet';
  }

  function renderResults(race, best) {
    const place = race.mode === 'grid' ? playerPlace(race) : 1;
    const rows = [
      ['Finish', race.player.finished ? formatTime(race.player.finishTime ?? 0) : 'out of time'],
      ['Best lap', Number.isFinite(race.player.bestLap) ? formatTime(race.player.bestLap) : '—'],
      ['Last lap', race.player.lastLap === null ? '—' : formatTime(race.player.lastLap)],
      ['Place', race.mode === 'grid' ? `${place} of ${fieldSize(race)}` : 'solo'],
      ['Track', `${race.trackDef.name} · ${race.trackDef.district}`],
      ['Car', `${race.car.name} · ${race.car.team}`],
      ['Mode', race.mode],
      ['Best lap stored', best ?? '—'],
    ];
    el.resultsBody.innerHTML = rows
      .map(([label, value]) => `<div class="row"><span>${label}</span><b>${value}</b></div>`)
      .join('');
  }

  return { show, update, renderGarage, renderResults, el };
}