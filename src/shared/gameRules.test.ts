import test from 'node:test';
import assert from 'node:assert/strict';
import {
  arePlayersCursed,
  buildAnalyticsRows,
  canAddIngredientToPlate,
  chopIngredient,
  classifyPlayerProfile,
  computeGhostFactor,
  computeTelemetryScores,
  cookIngredient,
  createEmptyCounters,
  getPlatformAt,
  GHOST_MIN_OPACITY,
  isOverGap,
  matchDishFromContents,
  pickSafeRespawn,
  RESPAWN_DURATION,
  resolvePlayerPairCollision,
  resolveStationCollisions,
} from './gameRules';
import { LEVELS, TILE_SIZE, charToStationType, gridToWorld } from './levels';
import type { ConflictCurseState, PlayerState, StationState } from './types';

function makeStationsForLevel(levelIndex: number): StationState[] {
  const level = LEVELS[levelIndex];
  const stations: StationState[] = [];
  for (let gz = 0; gz < level.rows; gz++) {
    for (let gx = 0; gx < level.cols; gx++) {
      stations.push({
        id: `${gx}_${gz}`,
        gx,
        gz,
        type: charToStationType(level.grid[gz][gx]),
        item: null,
        chopProgress: 0,
        washProgress: 0,
        dirtyPlates: 0,
        cleanPlates: 0,
        fireActive: false,
        fireTimer: 0,
      });
    }
  }
  return stations;
}

test('all 3 levels have valid dimensions and walkable spawn positions', () => {
  assert.ok(LEVELS.length >= 3);
  for (let i = 0; i < LEVELS.length; i++) {
    const level = LEVELS[i];
    assert.equal(level.grid.length, level.rows);
    for (const row of level.grid) {
      assert.equal(row.length, level.cols);
    }
    assert.ok(level.spawns.length >= 4);
    for (const sp of level.spawns) {
      assert.equal(level.grid[sp.gz][sp.gx], '.', `Level ${level.id} spawn (${sp.gx},${sp.gz}) must be floor`);
    }
  }
});

test('chopping and cooking state transitions match recipes', () => {
  assert.equal(chopIngredient('tomato'), 'tomato_chopped');
  assert.equal(chopIngredient('lettuce'), 'lettuce_chopped');
  assert.equal(chopIngredient('meat'), 'meat_chopped');
  assert.equal(chopIngredient('bun'), null);

  assert.equal(cookIngredient('tomato_chopped'), 'soup');
  assert.equal(cookIngredient('pasta'), 'pasta_cooked');
  assert.equal(cookIngredient('meat_chopped'), 'meat_cooked');

  assert.equal(matchDishFromContents(['tomato_chopped']), 'soup');
  assert.equal(matchDishFromContents(['lettuce_chopped', 'tomato_chopped']), 'salad');
  assert.equal(matchDishFromContents(['pasta_cooked', 'tomato_chopped']), 'pasta_dish');
  assert.equal(matchDishFromContents(['bun', 'meat_cooked', 'lettuce_chopped']), 'burger');
  assert.equal(matchDishFromContents(['burnt']), null);

  assert.equal(canAddIngredientToPlate(['lettuce_chopped'], 'tomato_chopped'), true);
  assert.equal(canAddIngredientToPlate(['lettuce_chopped'], 'lettuce_chopped'), false);
  assert.equal(canAddIngredientToPlate(['bun'], 'pasta_cooked'), false);
});

test('No-Touch Conflict curse triggers stun only when cursed pair collides', () => {
  const curse: ConflictCurseState = {
    active: true,
    playerAId: 'p1',
    playerBId: 'p2',
    timeLeft: 8,
    totalDuration: 11,
    cooldown: 0,
    collisionsThisCurse: 0,
  };

  assert.equal(arePlayersCursed(curse, 'p1', 'p2'), true);
  assert.equal(arePlayersCursed(curse, 'p2', 'p1'), true);
  assert.equal(arePlayersCursed(curse, 'p1', 'p3'), false);

  const hitCursed = resolvePlayerPairCollision(
    { id: 'p1', x: 0, z: 0, dashTimer: 0, stunTimer: 0 },
    { id: 'p2', x: 0.4, z: 0, dashTimer: 0, stunTimer: 0 },
    curse
  );
  assert.equal(hitCursed.collided, true);
  assert.equal(hitCursed.triggeredCurse, true);

  const hitSafe = resolvePlayerPairCollision(
    { id: 'p1', x: 0, z: 0, dashTimer: 0, stunTimer: 0 },
    { id: 'p3', x: 0.4, z: 0, dashTimer: 0, stunTimer: 0 },
    curse
  );
  assert.equal(hitSafe.collided, true);
  assert.equal(hitSafe.triggeredCurse, false);
});

test('levels are 30s bursts and chefs fade ghostly when overlapping', () => {
  for (const level of LEVELS) {
    assert.equal(level.duration, 30, `Level ${level.id} must last 30 seconds`);
  }
  assert.equal(computeGhostFactor(2.5), 0);
  assert.ok(computeGhostFactor(0.8) > 0 && computeGhostFactor(0.8) < 1);
  assert.equal(computeGhostFactor(0.45), 1);
  assert.equal(computeGhostFactor(0), 1);
  assert.ok(GHOST_MIN_OPACITY > 0 && GHOST_MIN_OPACITY < 1);
});

