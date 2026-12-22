import test from 'node:test';
import assert from 'node:assert/strict';
import {
  arePlayersCursed,
  buildAnalyticsRows,
  canAddIngredientToPlate,
  chopIngredient,
  classifyPlayerProfile,
  computeTelemetryScores,
  cookIngredient,
  createEmptyCounters,
  getPlatformAt,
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

test('station collision prevents walking through kitchen counters', () => {
  const stations = makeStationsForLevel(0);
  const level = LEVELS[0];
  // Center back counter row is at gz = 0
  const backZ = (0 - (level.rows - 1) / 2) * TILE_SIZE;
  const res = resolveStationCollisions(0, backZ + TILE_SIZE * 0.2, 0.42, stations, [], level.cols, level.rows);
  assert.ok(res.z > backZ + TILE_SIZE * 0.5, 'Player should be pushed out of the counter row');
});
