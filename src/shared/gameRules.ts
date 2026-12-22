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
export const RESPAWN_DURATION = 3.0;
export const CURSE_DURATION = 11.0;

// "Ghost pass-through": chefs never block each other. When two chefs' bodies overlap
// they smoothly fade translucent, so players and bots cross through one another freely.
export const GHOST_FADE_START = 1.15;
export const GHOST_FADE_FULL = 0.5;
export const GHOST_MIN_OPACITY = 0.3;

/**
 * Returns 0..1 ghost intensity for a given distance between two chefs.
 * 0 = fully solid, 1 = fully translucent (bodies overlapping).
 */
export function computeGhostFactor(distance: number): number {
  if (distance >= GHOST_FADE_START) return 0;
  if (distance <= GHOST_FADE_FULL) return 1;
  const t = (GHOST_FADE_START - distance) / (GHOST_FADE_START - GHOST_FADE_FULL);
  return t * t * (3 - 2 * t);
}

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
 * Checks if two players are currently bound by the No-Touch Conflict curse.
 */
export function arePlayersCursed(
  curse: ConflictCurseState,
  idA: string,
  idB: string
): boolean {
  if (!curse.active) return false;
  return (
    (curse.playerAId === idA && curse.playerBId === idB) ||
    (curse.playerAId === idB && curse.playerBId === idA)
  );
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
 * Picks a safe walkable spawn point on the closest side to where the player fell.
 */
export function pickSafeRespawn(
  fallX: number,
  fallZ: number,
  spawns: Array<{ gx: number; gz: number }>,
  cols: number,
  rows: number,
  slotIdx = 0
): { x: number; z: number } {
  const candidates = spawns.map((sp) => gridToWorld(sp.gx, sp.gz, cols, rows));
  if (candidates.length === 0) return { x: 0, z: 0 };
  const sameSide = candidates.filter((c) => (fallX <= 0 ? c.x <= 0.1 : c.x >= -0.1));
  const pool = sameSide.length > 0 ? sameSide : candidates;
  let best = pool[slotIdx % pool.length];
  let bestDist = Infinity;
  for (const c of pool) {
    const d = dist2D(fallX, fallZ, c.x, c.z);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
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
 * Touch-range sensor between two chefs (ghost pass-through: overlap NEVER blocks movement).
 * Returns the contact normal/overlap for visuals and whether the touch triggered the No-Touch curse stun.
 */
export function resolvePlayerPairCollision(
  a: Pick<PlayerState, 'id' | 'x' | 'z' | 'dashTimer' | 'stunTimer'>,
  b: Pick<PlayerState, 'id' | 'x' | 'z' | 'dashTimer' | 'stunTimer'>,
  curse: ConflictCurseState
): {
  collided: boolean;
  nx: number;
  nz: number;
  overlap: number;
  triggeredCurse: boolean;
  bumperId: string | null;
} {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  const minDist = PLAYER_RADIUS * 2.02;

  if (d >= minDist) {
    return { collided: false, nx: 0, nz: 0, overlap: 0, triggeredCurse: false, bumperId: null };
  }

  const nx = d > 0.0001 ? dx / d : 1;
  const nz = d > 0.0001 ? dz / d : 0;
  const overlap = minDist - d;

  const canStun = a.stunTimer <= 0.15 && b.stunTimer <= 0.15;
  const triggeredCurse = canStun && arePlayersCursed(curse, a.id, b.id);

  let bumperId: string | null = null;
  if (a.dashTimer > 0 && b.dashTimer <= 0) bumperId = a.id;
  else if (b.dashTimer > 0 && a.dashTimer <= 0) bumperId = b.id;

  return { collided: true, nx, nz, overlap, triggeredCurse, bumperId };
}

/**
 * Returns the nearest interactable solid station in front of a player.
 */
export function findNearestInteractStation(
  player: Pick<PlayerState, 'x' | 'z' | 'angle'>,
  stations: StationState[],
  cols: number,
  rows: number
): StationState | null {
  const lookX = player.x + Math.sin(player.angle) * 0.85;
  const lookZ = player.z + Math.cos(player.angle) * 0.85;

  let best: StationState | null = null;
  let bestScore = Infinity;

  for (const s of stations) {
    if (!isSolidStation(s.type)) continue;
    const sx = (s.gx - (cols - 1) / 2) * TILE_SIZE;
    const sz = (s.gz - (rows - 1) / 2) * TILE_SIZE;
    const dPlayer = dist2D(player.x, player.z, sx, sz);
    if (dPlayer > TILE_SIZE * 1.42) continue;
    const dLook = dist2D(lookX, lookZ, sx, sz);
    const score = dLook * 0.72 + dPlayer * 0.45;
    if (score < bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

/**
 * Maps raw ingredient to chopped result if applicable.
 */
export function chopIngredient(ing: IngredientId): IngredientId | null {
  switch (ing) {
    case 'tomato': return 'tomato_chopped';
    case 'lettuce': return 'lettuce_chopped';
    case 'meat': return 'meat_chopped';
    default: return null;
  }
}

/**
 * Maps ingredient to cooked result if applicable (when placed in a pot/pan on stove).
 */
export function cookIngredient(ing: IngredientId): IngredientId | null {
  switch (ing) {
    case 'tomato_chopped': return 'soup';
    case 'pasta': return 'pasta_cooked';
    case 'meat_chopped': return 'meat_cooked';
    case 'meat': return 'meat_cooked';
    default: return null;
  }
}

/**
 * Determines if a list of ingredients on a plate matches a complete recipe dish.
 */
export function matchDishFromContents(contents: IngredientId[]): DishId | null {
  if (!contents.length || contents.includes('burnt')) return null;

  const sorted = [...contents].sort().join('|');
  for (const recipe of Object.values(RECIPES)) {
    const req = [...recipe.ingredients].sort().join('|');
    if (sorted === req) return recipe.id;
  }

  // Soup special case: cooked soup pot poured onto plate
  if (contents.length === 1 && contents[0] === 'soup') {
    return 'soup';
  }
  return null;
}

/**
 * Checks whether an ingredient can be added to a plate's contents toward any recipe.
 */
export function canAddIngredientToPlate(
  existing: IngredientId[],
  incoming: IngredientId
): boolean {
  if (existing.includes('burnt') || incoming === 'burnt') return false;
  if (existing.includes(incoming)) return false;

  const candidate = [...existing, incoming];
  // Allow soup directly
  if (candidate.length === 1 && candidate[0] === 'soup') return true;

  for (const recipe of Object.values(RECIPES)) {
    if (candidate.every((c) => recipe.ingredients.includes(c))) {
      return true;
    }
  }
  return false;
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

/**
 * Computes objective behavioral telemetry scores (0..100) from gameplay counters.
 * These are purely advisory/comparative alongside the Admin's manual bars and Peer averages.
 */
export function computeTelemetryScores(c: BehavioralCounters): MetricScores {
  const leadershipRaw =
    50 +
    c.dishesServed * 9 +
    c.tasksCompleted * 3 +
    c.coopHandoffs * 7 +
    c.firesSaved * 10 +
    c.platesWashed * 5 +
    c.pingsSent * 2 -
    c.idleSeconds * 1.4 -
    c.burntCount * 5;

  const stressRaw =
    22 +
    c.burntCount * 12 +
    c.missedOrdersWitnessed * 8 +
    c.stunsReceived * 11 +
    c.hazardHits * 10 +
    c.dashCount * 0.65 +
    c.droppedCount * 4 -
    c.dishesServed * 2.5;

  const conflictRaw =
    15 +
    c.curseCollisions * 18 +
    c.bumpsGiven * 9 +
    c.burntCount * 7 +
    c.droppedCount * 5 +
    c.idleSeconds * 0.7 -
    c.coopHandoffs * 3 -
    c.firesSaved * 3;

  return {
    leadership: Math.round(clamp(leadershipRaw, 5, 100)),
    stress: Math.round(clamp(stressRaw, 5, 100)),
    conflict: Math.round(clamp(conflictRaw, 5, 100)),
  };
}

/**
 * Picks a distinct human-readable profile tag based on final composite metrics.
 */
export function classifyPlayerProfile(scores: MetricScores): string {
  if (scores.leadership >= 72 && scores.conflict <= 40) return 'Líder Sereno';
  if (scores.leadership >= 70 && scores.stress >= 65) return 'Capitán Intenso';
  if (scores.conflict >= 68) return 'Alta Fricción';
  if (scores.stress >= 68) return 'Bajo Presión';
  if (scores.leadership <= 38) return 'En Espera';
  return 'Equipo Equilibrado';
}

/**
 * Aggregates Admin manual bar, Peer average ratings, and Telemetry into final analytics rows.
 */
export function buildAnalyticsRows(
  players: PlayerState[],
  suggestionCountByPlayer: Record<string, number>
): PlayerAnalyticsRow[] {
  return players.map((p) => {
    const ratings = Object.values(p.peerRatings);
    let peerAverage: MetricScores = { leadership: 50, stress: 50, conflict: 50 };
    if (ratings.length > 0) {
      peerAverage = {
        leadership: Math.round(ratings.reduce((s, r) => s + r.leadership, 0) / ratings.length),
        stress: Math.round(ratings.reduce((s, r) => s + r.stress, 0) / ratings.length),
        conflict: Math.round(ratings.reduce((s, r) => s + r.conflict, 0) / ratings.length),
      };
    } else {
      // Fallback display when no peer ratings submitted yet mirrors telemetry gently
      peerAverage = { ...p.telemetryScores };
    }

    // Admin has primary weight (50%), Peers (25%), Game Telemetry (25%)
    const compositeScores: MetricScores = {
      leadership: Math.round(
        p.adminScores.leadership * 0.5 + peerAverage.leadership * 0.25 + p.telemetryScores.leadership * 0.25
      ),
      stress: Math.round(
        p.adminScores.stress * 0.5 + peerAverage.stress * 0.25 + p.telemetryScores.stress * 0.25
      ),
      conflict: Math.round(
        p.adminScores.conflict * 0.5 + peerAverage.conflict * 0.25 + p.telemetryScores.conflict * 0.25
      ),
    };

    return {
      playerId: p.id,
      name: p.name,
      color: p.color,
      isBot: p.isBot,
      adminScores: { ...p.adminScores },
      peerAverage,
      telemetryScores: { ...p.telemetryScores },
      compositeScores,
      counters: { ...p.counters },
      suggestionCount: suggestionCountByPlayer[p.id] || 0,
      profileTag: classifyPlayerProfile(compositeScores),
    };
  });
}
