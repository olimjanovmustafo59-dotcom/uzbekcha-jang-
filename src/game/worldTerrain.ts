import { MarchWaypoint } from './types';

export const WORLD_HALF_SIZE = 120; // 240 x 240 strategic map

export interface BridgeSpec {
  x: number;
  z: number;
  rotation: number;
  length: number;
}

// Winding main river flowing roughly North-South with bends
export function riverCenterX(z: number): number {
  return Math.sin(z * 0.032) * 18 + Math.cos(z * 0.015) * 6 + 14;
}

// Secondary tributary flowing East-West on northern half
export function tributaryCenterZ(x: number): number {
  return Math.sin(x * 0.035) * 10 - 16;
}

export const WORLD_BRIDGES: BridgeSpec[] = [
  { x: riverCenterX(30), z: 30, rotation: 0.12, length: 10 },
  { x: riverCenterX(-12), z: -12, rotation: -0.25, length: 10 },
  { x: riverCenterX(-44), z: -44, rotation: 0.18, length: 10 },
  { x: -16, z: tributaryCenterZ(-16), rotation: Math.PI / 2 - 0.15, length: 9 },
];

// Trade roads connecting major kingdoms
export const ROAD_SEGMENTS: Array<[number, number, number, number]> = [
  [-48, 42, -4, 28],
  [-4, 28, riverCenterX(30), 30],
  [riverCenterX(30), 30, 44, 36],
  [-4, 28, -16, tributaryCenterZ(-16)],
  [-16, tributaryCenterZ(-16), -42, -38],
  [-4, 28, riverCenterX(-12), -12],
  [riverCenterX(-12), -12, 16, -26],
  [16, -26, 68, -58],
  [-42, -38, riverCenterX(-44), -44],
  [riverCenterX(-44), -44, 16, -26],
];

function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 0.0001) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}

export function isOnRoad(x: number, z: number): boolean {
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const [ax, az, bx, bz] = ROAD_SEGMENTS[i];
    if (distToSegment(x, z, ax, az, bx, bz) < 2.4) return true;
  }
  return false;
}

export function isOnBridge(x: number, z: number): boolean {
  for (let i = 0; i < WORLD_BRIDGES.length; i++) {
    const b = WORLD_BRIDGES[i];
    if (Math.hypot(x - b.x, z - b.z) < 4.8) return true;
  }
  return false;
}

// Settlement flatten anchors so castles sit cleanly on natural plateaus
const PLATEAUS: Array<[number, number, number]> = [
  [-48, 42, 11], // Samarkand
  [-4, 28, 10], // Khorasan
  [44, 36, 10], // Transoxiana
  [-42, -38, 10], // Kipchak
  [16, -26, 11], // Golden Horde
  [68, -58, 12], // Karakorum
];

export function worldTerrainHeight(x: number, z: number): number {
  // Base steppe undulation
  let h =
    Math.sin(x * 0.045) * Math.cos(z * 0.04) * 1.4 +
    Math.sin(x * 0.11 + z * 0.08) * 0.55;

  // Massive mountain ranges:
  // 1) Western Pamir Ridge
  const ridgeWest = Math.exp(-Math.pow((x + 86 + Math.sin(z * 0.05) * 12) / 17, 2));
  // 2) Northern Altai Peaks
  const ridgeNorth = Math.exp(-Math.pow((z + 88 + Math.cos(x * 0.04) * 10) / 16, 2));
  // 3) Central-North Spine (with a pass around x = -14)
  const passGap = 1 - 0.85 * Math.exp(-Math.pow((x + 14) / 11, 2));
  const spineCenter =
    Math.exp(-Math.pow((z + 2 - Math.sin(x * 0.05) * 8) / 10, 2)) *
    Math.exp(-Math.pow((x + 28) / 22, 2)) *
    passGap;
  // 4) Southeastern Tian Shan Crags
  const ridgeSE = Math.exp(-Math.pow((x - 86) / 18, 2) - Math.pow((z - 64) / 28, 2));
  // 5) Eastern mountain wall behind Karakorum
  const ridgeEast = Math.exp(-Math.pow((x - 102) / 15, 2));

  const cragDetail =
    0.7 +
    0.35 * Math.sin(x * 0.22) * Math.cos(z * 0.21) +
    0.2 * Math.sin(x * 0.45 - z * 0.37);

  h += (ridgeWest * 16 + ridgeNorth * 18 + spineCenter * 10 + ridgeSE * 17 + ridgeEast * 16) * cragDetail;

  // Carve main river valley
  const rx = riverCenterX(z);
  const distRiver = Math.abs(x - rx);
  if (distRiver < 7.5) {
    const t = 1 - distRiver / 7.5;
    h -= t * t * 3.2;
  }

  // Carve northern tributary (west of main river)
  if (x < rx + 2) {
    const tz = tributaryCenterZ(x);
    const distTrib = Math.abs(z - tz);
    if (distTrib < 6.0) {
      const t = 1 - distTrib / 6.0;
      h -= t * t * 2.5;
    }
  }

  // Flatten settlement plateaus gently
  for (let i = 0; i < PLATEAUS.length; i++) {
    const [px, pz, pr] = PLATEAUS[i];
    const d = Math.hypot(x - px, z - pz);
    if (d < pr) {
      const blend = Math.max(0, Math.min(1, (d - pr * 0.5) / (pr * 0.5)));
      const targetH = i === 5 ? 3.2 : 1.4;
      h = targetH * (1 - blend) + h * blend;
    }
  }

  return h;
}

export function isWaterAt(x: number, z: number): boolean {
  if (isOnBridge(x, z)) return false;
  const rx = riverCenterX(z);
  if (Math.abs(x - rx) < 3.4) return true;
  if (x < rx && Math.abs(z - tributaryCenterZ(x)) < 2.6) return true;
  return false;
}

