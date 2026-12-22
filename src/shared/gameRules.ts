import {
  BehavioralCounters,
  ConflictCurseState,
  DishId,
  IngredientId,
  ItemState,
  MetricScores,
  MovingPlatformState,
  PlayerAnalyticsRow,
  PlayerState,
  RECIPES,
  StationState,
} from './types';
import { gridToWorld, isSolidStation, TILE_SIZE, worldToGrid } from './levels';

export const PLAYER_RADIUS = 0.42;
export const MOVE_SPEED = 5.6;
export const DASH_SPEED = 12.6;
export const DASH_DURATION = 0.16;
export const DASH_COOLDOWN = 0.75;
export const STUN_DURATION = 2.1;
export function createEmptyCounters(): BehavioralCounters {
  return {
    tasksCompleted: 0,
    dishesServed: 0,
    itemsChopped: 0,
    platesWashed: 0,
    firesSaved: 0,
    pingsSent: 0,
    coopHandoffs: 0,
    idleSeconds: 0,
    dashCount: 0,
    burntCount: 0,
    droppedCount: 0,
    missedOrdersWitnessed: 0,
    curseCollisions: 0,
    stunsReceived: 0,
    bumpsGiven: 0,
    hazardHits: 0,
    timeActiveSeconds: 0,
  };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Checks if a world position is supported by a moving bridge platform.
 */
export function getPlatformAt(
  x: number,
  z: number,
  platforms: MovingPlatformState[],
  margin = 0.28
): MovingPlatformState | null {
  for (const p of platforms) {
    if (
      Math.abs(x - p.x) <= p.width / 2 + margin &&
      Math.abs(z - p.z) <= p.depth / 2 + margin
    ) {
      return p;
    }
  }
  return null;
}

/**
 * Returns true if the player's center is over an open lava gap and NOT supported by a bridge.
 * Uses a forgiving edge inset so merely brushing an island ledge doesn't unfairly drop you.
 */
export function isOverGap(
  x: number,
  z: number,
  stations: StationState[],
  platforms: MovingPlatformState[],
  cols: number,
  rows: number,
  platformMargin = 0.24
): boolean {
  if (getPlatformAt(x, z, platforms, platformMargin) !== null) {
    return false;
  }
  const { gx, gz } = worldToGrid(x, z, cols, rows);
  if (gx < 0 || gx >= cols || gz < 0 || gz >= rows) return false;
  const st = stations.find((s) => s.gx === gx && s.gz === gz);
  if (!st || st.type !== 'gap') return false;

  const center = gridToWorld(gx, gz, cols, rows);
  const innerHalf = TILE_SIZE / 2 - 0.16;
  // Fall if inside the core of the gap tile, OR deep into a multi-tile gap away from solid edges
  const inCore = Math.abs(x - center.x) <= innerHalf && Math.abs(z - center.z) <= innerHalf;
  if (inCore) return true;

  // Also check if adjacent tile along the overflow direction is also a gap (no solid ground edge)
  const dirX = x > center.x ? 1 : -1;
  const dirZ = z > center.z ? 1 : -1;
  if (Math.abs(x - center.x) > innerHalf) {
    const adj = stations.find((s) => s.gx === gx + dirX && s.gz === gz);
    if (adj && adj.type === 'gap') return true;
  }
  if (Math.abs(z - center.z) > innerHalf) {
    const adj = stations.find((s) => s.gx === gx && s.gz === gz + dirZ);
    if (adj && adj.type === 'gap') return true;
  }
  return false;
}

/**
 * Resolves a player's circle against solid kitchen counter tiles and (optionally) gap boundaries.
 * When allowGapFall is true, open gaps do NOT push the player back; hitGap reports whether they fell in.
 */
export function resolveStationCollisions(
  x: number,
  z: number,
  radius: number,
  stations: StationState[],
  platforms: MovingPlatformState[],
  cols: number,
  rows: number,
  allowGapFall = false
): { x: number; z: number; hitGap: boolean } {
  let rx = x;
  let rz = z;
  let hitGap = false;

  const halfW = (cols * TILE_SIZE) / 2 - radius;
  const halfH = (rows * TILE_SIZE) / 2 - radius;
  rx = clamp(rx, -halfW, halfW);
  rz = clamp(rz, -halfH, halfH);

  const halfTile = TILE_SIZE / 2;
  const onPlatform = getPlatformAt(rx, rz, platforms, 0.26) !== null;
  const solidSet = new Set<string>();
  for (const s of stations) {
    if (isSolidStation(s.type)) solidSet.add(`${s.gx},${s.gz}`);
  }

  for (let pass = 0; pass < 2; pass++) {
    for (const s of stations) {
      const sx = (s.gx - (cols - 1) / 2) * TILE_SIZE;
      const sz = (s.gz - (rows - 1) / 2) * TILE_SIZE;

      if (s.type === 'gap') {
        if (onPlatform || allowGapFall) continue;
        const dx = rx - sx;
        const dz = rz - sz;
        const overlapX = halfTile + radius * 0.45 - Math.abs(dx);
        const overlapZ = halfTile + radius * 0.45 - Math.abs(dz);
        if (overlapX > 0 && overlapZ > 0) {
          if (overlapX < overlapZ) {
            rx += dx >= 0 ? overlapX : -overlapX;
          } else {
            rz += dz >= 0 ? overlapZ : -overlapZ;
          }
          hitGap = true;
        }
        continue;
      }

      if (!isSolidStation(s.type)) continue;

      const closestX = clamp(rx, sx - halfTile, sx + halfTile);
      const closestZ = clamp(rz, sz - halfTile, sz + halfTile);
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const dSq = dx * dx + dz * dz;

      if (dSq < radius * radius) {
        if (dSq > 0.00001) {
          const d = Math.sqrt(dSq);
          const push = radius - d;
          rx += (dx / d) * push;
          rz += (dz / d) * push;
        } else {
          // Deep overlap fallback: prefer pushing toward an open neighbor face
          const candidates: Array<{ dist: number; nx: number; nz: number }> = [];
          if (!solidSet.has(`${s.gx + 1},${s.gz}`)) {
            candidates.push({ dist: halfTile + radius - (rx - sx), nx: 1, nz: 0 });
          }
          if (!solidSet.has(`${s.gx - 1},${s.gz}`)) {
            candidates.push({ dist: halfTile + radius - (sx - rx), nx: -1, nz: 0 });
          }
          if (!solidSet.has(`${s.gx},${s.gz + 1}`)) {
            candidates.push({ dist: halfTile + radius - (rz - sz), nx: 0, nz: 1 });
          }
          if (!solidSet.has(`${s.gx},${s.gz - 1}`)) {
            candidates.push({ dist: halfTile + radius - (sz - rz), nx: 0, nz: -1 });
          }
          if (candidates.length > 0) {
            candidates.sort((a, b) => a.dist - b.dist);
            rx += candidates[0].nx * candidates[0].dist;
            rz += candidates[0].nz * candidates[0].dist;
          } else {
            const penX = halfTile + radius - Math.abs(rx - sx);
            const penZ = halfTile + radius - Math.abs(rz - sz);
            if (penX < penZ) {
              rx += rx >= sx ? penX : -penX;
            } else {
              rz += rz >= sz ? penZ : -penZ;
            }
          }
        }
      }
    }
  }

  // Final bounds clamp
  rx = clamp(rx, -halfW, halfW);
  rz = clamp(rz, -halfH, halfH);

  if (allowGapFall) {
    hitGap = isOverGap(rx, rz, stations, platforms, cols, rows, 0.24);
  }

  return { x: rx, z: rz, hitGap };
}

/**
 * Checks if a player's current grid cell is directly on a valid walkable surface.
 */
export function isPositionWalkable(
  x: number,
  z: number,
  stations: StationState[],
  platforms: MovingPlatformState[],
  cols: number,
  rows: number
): boolean {
  if (getPlatformAt(x, z, platforms, 0.25)) return true;
  const { gx, gz } = worldToGrid(x, z, cols, rows);
  const st = stations.find((s) => s.gx === gx && s.gz === gz);
  return !!st && st.type === 'floor';
}
