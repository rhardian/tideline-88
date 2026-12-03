// The world on the canvas: sky, far scenery, the road ribbon, the cars on it. The HUD lives in the
// DOM (see hud.js) so its type stays crisp at any window size; everything here is painted from the
// same 1280x720 logical frame and scaled once at the start of a draw.
import { FIELD, ROAD, PALETTE, FONT } from './config.js';
import { depthFor, project, segmentAt } from './road.js';

const W = FIELD.width;
const H = FIELD.height;
const SEG = ROAD.segmentLength;
const CAMERA_DEPTH = depthFor(ROAD.fieldOfView);
const PLAYER_Z = ROAD.cameraHeight * CAMERA_DEPTH;

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

/** Exponential fog, matching the horizon haze: 1 at the camera, 0 at the draw distance. */
function fog(distance) {
  return 1 / Math.exp(distance * distance * ROAD.fogDensity);
}

function laneDash(index) {
  return Math.floor(index / 5) % 2 === 0;
}

/** Lighten (positive) or darken (negative) a #rrggbb colour by a fraction of full range. */
function shade(hex, amount) {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  const mix = (c) => clamp(Math.round(c + 255 * amount), 0, 255);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let scale = 1;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    // Fit the fixed frame inside the window, never crop it, never stretch it.
    scale = Math.min(canvas.width / W, canvas.height / H);
  }

  /** Draw the world for `race`. Returns nothing: the HUD is separate. */
  function draw(race, time) {
    ctx.save();
    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate((canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();

    drawSky(race, time);
    drawRoad(race);
    drawPlayer(race, time);

    ctx.restore();
  }

  // ---- sky and far scenery ----------------------------------------------------------------

  function drawSky(race, time) {
    const palette = race.trackDef;
    const horizon = H * 0.5;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, palette.sky[0]);
    sky.addColorStop(0.62, palette.sky[1]);
    sky.addColorStop(1, palette.sky[2]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizon + 2);

    // Sun, low and wide, with a faint halo.
    const sunX = W * 0.72;
    const sunY = horizon - H * 0.11;
    const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 210);
    halo.addColorStop(0, palette.sun);
    halo.addColorStop(0.28, `${palette.sun}bb`);
    halo.addColorStop(1, '#00000000');
    ctx.fillStyle = halo;
    ctx.fillRect(sunX - 220, sunY - 220, 440, 440);
    ctx.fillStyle = palette.sun;
    ctx.beginPath();
    ctx.ellipse(sunX, sunY, 74, 54, 0, 0, Math.PI * 2);
    ctx.fill();

    // Two parallax ridges. Their shape comes from the track's own curve data, so each track has
    // its own skyline and it does not shimmer as the camera moves.
    const drift = ((race.player.position / race.track.length) * W * 0.35) % W;
    drawRidge(horizon - 26, drift * 0.35, palette, 0.55, 0.035, 11);
    drawRidge(horizon - 4, drift * 0.7, palette, 0.85, 0.06, 23);

    // Ground plane below the horizon: the dry flat, the sea, the fog.
    const ground = ctx.createLinearGradient(0, horizon, 0, H);
    ground.addColorStop(0, palette.ground[0]);
    ground.addColorStop(1, palette.ground[1]);
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon, W, H - horizon);
  }

  function drawRidge(baseY, offset, palette, darkness, frequency, seed) {
    ctx.beginPath();
    ctx.moveTo(-20, baseY + 30);
    for (let x = -20; x <= W + 20; x += 16) {
      const t = (x + offset) * frequency;
      const h =
        Math.sin(t * 1.7 + seed) * 14 +
        Math.sin(t * 0.61 + seed * 2.3) * 22 +
        Math.sin(t * 3.1 + seed * 0.7) * 6;
      ctx.lineTo(x, baseY - h * darkness);
    }
    ctx.lineTo(W + 20, baseY + 30);
    ctx.closePath();
    ctx.fillStyle = shade(palette.haze, -0.34 * darkness);
    ctx.globalAlpha = 0.55 + darkness * 0.35;
    ctx.fill();
    ctx.globalAlpha = 1;
  }


  // ---- the road ----------------------------------------------------------------------------

  function drawRoad(race) {
    const track = race.track;
    const palette = race.trackDef;
    const position = race.player.position;
    const segments = track.segments;
    const count = segments.length;

    const base = segmentAt(track, position);
    const basePercent = (position % SEG) / SEG;
    const playerSegment = segmentAt(track, position + PLAYER_Z);
    const playerPercent = ((position + PLAYER_Z) % SEG) / SEG;
    const playerY = playerSegment.y + (nextY(track, playerSegment) - playerSegment.y) * playerPercent;

    let x = 0;
    let dx = -(base.curve * basePercent);
    let maxY = H;
    const drawn = [];

    for (let n = 0; n < ROAD.drawDistance; n += 1) {
      const segment = segments[(base.index + n) % count];
      const looped = segment.index < base.index;
      const cameraZ = number(position - (looped ? track.length : 0));
      const p1 = {
        worldX: x * ROAD.width,
        worldY: segment.y,
        worldZ: segment.z,
      };
      const p2 = {
        worldX: (x + dx) * ROAD.width,
        worldY: nextY(track, segment),
        worldZ: segment.z + SEG,
      };
      project(p1, 0, playerY + ROAD.cameraHeight, cameraZ, CAMERA_DEPTH, W, H, ROAD.width);
      project(p2, 0, playerY + ROAD.cameraHeight, cameraZ, CAMERA_DEPTH, W, H, ROAD.width);
      p1.z = cameraZ - segment.z;
      p2.z = cameraZ - (segment.z + SEG);
      p1.fog = fog(n / ROAD.drawDistance);
      p2.fog = p1.fog;

      x += dx;
      dx += segment.curve;

      if (p1.cameraZ <= CAMERA_DEPTH || p2.screenY >= maxY) continue;
      drawn.push({ segment, p1, p2 });
      maxY = p2.screenY;
    }

    // Paint the far segments first, so near ones cover them.
    for (let i = drawn.length - 1; i >= 0; i -= 1) {
      drawSegment(drawn[i].segment, drawn[i].p1, drawn[i].p2, palette);
    }

    // Sprites and cars, again far to near.
    for (let i = drawn.length - 1; i >= 0; i -= 1) {
      const { segment, p1 } = drawn[i];
      for (const sprite of segment.sprites) drawSprite(sprite, p1, palette, race);
    }
    drawRivals(race, drawn);
  }

  function nextY(track, segment) {
    const next = track.segments[(segment.index + 1) % track.segments.length];
    return next.y;
  }

  function number(value) {
    return Number.isFinite(value) ? value : 0;
  }

  /**
   * The land either side of the road. Each circuit has its own edge furniture, so any single frame
   * says which circuit it is even far from the one landmark: salt mounds on the flats, a sea wall
   * with whitecaps, a timber rail on the bridge, cut rock in the pass.
   */
  function drawSide(segment, x1, x2, road1, road2, y1, y2, palette) {
    if (y1 <= y2) return;
    const style = palette.side;
    const edge1 = road1 * 1.17;
    const edge2 = road2 * 1.17;
    const hash = ((segment.index * 1103515245 + 12345) % 1000) / 1000;

    if (style === 'salt') {
      // Low, pale crystal mounds, wider than they are tall, further out on some segments.
      const out = 1.6 + hash * 1.4;
      const h = road1 * (0.05 + hash * 0.07);
      ctx.fillStyle = 'rgba(238, 232, 214, 0.5)';
      ctx.beginPath();
      ctx.moveTo(x1 + edge1 * out, y1);
      ctx.lineTo(x1 + edge1 * (out + 0.16), y1 - h);
      ctx.lineTo(x1 + edge1 * (out + 0.34), y1);
      ctx.closePath();
      ctx.fill();
      if (segment.index % 3 === 0) {
        ctx.fillStyle = 'rgba(238, 232, 214, 0.28)';
        ctx.beginPath();
        ctx.moveTo(x2 - edge2 * out, y2);
        ctx.lineTo(x2 - edge2 * (out + 0.13), y2 - h * 0.8);
        ctx.lineTo(x2 - edge2 * (out + 0.3), y2);
        ctx.closePath();
        ctx.fill();
      }
    } else if (style === 'sea') {
      // Water beyond the wall, with a few whitecaps on the near edge.
      ctx.fillStyle = 'rgba(18, 44, 62, 0.85)';
      band(x1 - edge1 * 3.2, x2 - edge2 * 3.2, edge1 * 3.2 - edge1 * 1.25, edge2 * 3.2 - edge2 * 1.25, 'rgba(18, 44, 62, 0.85)', y1, y2);
      if (segment.index % 4 === 0) {
        ctx.fillStyle = 'rgba(200, 235, 245, 0.35)';
        ctx.fillRect(x1 + edge1 * 1.45, y1 - Math.max(1, road1 * 0.012), Math.max(2, road1 * 0.22), Math.max(1, road1 * 0.014));
      }
      // Wall cap: a pale line along both edges.
      ctx.fillStyle = 'rgba(226, 238, 244, 0.5)';
      ctx.fillRect(x1 - edge1 - Math.max(1, road1 * 0.02), y1 - Math.max(1, road1 * 0.02), Math.max(1, road1 * 0.04), Math.max(1, road1 * 0.02));
      ctx.fillRect(x1 + edge1 - Math.max(1, road1 * 0.02), y1 - Math.max(1, road1 * 0.02), Math.max(1, road1 * 0.04), Math.max(1, road1 * 0.02));
    } else if (style === 'kelp') {
      // Timber rail: a post every few segments and a rail between them.
      const postW = Math.max(1, road1 * 0.016);
      const postH = Math.max(2, road1 * 0.13);
      if (segment.index % 3 === 0) {
        for (const sign of [-1, 1]) {
          const px = x1 + sign * edge1 * 1.08;
          ctx.fillStyle = 'rgba(96, 74, 52, 0.9)';
          ctx.fillRect(px - postW / 2, y1 - postH, postW, postH);
        }
      }
      ctx.fillStyle = 'rgba(120, 96, 68, 0.55)';
      ctx.fillRect(x1 - edge1 * 1.12, y1 - postH * 0.72, postW * 1.2, Math.max(1, postH * 0.12));
      ctx.fillRect(x1 + edge1 * 1.08, y1 - postH * 0.72, postW * 1.2, Math.max(1, postH * 0.12));
    } else if (style === 'rock') {
      // A cut face: stepped rock rising away from the road, only on the outside of the turn.
      const h = road1 * (0.22 + hash * 0.3);
      const tone = hash > 0.55 ? 'rgba(74, 34, 38, 0.92)' : 'rgba(58, 26, 30, 0.92)';
      ctx.fillStyle = tone;
      ctx.beginPath();
      ctx.moveTo(x1 + edge1 * 1.12, y1);
      ctx.lineTo(x1 + edge1 * 1.2, y1 - h * 0.55);
      ctx.lineTo(x1 + edge1 * 1.42, y1 - h);
      ctx.lineTo(x1 + edge1 * 2.6, y1 - h);
      ctx.lineTo(x1 + edge1 * 2.6, y1);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawSegment(segment, p1, p2, palette) {
    const width = W;
    const road1 = p1.screenW;
    const road2 = p2.screenW;
    const y1 = p1.screenY;
    const y2 = p2.screenY;
    const x1 = p1.screenX;
    const x2 = p2.screenX;

    // Grass / flat either side.
    const grass = segment.dark ? shade(palette.ground[0], -0.06) : palette.ground[1];
    ctx.fillStyle = grass;
    ctx.fillRect(0, y2, width, Math.max(1, y1 - y2));

    // Tarmac: the band colour shifted a hair per segment, so the surface has grain instead of
    // reading as one flat rectangle all the way to the horizon.
    const grain = ((segment.index * 2654435761) % 1000) / 1000;
    const tarmac = shade(palette.road[segment.band], (grain - 0.5) * 0.035);

    // Rumble strips, then tarmac, widest first.
    band(x1 - road1 * 1.17, x2 - road2 * 1.17, road1 * 1.17, road2 * 1.17, palette.rumble[segment.band], y1, y2);
    band(x1 - road1, x2 - road2, road1, road2, tarmac, y1, y2);

    // Two tyre-wear strips where the racing line actually is: darker, slightly reflective.
    const wearIn = 0.16;
    const wearOut = 0.46;
    for (const sign of [-1, 1]) {
      band(
        x1 + sign * road1 * wearOut - road1 * 0.055,
        x2 + sign * road2 * wearOut - road2 * 0.055,
        road1 * 0.055,
        road2 * 0.055,
        shade(tarmac, -0.05),
        y1,
        y2,
      );
      band(
        x1 + sign * road1 * wearIn - road1 * 0.03,
        x2 + sign * road2 * wearIn - road2 * 0.03,
        road1 * 0.03,
        road2 * 0.03,
        shade(tarmac, -0.035),
        y1,
        y2,
      );
    }

    if (laneDash(segment.index)) {
      const lane = (road1 * 2) / ROAD.lanes;
      const lane2 = (road2 * 2) / ROAD.lanes;
      for (let line = 1; line < ROAD.lanes; line += 1) {
        const lx1 = x1 - road1 + lane * line;
        const lx2 = x2 - road2 + lane2 * line;
        const lw1 = Math.max(1, road1 * 0.012);
        const lw2 = Math.max(1, road2 * 0.012);
        band(lx1 - lw1, lx2 - lw2, lw1, lw2, palette.lane, y1, y2);
      }
    }

    // Roadside furniture: a striped marker and a lamp every few segments. This is what gives the
    // straight a sense of speed and depth; without it the road is an empty ribbon.
    if (segment.index % 7 === 0) {
      const postH = Math.max(1.5, road1 * 0.09);
      const postW = Math.max(1, road1 * 0.018);
      for (const sign of [-1, 1]) {
        const px = x1 + sign * road1 * (segment.index % 14 === 0 ? 1.32 : 1.22);
        ctx.fillStyle = segment.index % 14 === 0 ? palette.rumble[0] : 'rgba(232, 228, 214, 0.55)';
        ctx.fillRect(px - postW / 2, y1 - postH, postW, postH);
        if (segment.index % 14 === 0 && y1 - postH > y2) {
          ctx.fillStyle = 'rgba(242, 193, 78, 0.75)';
          ctx.fillRect(px - postW, y1 - postH - postW * 0.7, postW * 2, postW * 0.9);
        }
      }
    }

    drawSide(segment, x1, x2, road1, road2, y1, y2, palette);

    if (segment.finish) {
      // The chequered band: two rows of alternating squares across the full road width.
      const squares = 12;
      for (let row = 0; row < 2; row += 1) {
        for (let col = 0; col < squares; col += 1) {
          if ((row + col) % 2 !== 0) continue;
          const from = -road1 + (road1 * 2 * col) / squares;
          const to = -road1 + (road1 * 2 * (col + 1)) / squares;
          const rfrom = -road2 + (road2 * 2 * col) / squares;
          const rto = -road2 + (road2 * 2 * (col + 1)) / squares;
          const rowTop = y1 - ((y1 - y2) * row) / 2;
          const rowBottom = y1 - ((y1 - y2) * (row + 1)) / 2;
          ctx.fillStyle = '#f6f2e6';
          ctx.beginPath();
          ctx.moveTo(x1 + from, rowTop);
          ctx.lineTo(x1 + to, rowTop);
          ctx.lineTo(x2 + rto, rowBottom);
          ctx.lineTo(x2 + rfrom, rowBottom);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Haze over the distance.
    if (p1.fog < 0.92) {
      ctx.globalAlpha = 1 - p1.fog;
      ctx.fillStyle = palette.haze;
      ctx.fillRect(0, y2, width, Math.max(1, y1 - y2));
      ctx.globalAlpha = 1;
    }
  }

  /** One horizontal band of colour between two projected road edges. */
  function band(x1, x2, w1, w2, colour, y1, y2) {
    if (y1 <= y2) return;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + w1 * 2, y1);
    ctx.lineTo(x2 + w2 * 2, y2);
    ctx.lineTo(x2, y2);
    ctx.closePath();
    ctx.fill();
  }

  // ---- scenery sprites ---------------------------------------------------------------------

  function drawSprite(sprite, p1, palette, race) {
    const scale = (p1.scale ?? 0.001) * W;
    if (scale <= 0.02) return;
    const baseX = p1.screenX;
    const baseY = p1.screenY;
    ctx.save();
    ctx.globalAlpha = clamp(p1.fog * 1.4, 0, 1);
    if (sprite.kind === 'gantry') drawGantry(baseX, baseY, scale, palette, race);
    else if (sprite.kind === 'lighthouse') drawLighthouse(baseX, baseY, scale, palette);
    else if (sprite.kind === 'arches') drawArches(baseX, baseY, scale, palette);
    else if (sprite.kind === 'pylons') drawPylons(baseX, baseY, scale, palette);
    else if (sprite.kind === 'masts') drawMasts(baseX, baseY, scale, palette);
    ctx.restore();
  }

  function drawGantry(x, y, scale, palette, race) {
    const w = 760 * scale;
    const h = 250 * scale;
    const post = Math.max(2, 26 * scale);
    ctx.fillStyle = '#12161c';
    ctx.fillRect(x - w, y - h, post, h);
    ctx.fillRect(x + w - post, y - h, post, h);
    ctx.fillRect(x - w, y - h, w * 2, post * 1.3);

    // Banner with the lap the player is on, so the line means something even in a still frame.
    ctx.fillStyle = palette.rumble[1];
    const bannerH = Math.max(3, 46 * scale);
    ctx.fillRect(x - w * 0.78, y - h + post * 1.4, w * 1.56, bannerH);
    if (scale > 0.12) {
      ctx.fillStyle = '#f6f2e6';
      ctx.font = `700 ${Math.round(26 * scale)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`TIDELINE 88   ·   LAP ${Math.min(race.player.lap, 3)} / 3`, x, y - h + post * 1.4 + bannerH / 2);
    }
  }

  function drawLighthouse(x, y, scale) {
    const h = 620 * scale;
    const w = 60 * scale;
    ctx.fillStyle = '#080f16';
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.lineTo(x - w * 0.55, y - h);
    ctx.lineTo(x + w * 0.55, y - h);
    ctx.lineTo(x + w, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0d1a24';
    ctx.fillRect(x - w * 0.75, y - h - 34 * scale, w * 1.5, 34 * scale);
    const lamp = ctx.createRadialGradient(x, y - h - 20 * scale, 2, x, y - h - 20 * scale, 150 * scale);
    lamp.addColorStop(0, '#fff3c4');
    lamp.addColorStop(1, '#fff3c400');
    ctx.fillStyle = lamp;
    ctx.fillRect(x - 160 * scale, y - h - 180 * scale, 320 * scale, 320 * scale);
  }

  function drawArches(x, y, scale) {
    ctx.strokeStyle = '#0c1a16';
    for (let i = 0; i < 5; i += 1) {
      const offset = x + (i - 2) * 210 * scale;
      ctx.lineWidth = Math.max(1.5, 22 * scale);
      ctx.beginPath();
      ctx.moveTo(offset - 90 * scale, y);
      ctx.lineTo(offset - 90 * scale, y - 330 * scale);
      ctx.quadraticCurveTo(offset, y - 470 * scale, offset + 90 * scale, y - 330 * scale);
      ctx.lineTo(offset + 90 * scale, y);
      ctx.stroke();
    }
  }

  function drawPylons(x, y, scale) {
    ctx.fillStyle = '#150a11';
    for (let i = 0; i < 4; i += 1) {
      const offset = x + (i - 1.5) * 300 * scale;
      const h = (420 + i * 90) * scale;
      ctx.beginPath();
      ctx.moveTo(offset - 70 * scale, y);
      ctx.lineTo(offset - 16 * scale, y - h);
      ctx.lineTo(offset + 16 * scale, y - h);
      ctx.lineTo(offset + 70 * scale, y);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawMasts(x, y, scale) {
    ctx.strokeStyle = '#1b1226';
    ctx.lineWidth = Math.max(1, 6 * scale);
    for (let i = 0; i < 6; i += 1) {
      const offset = x + (i - 2.5) * 160 * scale;
      ctx.beginPath();
      ctx.moveTo(offset, y);
      ctx.lineTo(offset, y - (300 + (i % 3) * 80) * scale);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(offset - 40 * scale, y - 300 * scale);
      ctx.lineTo(offset + 40 * scale, y - 320 * scale);
      ctx.stroke();
    }
  }

  // ---- cars ---------------------------------------------------------------------------------

  function drawRivals(race, drawn) {
    if (!race.rivals.length) return;
    // Bucket each rival into the nearest drawn segment so it is occluded by hills correctly.
    const buckets = new Map();
    for (const rival of race.rivals) {
      const gap = rival.position - race.player.position;
      if (gap < PLAYER_Z * 0.4 || gap > ROAD.drawDistance * SEG) continue;
      const index = Math.floor((race.player.position + gap) / SEG) % race.track.segments.length;
      if (!buckets.has(index)) buckets.set(index, []);
      buckets.get(index).push(rival);
    }
    for (let i = drawn.length - 1; i >= 0; i -= 1) {
      const { segment, p1 } = drawn[i];
      const list = buckets.get(segment.index);
      if (!list) continue;
      for (const rival of list) drawCarSprite(rival.car, p1.screenX + rival.offset * p1.screenW, p1.screenY, p1.scale * W, rival.bump, 0);
    }
  }

  function drawPlayer(race, time) {
    const bounce = Math.sin(time * 0.011) * 1.2 + (race.player.bump > 0 ? Math.sin(time * 0.4) * 6 * race.player.bump : 0);
    const x = W / 2 + race.player.offset * 240;
    const y = H - 96 + bounce;
    const car = race.car;
    ctx.save();
    ctx.globalAlpha = 1;

    // Contact shadow: soft in the middle, gone at the edge, so the car sits on the tarmac.
    const shadow = ctx.createRadialGradient(x, y + 52, 8, x, y + 52, 150);
    shadow.addColorStop(0, 'rgba(0,0,0,0.55)');
    shadow.addColorStop(0.55, 'rgba(0,0,0,0.34)');
    shadow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.ellipse(x, y + 52, 152, 30, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rear body, drawn as a stack of tapering slabs so it reads as a car from behind.
    const lean = race.player.steer * 14;
    ctx.translate(x, y);
    ctx.rotate(lean * 0.0035);
    const body = ctx.createLinearGradient(0, -78, 0, 60);
    body.addColorStop(0, shade(car.body, 0.14));
    body.addColorStop(0.42, car.body);
    body.addColorStop(0.72, shade(car.body, -0.26));
    body.addColorStop(1, shade(car.body, -0.5));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-96, 48);
    ctx.lineTo(-110, 4);
    ctx.lineTo(-86, -44);
    ctx.lineTo(86, -44);
    ctx.lineTo(110, 4);
    ctx.lineTo(96, 48);
    ctx.closePath();
    ctx.fill();

    // Panel seams: two hairlines and a shoulder highlight along the top edge.
    ctx.strokeStyle = 'rgba(0,0,0,0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-86, -12);
    ctx.lineTo(86, -12);
    ctx.moveTo(-104, 30);
    ctx.lineTo(104, 30);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(-84, -41);
    ctx.lineTo(84, -41);
    ctx.stroke();

    // Cabin and rear glass, with one reflection streak.
    ctx.fillStyle = shade(car.body, 0.1);
    ctx.beginPath();
    ctx.moveTo(-62, -44);
    ctx.lineTo(-44, -78);
    ctx.lineTo(44, -78);
    ctx.lineTo(62, -44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(12,20,26,0.88)';
    ctx.beginPath();
    ctx.moveTo(-48, -48);
    ctx.lineTo(-36, -71);
    ctx.lineTo(36, -71);
    ctx.lineTo(48, -48);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(180, 220, 240, 0.16)';
    ctx.beginPath();
    ctx.moveTo(-30, -68);
    ctx.lineTo(-10, -68);
    ctx.lineTo(-26, -50);
    ctx.lineTo(-44, -50);
    ctx.closePath();
    ctx.fill();

    // Accent stripe and number plate.
    ctx.fillStyle = car.accent;
    ctx.fillRect(-96, 8, 192, 7);
    ctx.fillStyle = '#f4f1e8';
    ctx.fillRect(-22, 22, 44, 20);
    ctx.fillStyle = '#10151b';
    ctx.font = `700 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('88', 0, 33);

    // Tail lights, brighter under braking, with a bloom.
    const braking = race.player.braking ? 1 : 0.45;
    const tail = `rgba(224, 64, 44, ${0.5 + braking * 0.5})`;
    const bloom = ctx.createRadialGradient(0, 24, 6, 0, 24, 140);
    bloom.addColorStop(0, `rgba(224, 64, 44, ${0.22 + braking * 0.2})`);
    bloom.addColorStop(1, 'rgba(224, 64, 44, 0)');
    ctx.fillStyle = bloom;
    ctx.fillRect(-150, -60, 300, 180);
    ctx.fillStyle = tail;
    ctx.fillRect(-92, 16, 40, 13);
    ctx.fillRect(52, 16, 40, 13);
    ctx.fillStyle = 'rgba(255, 190, 170, 0.5)';
    ctx.fillRect(-88, 19, 30, 4);
    ctx.fillRect(56, 19, 30, 4);

    // Wheels: a dark arch with a lighter rim face, tucked under the body rather than pasted beside it.
    for (const side of [-1, 1]) {
      const wx = side * 104;
      ctx.fillStyle = '#0b0e12';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(wx - 15, 18, 30, 40, 7) : ctx.rect(wx - 15, 18, 30, 40);
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 130, 140, 0.5)';
      ctx.fillRect(wx - 9, 24, 18, 5);
    }

    // Exhaust flame while the nitro burns.
    if (race.player.boost) {
      const flame = 26 + Math.sin(time * 0.6) * 10;
      const glow = ctx.createLinearGradient(0, 50, 0, 50 + flame);
      glow.addColorStop(0, 'rgba(200, 245, 255, 0.95)');
      glow.addColorStop(1, 'rgba(80, 170, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.moveTo(-26, 50);
      ctx.lineTo(0, 50 + flame);
      ctx.lineTo(26, 50);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();

    // Motion lines, radiating from the vanishing point rather than falling like rain.
    const speedFraction = race.player.speed / 12000;
    if (speedFraction > 0.55) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.2, (speedFraction - 0.55) * 0.5);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      const cx = W / 2;
      const cy = H * 0.5;
      for (let i = 0; i < 26; i += 1) {
        const angle = (i / 26) * Math.PI * 2 + time * 0.0004;
        const near = 300 + ((i * 53 + time * 0.25) % 260);
        const far = near + 90;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * near * 1.7, cy + Math.sin(angle) * near);
        ctx.lineTo(cx + Math.cos(angle) * far * 1.7, cy + Math.sin(angle) * far);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawCarSprite(car, x, y, scale, bump, z) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const w = 210 * scale;
    if (w < 2) return;
    ctx.save();
    ctx.translate(x, y - 46 * scale);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 52 * scale, w * 0.56, 12 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = car.body;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, 52 * scale);
    ctx.lineTo(-w * 0.54, 6 * scale);
    ctx.lineTo(-w * 0.34, -30 * scale);
    ctx.lineTo(w * 0.34, -30 * scale);
    ctx.lineTo(w * 0.54, 6 * scale);
    ctx.lineTo(w * 0.5, 52 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(10,16,22,0.8)';
    ctx.fillRect(-w * 0.26, -26 * scale, w * 0.52, 20 * scale);
    ctx.fillStyle = car.accent;
    ctx.fillRect(-w * 0.5, 14 * scale, w, 4 * scale);
    ctx.fillStyle = 'rgba(220,60,42,0.9)';
    ctx.fillRect(-w * 0.44, 24 * scale, w * 0.16, 7 * scale);
    ctx.fillRect(w * 0.28, 24 * scale, w * 0.16, 7 * scale);
    ctx.restore();
  }

  resize();
  window.addEventListener('resize', resize);

  return { draw, resize, get scale() { return scale; } };
}

/**
 * A large, still rendering of a car for the garage, drawn into its own small canvas. It shares the
 * palette and the shape language of the car on the road, so the machine you pick is the machine you
 * see from behind a moment later.
 */
export function paintShowroom(canvas, car) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const scale = w / 420;
  ctx.save();
  ctx.translate(w / 2, h * 0.72);
  ctx.scale(scale, scale);

  const glow = ctx.createRadialGradient(0, -40, 10, 0, -20, 210);
  glow.addColorStop(0, `${car.accent}55`);
  glow.addColorStop(1, '#00000000');
  ctx.fillStyle = glow;
  ctx.fillRect(-210, -240, 420, 340);

  const shadow = ctx.createRadialGradient(0, 92, 6, 0, 92, 150);
  shadow.addColorStop(0, 'rgba(0,0,0,0.6)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(0, 92, 150, 24, 0, 0, Math.PI * 2);
  ctx.fill();

  const body = ctx.createLinearGradient(0, -120, 0, 90);
  body.addColorStop(0, shade(car.body, 0.16));
  body.addColorStop(0.45, car.body);
  body.addColorStop(0.75, shade(car.body, -0.28));
  body.addColorStop(1, shade(car.body, -0.52));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-150, 78);
  ctx.lineTo(-172, 10);
  ctx.lineTo(-134, -66);
  ctx.lineTo(134, -66);
  ctx.lineTo(172, 10);
  ctx.lineTo(150, 78);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = shade(car.body, 0.12);
  ctx.beginPath();
  ctx.moveTo(-96, -66);
  ctx.lineTo(-68, -122);
  ctx.lineTo(68, -122);
  ctx.lineTo(96, -66);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(10,16,22,0.9)';
  ctx.beginPath();
  ctx.moveTo(-74, -72);
  ctx.lineTo(-56, -112);
  ctx.lineTo(56, -112);
  ctx.lineTo(74, -72);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(190, 230, 250, 0.16)';
  ctx.beginPath();
  ctx.moveTo(-46, -106);
  ctx.lineTo(-16, -106);
  ctx.lineTo(-40, -78);
  ctx.lineTo(-70, -78);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = car.accent;
  ctx.fillRect(-150, 12, 300, 11);
  ctx.fillStyle = '#f4f1e8';
  ctx.fillRect(-34, 34, 68, 30);
  ctx.fillStyle = '#10151b';
  ctx.font = '700 22px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('88', 0, 50);

  const bloom = ctx.createRadialGradient(0, 30, 8, 0, 30, 190);
  bloom.addColorStop(0, 'rgba(224, 64, 44, 0.3)');
  bloom.addColorStop(1, 'rgba(224, 64, 44, 0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(-220, -80, 440, 240);
  ctx.fillStyle = 'rgba(228, 68, 46, 0.95)';
  ctx.fillRect(-142, 26, 62, 20);
  ctx.fillRect(80, 26, 62, 20);

  for (const side of [-1, 1]) {
    const wx = side * 162;
    ctx.fillStyle = '#0a0d11';
    ctx.beginPath();
    ctx.roundRect(wx - 24, 30, 48, 56, 10);
    ctx.fill();
    ctx.fillStyle = 'rgba(130, 140, 150, 0.45)';
    ctx.fillRect(wx - 14, 40, 28, 8);
  }
  ctx.restore();
}
