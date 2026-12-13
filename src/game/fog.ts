import { MarchingArmy, MapVillage, Settlement } from './types';

export const FOW_GRID_SIZE = 48;
export const FOW_WORLD_HALF = 120;

export function worldToFogGrid(worldX: number, worldZ: number): { gx: number; gz: number } {
  const nx = (worldX + FOW_WORLD_HALF) / (FOW_WORLD_HALF * 2);
  const nz = (worldZ + FOW_WORLD_HALF) / (FOW_WORLD_HALF * 2);
  const gx = Math.max(0, Math.min(FOW_GRID_SIZE - 1, Math.floor(nx * FOW_GRID_SIZE)));
  const gz = Math.max(0, Math.min(FOW_GRID_SIZE - 1, Math.floor(nz * FOW_GRID_SIZE)));
  return { gx, gz };
}

export function fogIndex(gx: number, gz: number): number {
  return gz * FOW_GRID_SIZE + gx;
}

export function isWorldPointExplored(
  grid: Uint8Array,
  worldX: number,
  worldZ: number,
): boolean {
  const { gx, gz } = worldToFogGrid(worldX, worldZ);
  return grid[fogIndex(gx, gz)] === 1;
}

export function revealFogRadius(
  grid: Uint8Array,
  worldX: number,
  worldZ: number,
  radius: number,
): boolean {
  const cellSize = (FOW_WORLD_HALF * 2) / FOW_GRID_SIZE;
  const cellRadius = Math.ceil(radius / cellSize);
  const center = worldToFogGrid(worldX, worldZ);
  let changed = false;

  for (let dz = -cellRadius; dz <= cellRadius; dz++) {
    const gz = center.gz + dz;
    if (gz < 0 || gz >= FOW_GRID_SIZE) continue;
    for (let dx = -cellRadius; dx <= cellRadius; dx++) {
      const gx = center.gx + dx;
      if (gx < 0 || gx >= FOW_GRID_SIZE) continue;
      const wx = -FOW_WORLD_HALF + (gx + 0.5) * cellSize;
      const wz = -FOW_WORLD_HALF + (gz + 0.5) * cellSize;
      if ((wx - worldX) * (wx - worldX) + (wz - worldZ) * (wz - worldZ) <= radius * radius) {
        const idx = fogIndex(gx, gz);
        if (grid[idx] === 0) {
          grid[idx] = 1;
          changed = true;
        }
      }
    }
  }
  return changed;
}

export function computeFogGridFromEntities(
  settlements: Settlement[],
  villages: MapVillage[],
  armies: MarchingArmy[],
  persistedCells?: number[],
): Uint8Array {
  const grid = new Uint8Array(FOW_GRID_SIZE * FOW_GRID_SIZE);
  if (persistedCells) {
    for (let i = 0; i < persistedCells.length; i++) {
      const idx = persistedCells[i];
      if (idx >= 0 && idx < grid.length) grid[idx] = 1;
    }
  }
  for (const s of settlements) {
    if (s.owner === 'player') {
      revealFogRadius(grid, s.worldX, s.worldZ, s.territoryRadius + 24);
    }
  }
  for (const v of villages) {
    if (v.owner === 'player') {
      revealFogRadius(grid, v.worldX, v.worldZ, v.territoryRadius + 16);
    }
  }
  for (const a of armies) {
    revealFogRadius(grid, a.worldX, a.worldZ, a.isScout ? 24 : 18);
  }
  return grid;
}

export function serializeFogGrid(grid: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === 1) out.push(i);
  }
  return out;
}