export function forestDensityAt(x: number, z: number): number {
  // Deterministic forest clusters
  const groves: Array<[number, number, number]> = [
    [-26, 18, 13],
    [-64, 14, 15],
    [18, 48, 14],
    [32, 6, 13],
    [-18, -56, 15],
    [42, -38, 14],
    [58, 12, 13],
    [-58, -14, 12],
  ];
  let dMax = 0;
  for (let i = 0; i < groves.length; i++) {
    const [gx, gz, gr] = groves[i];
    const dist = Math.hypot(x - gx, z - gz);
    if (dist < gr) {
      dMax = Math.max(dMax, 1 - dist / gr);
    }
  }
  return dMax;
}

export function classifyWorldTerrain(x: number, z: number): {
  terrain: MarchWaypoint['terrain'];
  speedMultiplier: number;
  passable: boolean;
} {
  if (isOnBridge(x, z)) {
    return { terrain: 'bridge', speedMultiplier: 1.25, passable: true };
  }
  if (isOnRoad(x, z)) {
    return { terrain: 'road', speedMultiplier: 1.4, passable: true };
  }
  if (isWaterAt(x, z)) {
    return { terrain: 'river', speedMultiplier: 0.42, passable: true };
  }
  const h = worldTerrainHeight(x, z);
  if (h > 8.6) {
    return { terrain: 'hill', speedMultiplier: 0.0, passable: false }; // Mountain peak impassable
  }
  if (h > 3.6) {
    return { terrain: 'hill', speedMultiplier: 0.68, passable: true };
  }
  if (forestDensityAt(x, z) > 0.25) {
    return { terrain: 'forest', speedMultiplier: 0.65, passable: true };
  }
  return { terrain: 'plains', speedMultiplier: 1.0, passable: true };
}

// Terrain-aware A* pathfinder on a 48x48 grid covering [-115, 115]
export function computeWorldMarchRoute(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
): MarchWaypoint[] {
  const GRID = 48;
  const MIN = -112;
  const MAX = 112;
  const STEP = (MAX - MIN) / (GRID - 1);

  const toCell = (v: number) =>
    Math.max(0, Math.min(GRID - 1, Math.round((v - MIN) / STEP)));
  const toWorld = (idx: number) => MIN + idx * STEP;

  const sx = toCell(startX);
  const sz = toCell(startZ);
  const gx = toCell(goalX);
  const gz = toCell(goalZ);

  const key = (ix: number, iz: number) => iz * GRID + ix;
  const totalNodes = GRID * GRID;
  const gScore = new Float32Array(totalNodes).fill(Infinity);
  const fScore = new Float32Array(totalNodes).fill(Infinity);
  const cameFrom = new Int32Array(totalNodes).fill(-1);
  const closed = new Uint8Array(totalNodes);

  const startKey = key(sx, sz);
  const goalKey = key(gx, gz);
  gScore[startKey] = 0;
  fScore[startKey] = Math.hypot(gx - sx, gz - sz);

  const open: number[] = [startKey];
  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.414],
    [1, -1, 1.414],
    [-1, 1, 1.414],
    [-1, -1, 1.414],
  ];

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]] < fScore[open[bestIdx]]) bestIdx = i;
    }
    const current = open[bestIdx];
    open.splice(bestIdx, 1);

    if (current === goalKey) break;
    closed[current] = 1;

    const cx = current % GRID;
    const cz = Math.floor(current / GRID);

    for (let d = 0; d < dirs.length; d++) {
      const nx = cx + dirs[d][0];
      const nz = cz + dirs[d][1];
      if (nx < 0 || nx >= GRID || nz < 0 || nz >= GRID) continue;
      const nk = key(nx, nz);
      if (closed[nk]) continue;

      const wx = toWorld(nx);
      const wz = toWorld(nz);
      const info = classifyWorldTerrain(wx, wz);
      if (!info.passable && nk !== goalKey) continue;

      const terrainCost = 1 / Math.max(0.25, info.speedMultiplier);
      const tentativeG = gScore[current] + dirs[d][2] * terrainCost;

      if (tentativeG < gScore[nk]) {
        cameFrom[nk] = current;
        gScore[nk] = tentativeG;
        fScore[nk] = tentativeG + Math.hypot(gx - nx, gz - nz) * 0.85;
        if (!open.includes(nk)) open.push(nk);
      }
    }
  }

  const rawPoints: Array<{ x: number; z: number }> = [];
  let curr = goalKey;
  let guard = 0;
  while (curr !== -1 && curr !== startKey && guard < 400) {
    const ix = curr % GRID;
    const iz = Math.floor(curr / GRID);
    rawPoints.push({ x: toWorld(ix), z: toWorld(iz) });
    curr = cameFrom[curr];
    guard++;
  }
  rawPoints.reverse();

  // Replace exact endpoints
  const route: MarchWaypoint[] = [];
  const startInfo = classifyWorldTerrain(startX, startZ);
  route.push({
    x: startX,
    z: startZ,
    terrain: startInfo.terrain,
    speedMultiplier: startInfo.speedMultiplier,
  });

  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    if (i === rawPoints.length - 1) continue;
    const info = classifyWorldTerrain(pt.x, pt.z);
    route.push({
      x: pt.x,
      z: pt.z,
      terrain: info.terrain,
      speedMultiplier: info.speedMultiplier,
    });
  }

  const endInfo = classifyWorldTerrain(goalX, goalZ);
  route.push({
    x: goalX,
    z: goalZ,
    terrain: endInfo.terrain,
    speedMultiplier: endInfo.speedMultiplier,
  });

  return route;
}