test('station collision prevents walking through kitchen counters', () => {
  const stations = makeStationsForLevel(0);
  const level = LEVELS[0];
  // Center back counter row is at gz = 0
  const backZ = (0 - (level.rows - 1) / 2) * TILE_SIZE;
  const res = resolveStationCollisions(0, backZ + TILE_SIZE * 0.2, 0.42, stations, [], level.cols, level.rows);
  assert.ok(res.z > backZ + TILE_SIZE * 0.5, 'Player should be pushed out of the counter row');
});

test('telemetry scores reflect objective gameplay counters', () => {
  const activeLeader = createEmptyCounters();
  activeLeader.dishesServed = 4;
  activeLeader.coopHandoffs = 3;
  activeLeader.firesSaved = 1;
  activeLeader.tasksCompleted = 6;
  const leaderScores = computeTelemetryScores(activeLeader);
  assert.ok(leaderScores.leadership >= 80);
  assert.ok(leaderScores.conflict <= 20);

  const idleHighConflict = createEmptyCounters();
  idleHighConflict.idleSeconds = 22;
  idleHighConflict.curseCollisions = 3;
  idleHighConflict.burntCount = 2;
  idleHighConflict.stunsReceived = 3;
  const conflictScores = computeTelemetryScores(idleHighConflict);
  assert.ok(conflictScores.leadership < 30);
  assert.ok(conflictScores.conflict >= 80);
  assert.ok(conflictScores.stress >= 70);
});

test('analytics rows blend admin, peers and telemetry accurately', () => {
  const activeLeader = createEmptyCounters();
  activeLeader.dishesServed = 4;
  activeLeader.coopHandoffs = 3;
  activeLeader.firesSaved = 1;
  activeLeader.tasksCompleted = 6;
  const leaderScores = computeTelemetryScores(activeLeader);

  assert.equal(classifyPlayerProfile({ leadership: 85, stress: 30, conflict: 20 }), 'Líder Sereno');
  assert.equal(classifyPlayerProfile({ leadership: 50, stress: 55, conflict: 80 }), 'Alta Fricción');

  const p1: PlayerState = {
    id: 'p1',
    name: 'Lima',
    color: '#65c42e',
    hatColor: '#fff',
    isBot: false,
    connected: true,
    role: 'player',
    x: 0, z: 0, vx: 0, vz: 0, angle: 0,
    heldItem: null,
    dashTimer: 0, dashCooldown: 0, stunTimer: 0, respawnTimer: 0, lastInputSeq: 0, pingTimer: 0, pingLabel: '',
    choppingStationId: null, washingStationId: null,
    idleTimer: 0, lastActionAt: 0, speaking: false, micMuted: false, stepDist: 0, actionFlash: 0,
    counters: activeLeader,
    telemetryScores: leaderScores,
    adminScores: { leadership: 80, stress: 20, conflict: 10 },
    peerRatings: { p2: { leadership: 90, stress: 30, conflict: 20 } },
  };
  const rows = buildAnalyticsRows([p1], { p1: 3 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].peerAverage.leadership, 90);
  assert.equal(rows[0].suggestionCount, 3);
  assert.ok(rows[0].compositeScores.leadership >= 80);
});

test('Level 2 moving bridge docks cleanly with both islands and open gaps trigger fall/respawn', () => {
  const level = LEVELS[1];
  const stations = makeStationsForLevel(1);
  const bDef = level.platforms[0];
  const leftEdgeX = gridToWorld(4, 2, level.cols, level.rows).x + TILE_SIZE / 2;
  const rightEdgeX = gridToWorld(9, 2, level.cols, level.rows).x - TILE_SIZE / 2;
  const bridgeZ = bDef.baseZ;

  // Docked left: supports walking straight from left island onto bridge
  const leftPlat = [{ ...bDef, x: bDef.baseX - bDef.amplitude, z: bDef.baseZ, vx: 0, vz: 0 }];
  assert.ok(getPlatformAt(leftEdgeX, bridgeZ, leftPlat, 0.24) !== null, 'Bridge must dock with left island');
  assert.equal(isOverGap(leftEdgeX + 0.5, bridgeZ, stations, leftPlat, level.cols, level.rows), false);
  // Right half of chasm is open lava while bridge is docked left
  const openRight = resolveStationCollisions(rightEdgeX - 0.5, bridgeZ, 0.42, stations, leftPlat, level.cols, level.rows, true);
  assert.equal(openRight.hitGap, true, 'Walking into open lava gap must report hitGap=true');

  // Docked right: supports walking straight onto right island
  const rightPlat = [{ ...bDef, x: bDef.baseX + bDef.amplitude, z: bDef.baseZ, vx: 0, vz: 0 }];
  assert.ok(getPlatformAt(rightEdgeX, bridgeZ, rightPlat, 0.24) !== null, 'Bridge must dock with right island');
  assert.equal(isOverGap(rightEdgeX - 0.5, bridgeZ, stations, rightPlat, level.cols, level.rows), false);

  // Respawn timer is 3 seconds and keeps player on same island side
  assert.equal(RESPAWN_DURATION, 3.0);
  const respawnLeft = pickSafeRespawn(-1.5, bridgeZ, level.spawns, level.cols, level.rows, 0);
  const respawnRight = pickSafeRespawn(1.5, bridgeZ, level.spawns, level.cols, level.rows, 0);
  assert.ok(respawnLeft.x < 0, 'Falling on left side must respawn on left island');
  assert.ok(respawnRight.x > 0, 'Falling on right side must respawn on right island');
});
