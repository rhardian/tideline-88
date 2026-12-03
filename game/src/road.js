// The track: a recipe becomes a list of segments, each a short piece of road with a world position,
// a curvature and a colour band. The projection below is the whole trick — a point beside the road
// at distance z becomes a pixel by dividing through by z.
import { ROAD, TRACKS } from './config.js';

const SEG = ROAD.segmentLength;

/** How many segments one curve of a given length occupies, so curve radii feel consistent. */
function curveSegments(length, curve, track, index) {
  const segments = [];
  const total = Math.round(length * ROAD.trackScale);
  for (let n = 0; n < total; n += 1) {
    const eased = curve * Math.sin((Math.PI * n) / total) ** 1.2;
    segments.push({ curve: eased, hill: 0 });
  }
  return segments;
}

function straightSegments(length) {
  const segments = [];
  const total = Math.round(length * ROAD.trackScale);
  for (let n = 0; n < total; n += 1) segments.push({ curve: 0, hill: 0 });
  return segments;
}

function hillSegments(length, height) {
  const segments = [];
  const total = Math.round(length * ROAD.trackScale);
  for (let n = 0; n < total; n += 1) {
    const phase = (Math.PI * n) / total;
    segments.push({ curve: 0, hill: (height * Math.sin(phase)) / total });
  }
  return segments;
}

/**
 * Turn one track's `build` recipe into segments. `index` counts from zero across the whole track so
 * the rumble stripes stay in step from one straight into the next.
 */
export function buildSegments(track) {
  const out = [];
  for (const step of track.build) {
    const [kind, a, b] = step;
    if (kind === 'straight') out.push(...straightSegments(a));
    else if (kind === 'curve') out.push(...curveSegments(a, b, track, out.length));
    else if (kind === 'hill') out.push(...hillSegments(a, b));
  }
  // Close the loop with a short run-in so the start line never sits on a curve boundary.
  out.push(...straightSegments(24));
  return out;
}

/**
 * A whole track: segments, the finish line's index, and every fixed distance landmark. Each
 * segment is projected lazily while drawing, from its own world z, so nothing here is screen-space.
 */
export function createTrack(trackDef) {
  const recipe = buildSegments(trackDef);
  const segments = [];
  let z = 0;
  let y = 0;
  let colourIndex = 0;
  for (let index = 0; index < recipe.length; index += 1) {
    const step = recipe[index];
    const band = Math.floor(index / ROAD.rumbleLength) % 2;
    const dark = Math.floor(index / (ROAD.rumbleLength * 2)) % 2 === 1;
    y += step.hill;
    segments.push({
      index,
      z,
      y,
      curve: step.curve,
      dark,
      colourIndex,
      band,
      sprites: [],
    });
    z += SEG;
    colourIndex += 1;
  }
  const length = segments.length * SEG;
  const lapSegments = segments.length;

  // Landmarks: one silhouette per track, anchored at a fraction of the lap.
  const landmarkIndex = Math.floor(lapSegments * (trackDef.landmark?.at ?? 0.5));
  if (segments[landmarkIndex]) {
    segments[landmarkIndex].sprites.push({ kind: trackDef.landmark.kind, side: 0, scale: 1 });
  }

  // Grandstand and gantry right at the line, plus the chequered band that the finish check reads.
  // The line sits on segment 0 because the lap counter wraps exactly there: the chequer the eye
  // sees and the moment the lap turns over are the same piece of road.
  const lineIndex = 0;
  segments[lineIndex].finish = true;
  segments[lineIndex].sprites.push({ kind: 'gantry', side: 0, scale: 1 });

  return {
    def: trackDef,
    segments,
    length,
    lapSegments,
    finishIndex: lineIndex,
    /** World y at a fraction of the lap, used to place far scenery. */
    yAt(fraction) {
      const i = Math.floor(lapSegments * fraction) % lapSegments;
      return segments[i]?.y ?? 0;
    },
  };
}

/**
 * Project a world point to the screen. This is the only place the camera exists: scale falls off
 * with distance, and x/y are offset from the centre by that scale.
 */
export function project(point, cameraX, cameraY, cameraZ, cameraDepth, width, height, roadWidth) {
  point.cameraX = (point.worldX ?? 0) - cameraX;
  point.cameraY = (point.worldY ?? 0) - cameraY;
  point.cameraZ = (point.worldZ ?? 0) - cameraZ;
  point.scale = cameraDepth / Math.max(point.cameraZ, 1);
  point.screenX = Math.round(width / 2 + (point.scale * point.cameraX * width) / 2);
  point.screenY = Math.round(height / 2 - (point.scale * point.cameraY * height) / 2);
  point.screenW = Math.round((point.scale * roadWidth * width) / 2);
  return point;
}

/** Depth constant for a field of view in degrees. */
export function depthFor(fieldOfView) {
  return 1 / Math.tan(((fieldOfView / 2) * Math.PI) / 180);
}

/** The segment the player is on, given a distance travelled. */
export function segmentAt(track, position) {
  const index = Math.floor(position / SEG) % track.segments.length;
  return track.segments[(index + track.segments.length) % track.segments.length];
}

/** A short top-down polyline of the whole lap, for the minimap. */
export function trackOutline(trackDef) {
  const segments = buildSegments(trackDef);
  const points = [];
  let x = 0;
  let z = 0;
  let heading = 0;
  for (let i = 0; i < segments.length; i += 1) {
    heading += segments[i].curve * 0.02;
    x += Math.sin(heading) * 0.7;
    z += Math.cos(heading) * 0.7;
    if (i % 3 === 0) points.push([x, z, heading]);
  }
  const minX = Math.min(...points.map((p) => p[0]));
  const maxX = Math.max(...points.map((p) => p[0]));
  const minZ = Math.min(...points.map((p) => p[1]));
  const maxZ = Math.max(...points.map((p) => p[1]));
  const spanX = maxX - minX || 1;
  const spanZ = maxZ - minZ || 1;
  const span = Math.max(spanX, spanZ);
  return points.map(([px, pz, heading]) => ({
    x: 0.5 + (px - (minX + maxX) / 2) / span,
    z: 0.5 + (pz - (minZ + maxZ) / 2) / span,
    heading,
  }));
}

/** Every track, built once at boot: the menus need their names and the race needs their roads. */
export function createAllTracks() {
  return TRACKS.map((def) => ({ def, track: createTrack(def) }));
}