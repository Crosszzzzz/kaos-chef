import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  BehavioralSuggestion,
  BossHazardState,
  ClientMessage,
  ConflictCurseState,
  FloatingCallout,
  GamePhase,
  IngredientId,
  ItemState,
  MetricKey,
  MetricScores,
  MovingPlatformState,
  OrderState,
  PLAYER_PALETTE,
  PlayerState,
  RECIPES,
  Role,
  RoomSnapshot,
  ServerMessage,
  SoundEvent,
  StationState,
} from './src/shared/types';
import { charToStationType, gridToWorld, LEVELS, TILE_SIZE } from './src/shared/levels';
import {
  canAddIngredientToPlate,
  chopIngredient,
  clamp,
  computeTelemetryScores,
  cookIngredient,
  createEmptyCounters,
  CURSE_DURATION,
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_SPEED,
  dist2D,
  findNearestInteractStation,
  getPlatformAt,
  isOverGap,
  matchDishFromContents,
  MOVE_SPEED,
  pickSafeRespawn,
  RESPAWN_DURATION,
  resolvePlayerPairCollision,
  resolveStationCollisions,
  STUN_DURATION,
} from './src/shared/gameRules';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TICK_RATE = 30;
const TICK_DT = 1 / TICK_RATE;

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  roomCode: string;
  name: string;
  role: Role;
  playerId: string | null;
  input: {
    moveX: number;
    moveZ: number;
    lastSeq: number;
    interactQueued: boolean;
    dashQueued: boolean;
    pingQueued: string | null;
  };
}

interface RoomState {
  code: string;
  phase: GamePhase;
  levelIndex: number;
  timeLeft: number;
  duration: number;
  score: number;
  ordersCompleted: number;
  ordersFailed: number;
  combo: number;
  botCount: number;
  stations: StationState[];
  platforms: MovingPlatformState[];
  players: PlayerState[];
  orders: OrderState[];
  curse: ConflictCurseState;
  bossHazards: BossHazardState[];
  suggestions: BehavioralSuggestion[];
  suggestionCountByPlayer: Record<string, number>;
  callouts: FloatingCallout[];
  events: SoundEvent[];
  orderSpawnTimer: number;
  bossTimer: number;
  elapsedTime: number;
  peerEvalSubmitted: Set<string>;
  levelScores: Array<{ level: number; score: number; completed: number; failed: number }>;
  clients: Map<string, ConnectedClient>;
  lastActiveAt: number;
  botMemory: Map<string, { targetId: string | null; cooldown: number; wanderAngle: number }>;
}

const rooms = new Map<string, RoomState>();

function shortId(): string {
  return crypto.randomBytes(4).toString('hex');
}

function sanitizeRoomCode(raw: unknown): string {
  const s = String(raw || 'KAOS1')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return s || 'KAOS1';
}

function sanitizeName(raw: unknown): string {
  const s = String(raw || 'Chef').replace(/[<>]/g, '').trim().slice(0, 14);
  return s || 'Chef';
}

function createStations(levelIndex: number): StationState[] {
  const level = LEVELS[levelIndex];
  const stations: StationState[] = [];
  for (let gz = 0; gz < level.rows; gz++) {
    for (let gx = 0; gx < level.cols; gx++) {
      const ch = level.grid[gz][gx];
      const type = charToStationType(ch);
      const st: StationState = {
        id: `${gx}_${gz}`,
        gx,
        gz,
        type,
        item: null,
        chopProgress: 0,
        washProgress: 0,
        dirtyPlates: 0,
        cleanPlates: 0,
        fireActive: false,
        fireTimer: 0,
      };
      if (type === 'stove') {
        st.item = { kind: 'pot', contents: [], cookProgress: 0, burnt: false };
      } else if (type === 'plate_rack') {
        st.cleanPlates = 3;
      }
      stations.push(st);
    }
  }
  return stations;
}

function createPlayer(id: string, name: string, slotIdx: number, isBot: boolean, levelIndex: number): PlayerState {
  const level = LEVELS[levelIndex];
  const palette = PLAYER_PALETTE[slotIdx % PLAYER_PALETTE.length];
  const spawn = level.spawns[slotIdx % level.spawns.length];
  const pos = gridToWorld(spawn.gx, spawn.gz, level.cols, level.rows);
  return {
    id,
    name: name || palette.name,
    color: palette.color,
    hatColor: palette.hatColor,
    isBot,
    connected: true,
    role: 'player',
    x: pos.x,
    z: pos.z,
    vx: 0,
    vz: 0,
    angle: 0,
    heldItem: null,
    dashTimer: 0,
    dashCooldown: 0,
    stunTimer: 0,
    respawnTimer: 0,
    lastInputSeq: 0,
    pingTimer: 0,
    pingLabel: '',
    choppingStationId: null,
    washingStationId: null,
    idleTimer: 0,
    lastActionAt: Date.now(),
    speaking: false,
    micMuted: true,
    stepDist: 0,
    actionFlash: 0,
    counters: createEmptyCounters(),
    telemetryScores: { leadership: 50, stress: 25, conflict: 18 },
    adminScores: { leadership: 50, stress: 30, conflict: 20 },
    peerRatings: {},
  };
}

function getOrCreateRoom(code: string): RoomState {
  const clean = sanitizeRoomCode(code);
  let room = rooms.get(clean);
  if (room) return room;

  const level = LEVELS[0];
  room = {
    code: clean,
    phase: 'title',
    levelIndex: 0,
    timeLeft: level.duration,
    duration: level.duration,
    score: 0,
    ordersCompleted: 0,
    ordersFailed: 0,
    combo: 0,
    botCount: 3,
    stations: createStations(0),
    platforms: level.platforms.map((p) => ({ ...p, x: p.baseX, z: p.baseZ, vx: 0, vz: 0 })),
    players: [],
    orders: [],
    curse: {
      active: false,
      playerAId: '',
      playerBId: '',
      timeLeft: 0,
      totalDuration: CURSE_DURATION,
      cooldown: 10,
      collisionsThisCurse: 0,
    },
    bossHazards: [],
    suggestions: [],
    suggestionCountByPlayer: {},
    callouts: [],
    events: [],
    orderSpawnTimer: 1.0,
    bossTimer: 9.0,
    elapsedTime: 0,
    peerEvalSubmitted: new Set(),
    levelScores: [],
    clients: new Map(),
    lastActiveAt: Date.now(),
    botMemory: new Map(),
  };
  syncBotFill(room);
  rooms.set(clean, room);
  return room;
}

function syncBotFill(room: RoomState) {
  const humans = room.players.filter((p) => !p.isBot);
  const desiredBots = clamp(room.botCount, 0, Math.max(0, 4 - humans.length));
  const currentBots = room.players.filter((p) => p.isBot);

  // Add bots if needed
  while (currentBots.length < desiredBots) {
    const usedNames = new Set(room.players.map((p) => p.name));
    const slot = room.players.length;
    const baseName = PLAYER_PALETTE[slot % PLAYER_PALETTE.length].name;
    const botName = usedNames.has(baseName) ? `Chef ${slot + 1}` : baseName;
    const bot = createPlayer(`bot_${shortId()}`, botName, slot, true, room.levelIndex);
    room.players.push(bot);
    currentBots.push(bot);
  }
  // Remove excess bots if needed
  while (currentBots.length > desiredBots) {
    const dropped = currentBots.pop()!;
    room.players = room.players.filter((p) => p.id !== dropped.id);
    room.botMemory.delete(dropped.id);
  }
  // Re-color cleanly by slot if needed
  room.players.forEach((p, idx) => {
    p.color = PLAYER_PALETTE[idx % PLAYER_PALETTE.length].color;
    p.hatColor = PLAYER_PALETTE[idx % PLAYER_PALETTE.length].hatColor;
  });
}

function loadLevel(room: RoomState, levelIndex: number, keepScores = true) {
  const idx = clamp(levelIndex, 0, LEVELS.length - 1);
  const level = LEVELS[idx];
  room.levelIndex = idx;
  room.timeLeft = level.duration;
  room.duration = level.duration;
  room.stations = createStations(idx);
  room.platforms = level.platforms.map((p) => ({ ...p, x: p.baseX, z: p.baseZ, vx: 0, vz: 0 }));
  room.orders = [];
  room.bossHazards = [];
  room.orderSpawnTimer = 0.8;
  room.bossTimer = level.bossAttackInterval * 0.65;
  room.curse.active = false;
  room.curse.timeLeft = 0;
  room.curse.cooldown = 8;
  room.callouts = [];

  if (!keepScores) {
    room.score = 0;
    room.ordersCompleted = 0;
    room.ordersFailed = 0;
    room.combo = 0;
    room.suggestions = [];
    room.suggestionCountByPlayer = {};
    room.levelScores = [];
    room.peerEvalSubmitted.clear();
  }

  room.players.forEach((p, i) => {
    const sp = level.spawns[i % level.spawns.length];
    const pos = gridToWorld(sp.gx, sp.gz, level.cols, level.rows);
    p.x = pos.x;
    p.z = pos.z;
    p.vx = 0;
    p.vz = 0;
    p.heldItem = null;
    p.stunTimer = 0;
    p.respawnTimer = 0;
    p.dashTimer = 0;
    p.choppingStationId = null;
    p.washingStationId = null;
    p.idleTimer = 0;
    if (!keepScores) {
      p.counters = createEmptyCounters();
      p.telemetryScores = { leadership: 50, stress: 25, conflict: 18 };
      p.adminScores = { leadership: 50, stress: 30, conflict: 20 };
      p.peerRatings = {};
    }
  });

  // Seed initial order immediately so kitchen is lively from frame 1
  spawnOrder(room);
  spawnOrder(room);
}

function pushEvent(room: RoomState, kind: SoundEvent['kind'], x?: number, z?: number) {
  room.events.push({ id: shortId(), kind, x, z });
  if (room.events.length > 24) room.events.shift();
}

function pushCallout(room: RoomState, x: number, z: number, text: string, color: string) {
  room.callouts.push({ id: shortId(), x, z, text, color, createdAt: Date.now() });
  if (room.callouts.length > 16) room.callouts.shift();
}

function pushSuggestion(
  room: RoomState,
  player: PlayerState,
  metric: MetricKey,
  delta: number,
  reason: string
) {
  // Throttle duplicate suggestions of same player + metric
  const now = Date.now();
  const recent = room.suggestions.find(
    (s) => !s.resolved && s.playerId === player.id && s.metric === metric && now - s.createdAt < 6500
  );
  if (recent) return;

  const metricName = metric === 'leadership' ? 'Liderazgo' : metric === 'stress' ? 'Estrés' : 'Conflicto';
  const sign = delta >= 0 ? '+' : '';
  const sg: BehavioralSuggestion = {
    id: shortId(),
    playerId: player.id,
    playerName: player.name,
    metric,
    delta,
    label: `${sign}${delta} ${metricName} · ${reason}`,
    createdAt: now,
    expiresAt: now + 15000,
  };
  room.suggestions.push(sg);
  room.suggestionCountByPlayer[player.id] = (room.suggestionCountByPlayer[player.id] || 0) + 1;
  if (room.suggestions.length > 20) room.suggestions.shift();
}

function spawnOrder(room: RoomState) {
  const level = LEVELS[room.levelIndex];
  const dishId = level.allowedDishes[Math.floor(Math.random() * level.allowedDishes.length)];
  const recipe = RECIPES[dishId];
  room.orders.push({
    id: shortId(),
    dishId,
    timeLeft: recipe.timeLimit,
    timeTotal: recipe.timeLimit,
    spawnedAt: Date.now(),
  });
}

function activateRandomCurse(room: RoomState) {
  if (room.players.length < 2) return;
  const idxA = Math.floor(Math.random() * room.players.length);
  let idxB = Math.floor(Math.random() * (room.players.length - 1));
  if (idxB >= idxA) idxB += 1;
  const pA = room.players[idxA];
  const pB = room.players[idxB];
  room.curse = {
    active: true,
    playerAId: pA.id,
    playerBId: pB.id,
    timeLeft: CURSE_DURATION,
    totalDuration: CURSE_DURATION,
    cooldown: LEVELS[room.levelIndex].curseInterval,
    collisionsThisCurse: 0,
  };
  pushEvent(room, 'curse', (pA.x + pB.x) / 2, (pA.z + pB.z) / 2);
  pushCallout(room, pA.x, pA.z, '¡Sin tocar!', '#ff2e63');
  pushCallout(room, pB.x, pB.z, '¡Sin tocar!', '#ff2e63');
}

function handleInteract(room: RoomState, p: PlayerState) {
  const level = LEVELS[room.levelIndex];
  if (p.stunTimer > 0 || p.respawnTimer > 0) return;

  // Check cooperative handoff if standing close to another empty-handed chef
  if (p.heldItem && !p.isBot) {
    for (const other of room.players) {
      if (other.id === p.id || other.heldItem || other.stunTimer > 0) continue;
      if (dist2D(p.x, p.z, other.x, other.z) < 1.25) {
        other.heldItem = p.heldItem;
        p.heldItem = null;
        p.counters.coopHandoffs += 1;
        p.counters.tasksCompleted += 1;
        p.lastActionAt = Date.now();
        p.idleTimer = 0;
        pushEvent(room, 'pickup', other.x, other.z);
        pushCallout(room, p.x, p.z, '+Pase', '#4ade80');
        pushSuggestion(room, p, 'leadership', 8, 'Pase al equipo');
        return;
      }
    }
  }

  const st = findNearestInteractStation(p, room.stations, level.cols, level.rows);
  if (!st) return;

  const stWorld = gridToWorld(st.gx, st.gz, level.cols, level.rows);
  p.lastActionAt = Date.now();
  p.idleTimer = 0;

  // Extinguish active fire quickly!
  if (st.fireActive) {
    st.fireActive = false;
    st.fireTimer = 0;
    p.counters.firesSaved += 1;
    p.counters.tasksCompleted += 1;
    pushEvent(room, 'wash', stWorld.x, stWorld.z);
    pushCallout(room, stWorld.x, stWorld.z, '¡Salvado!', '#38bdf8');
    pushSuggestion(room, p, 'leadership', 12, 'Apagó incendio');
    return;
  }

  // Ingredient crates
  if (st.type.startsWith('crate_') && !p.heldItem) {
    const ingMap: Record<string, IngredientId> = {
      crate_tomato: 'tomato',
      crate_lettuce: 'lettuce',
      crate_pasta: 'pasta',
      crate_meat: 'meat',
      crate_bun: 'bun',
    };
    p.heldItem = { kind: 'ingredient', ingredient: ingMap[st.type] };
    pushEvent(room, 'pickup', stWorld.x, stWorld.z);
    return;
  }

  // Plate rack
  if (st.type === 'plate_rack') {
    if (!p.heldItem && st.cleanPlates > 0) {
      st.cleanPlates -= 1;
      p.heldItem = { kind: 'plate', contents: [] };
      pushEvent(room, 'pickup', stWorld.x, stWorld.z);
    } else if (p.heldItem?.kind === 'plate' && (!p.heldItem.contents || p.heldItem.contents.length === 0)) {
      st.cleanPlates += 1;
      p.heldItem = null;
      pushEvent(room, 'drop', stWorld.x, stWorld.z);
    }
    return;
  }

  // Trash chute
  if (st.type === 'trash') {
    if (p.heldItem) {
      if (p.heldItem.kind === 'pot') {
        p.heldItem.contents = [];
        p.heldItem.cookProgress = 0;
        p.heldItem.burnt = false;
      } else if (p.heldItem.kind === 'plate') {
        p.heldItem.contents = [];
        p.heldItem.burnt = false;
      } else {
        p.heldItem = null;
      }
      p.counters.droppedCount += 1;
      pushEvent(room, 'trash', stWorld.x, stWorld.z);
      pushSuggestion(room, p, 'stress', 6, 'Descartó ítem');
    }
    return;
  }

  // Serving hatch
  if (st.type === 'serve') {
    if (p.heldItem?.kind === 'plate' && p.heldItem.contents && p.heldItem.contents.length > 0) {
      const dish = matchDishFromContents(p.heldItem.contents);
      if (dish) {
        const orderIdx = room.orders.findIndex((o) => o.dishId === dish);
        if (orderIdx !== -1) {
          room.orders.splice(orderIdx, 1);
          room.combo += 1;
          const pts = RECIPES[dish].points + room.combo * 15;
          room.score += pts;
          room.ordersCompleted += 1;
          p.counters.dishesServed += 1;
          p.counters.tasksCompleted += 1;
          p.heldItem = null;
          // Drop dirty plate into sink after delay (instant queue)
          const sink = room.stations.find((s) => s.type === 'sink');
          if (sink) sink.dirtyPlates += 1;
          pushEvent(room, 'serve', stWorld.x, stWorld.z);
          pushCallout(room, stWorld.x, stWorld.z, `+${pts}`, '#fde047');
          pushSuggestion(room, p, 'leadership', 10, 'Entregó pedido');
          return;
        }
      }
      // Wrong dish delivered
      p.counters.droppedCount += 1;
      pushEvent(room, 'order_fail', stWorld.x, stWorld.z);
      pushCallout(room, stWorld.x, stWorld.z, '¡Error!', '#ef4444');
      pushSuggestion(room, p, 'conflict', 6, 'Plato erróneo');
    }
    return;
  }

  // Sink: drop dirty plate or wash
  if (st.type === 'sink') {
    if (p.heldItem?.kind === 'dirty_plate') {
      st.dirtyPlates += 1;
      p.heldItem = null;
      pushEvent(room, 'drop', stWorld.x, stWorld.z);
      return;
    }
    if (!p.heldItem && st.dirtyPlates > 0) {
      p.washingStationId = st.id;
      return;
    }
    return;
  }

  // Cutting board: place raw ingredient or start chopping
  if (st.type === 'cutting_board') {
    if (!st.item && p.heldItem?.kind === 'ingredient' && p.heldItem.ingredient && chopIngredient(p.heldItem.ingredient)) {
      st.item = p.heldItem;
      p.heldItem = null;
      st.chopProgress = 0;
      p.choppingStationId = st.id;
      pushEvent(room, 'drop', stWorld.x, stWorld.z);
      return;
    }
    if (st.item?.kind === 'ingredient' && st.item.ingredient && chopIngredient(st.item.ingredient)) {
      p.choppingStationId = st.id;
      return;
    }
    // Pickup chopped item or combine onto plate
    if (st.item && !p.heldItem) {
      p.heldItem = st.item;
      st.item = null;
      st.chopProgress = 0;
      pushEvent(room, 'pickup', stWorld.x, stWorld.z);
      return;
    }
    if (
      st.item?.kind === 'ingredient' &&
      st.item.ingredient &&
      p.heldItem?.kind === 'plate' &&
      p.heldItem.contents &&
      canAddIngredientToPlate(p.heldItem.contents, st.item.ingredient)
    ) {
      p.heldItem.contents.push(st.item.ingredient);
      st.item = null;
      st.chopProgress = 0;
      pushEvent(room, 'pickup', stWorld.x, stWorld.z);
      return;
    }
    return;
  }

  // Stove: place ingredient into pot or pour cooked pot onto plate
  if (st.type === 'stove') {
    if (st.item?.kind === 'pot' && p.heldItem?.kind === 'ingredient' && p.heldItem.ingredient) {
      const ing = p.heldItem.ingredient;
      if (cookIngredient(ing) && (!st.item.contents || st.item.contents.length === 0) && !st.item.burnt) {
        st.item.contents = [ing];
        st.item.cookProgress = 0;
        p.heldItem = null;
        pushEvent(room, 'sizzle', stWorld.x, stWorld.z);
        return;
      }
    }
    if (
      st.item?.kind === 'pot' &&
      (st.item.cookProgress || 0) >= 0.98 &&
      !st.item.burnt &&
      p.heldItem?.kind === 'plate' &&
      p.heldItem.contents &&
      st.item.contents &&
      st.item.contents.length > 0
    ) {
      const cooked = cookIngredient(st.item.contents[0]) || st.item.contents[0];
      if (canAddIngredientToPlate(p.heldItem.contents, cooked)) {
        p.heldItem.contents.push(cooked);
        st.item.contents = [];
        st.item.cookProgress = 0;
        p.counters.tasksCompleted += 1;
        pushEvent(room, 'pickup', stWorld.x, stWorld.z);
        return;
      }
    }
    // Clear burnt pot manually
    if (st.item?.kind === 'pot' && st.item.burnt && !p.heldItem) {
      st.item.contents = [];
      st.item.cookProgress = 0;
      st.item.burnt = false;
      p.counters.firesSaved += 1;
      pushEvent(room, 'trash', stWorld.x, stWorld.z);
      pushCallout(room, stWorld.x, stWorld.z, 'Limpio', '#38bdf8');
      return;
    }
    return;
  }

  // Generic Counter: place, pick up, or combine ingredients on plates!
  if (st.type === 'counter') {
    if (!st.item && p.heldItem) {
      st.item = p.heldItem;
      p.heldItem = null;
      pushEvent(room, 'drop', stWorld.x, stWorld.z);
      return;
    }
    if (st.item && !p.heldItem) {
      p.heldItem = st.item;
      st.item = null;
      pushEvent(room, 'pickup', stWorld.x, stWorld.z);
      return;
    }
    // Combine ingredient onto plate on counter OR player's held plate
    if (
      st.item?.kind === 'plate' &&
      st.item.contents &&
      p.heldItem?.kind === 'ingredient' &&
      p.heldItem.ingredient &&
      canAddIngredientToPlate(st.item.contents, p.heldItem.ingredient)
    ) {
      st.item.contents.push(p.heldItem.ingredient);
      p.heldItem = null;
      pushEvent(room, 'pickup', stWorld.x, stWorld.z);
      return;
    }
    if (
      p.heldItem?.kind === 'plate' &&
      p.heldItem.contents &&
      st.item?.kind === 'ingredient' &&
      st.item.ingredient &&
      canAddIngredientToPlate(p.heldItem.contents, st.item.ingredient)
    ) {
      p.heldItem.contents.push(st.item.ingredient);
      st.item = null;
      pushEvent(room, 'pickup', stWorld.x, stWorld.z);
      return;
    }
  }
}

/**
 * Simple cooperative AI chef behavior so solo play and admin spectator mode
 * showcase bustling Overcooked teamwork, cooking, fires, and occasional conflict curses!
 */
function driveBot(room: RoomState, p: PlayerState, dt: number): { mx: number; mz: number; interact: boolean; dash: boolean } {
  const level = LEVELS[room.levelIndex];
  let mem = room.botMemory.get(p.id);
  if (!mem) {
    mem = { targetId: null, cooldown: 0, wanderAngle: Math.random() * Math.PI * 2 };
    room.botMemory.set(p.id, mem);
  }
  mem.cooldown = Math.max(0, mem.cooldown - dt);

  // If idling briefly on purpose occasionally, creates realistic -Liderazgo cues for Admin!
  const isLazyBot = room.players.indexOf(p) === room.players.length - 1;
  if (isLazyBot && Math.sin(room.elapsedTime * 0.22) > 0.72) {
    return { mx: 0, mz: 0, interact: false, dash: false };
  }

  let goalStation: StationState | null = null;
  let interact = false;
  let dash = false;

  // Priority 1: Put out any burning stove fire!
  const burning = room.stations.find((s) => s.fireActive);
  if (burning && !p.heldItem) {
    goalStation = burning;
  }

  // Priority 2: If holding a plate with matching dish -> serve!
  if (!goalStation && p.heldItem?.kind === 'plate') {
    const readyDish = p.heldItem.contents ? matchDishFromContents(p.heldItem.contents) : null;
    if (readyDish && room.orders.some((o) => o.dishId === readyDish)) {
      goalStation = room.stations.find((s) => s.type === 'serve') || null;
    } else if (p.heldItem.contents && p.heldItem.contents.length > 0 && !readyDish) {
      // Grab next missing ingredient for an active order
      const matchingOrder = room.orders.find((o) =>
        p.heldItem!.contents!.every((c) => RECIPES[o.dishId].ingredients.includes(c))
      );
      if (matchingOrder) {
        const needed = RECIPES[matchingOrder.dishId].ingredients.find(
          (i) => !p.heldItem!.contents!.includes(i)
        );
        if (needed === 'tomato_chopped') {
          const choppedOnBoard = room.stations.find((s) => s.item?.ingredient === 'tomato_chopped');
          const cookedSoup = room.stations.find(
            (s) => s.type === 'stove' && s.item?.kind === 'pot' && (s.item.cookProgress || 0) >= 0.98 && !s.item.burnt
          );
          goalStation = choppedOnBoard || cookedSoup || null;
        } else if (needed === 'lettuce_chopped') {
          goalStation = room.stations.find((s) => s.item?.ingredient === 'lettuce_chopped') || null;
        } else if (needed === 'pasta_cooked' || needed === 'meat_cooked') {
          goalStation = room.stations.find(
            (s) => s.type === 'stove' && s.item?.kind === 'pot' && (s.item.cookProgress || 0) >= 0.98 && !s.item.burnt
          ) || null;
        }
      }
      if (!goalStation) {
        goalStation = room.stations.find((s) => s.type === 'trash') || null;
      }
    } else {
      // Empty plate: scoop finished item from stove or cutting board
      const cookedStove = room.stations.find(
        (s) => s.type === 'stove' && s.item?.kind === 'pot' && (s.item.cookProgress || 0) >= 0.98 && !s.item.burnt
      );
      const choppedBoard = room.stations.find(
        (s) => s.type === 'cutting_board' && s.item?.ingredient && s.item.ingredient.endsWith('_chopped')
      );
      goalStation = cookedStove || choppedBoard || null;
    }
  }

  // Priority 3: Holding ingredient -> chop or cook
  if (!goalStation && p.heldItem?.kind === 'ingredient' && p.heldItem.ingredient) {
    const ing = p.heldItem.ingredient;
    if (chopIngredient(ing)) {
      goalStation = room.stations.find((s) => s.type === 'cutting_board' && !s.item) || null;
    } else if (cookIngredient(ing)) {
      goalStation = room.stations.find((s) => s.type === 'stove' && s.item?.kind === 'pot' && (!s.item.contents || s.item.contents.length === 0) && !s.item.burnt) || null;
    } else {
      goalStation = room.stations.find((s) => s.type === 'counter' && !s.item) || null;
    }
  }

  // Priority 4: Empty-handed -> grab cooked pot, chop waiting item, wash dishes, or grab raw ingredient
  if (!goalStation && !p.heldItem) {
    const burntPot = room.stations.find((s) => s.type === 'stove' && s.item?.burnt);
    const waitingBoard = room.stations.find((s) => s.type === 'cutting_board' && s.item?.kind === 'ingredient' && chopIngredient(s.item.ingredient || 'tomato'));
    const readyBoard = room.stations.find((s) => s.type === 'cutting_board' && s.item?.kind === 'ingredient' && s.item.ingredient?.endsWith('_chopped'));
    const readyStove = room.stations.find((s) => s.type === 'stove' && s.item?.kind === 'pot' && (s.item.cookProgress || 0) >= 0.98 && !s.item.burnt);
    const rack = room.stations.find((s) => s.type === 'plate_rack' && s.cleanPlates > 0);
    const sink = room.stations.find((s) => s.type === 'sink' && s.dirtyPlates > 0);

    if (burntPot) goalStation = burntPot;
    else if (readyStove && rack) goalStation = rack;
    else if (readyBoard && rack) goalStation = rack;
    else if (waitingBoard) goalStation = waitingBoard;
    else if (sink && Math.random() < 0.35) goalStation = sink;
    else if (room.orders.length > 0) {
      const order = room.orders[Math.abs(p.name.charCodeAt(0)) % room.orders.length];
      const crateType =
        order.dishId === 'salad'
          ? Math.random() < 0.5 ? 'crate_lettuce' : 'crate_tomato'
          : order.dishId === 'pasta_dish'
            ? 'crate_pasta'
            : order.dishId === 'burger'
              ? 'crate_meat'
              : 'crate_tomato';
      goalStation = room.stations.find((s) => s.type === crateType) || null;
    }
  }

  if (!goalStation) {
    mem.wanderAngle += (Math.random() - 0.5) * dt * 2;
    return {
      mx: Math.cos(mem.wanderAngle) * 0.45,
      mz: Math.sin(mem.wanderAngle) * 0.45,
      interact: false,
      dash: false,
    };
  }

  const target = gridToWorld(goalStation.gx, goalStation.gz, level.cols, level.rows);
  const dx = target.x - p.x;
  const dz = target.z - p.z;
  const d = Math.hypot(dx, dz);

  if (d < TILE_SIZE * 1.25) {
    p.angle = Math.atan2(dx, dz);
    if (mem.cooldown <= 0) {
      interact = true;
      mem.cooldown = 0.55;
    }
    return { mx: 0, mz: 0, interact, dash: false };
  }

  let mx = dx / d;
  let mz = dz / d;

  // Smart safe routing across moving-bridge chasms so bots don't repeatedly fall into lava
  if (level.platforms.length > 0) {
    // On Level 2, if goal is on the opposite island and bridge isn't directly docked in front, route via safe south corridor (gz=6)
    const crossingSides = (p.x < -1.8 && target.x > 1.8) || (p.x > 1.8 && target.x < -1.8);
    if (room.levelIndex === 1 && crossingSides && p.z < 2.8) {
      const southZ = gridToWorld(4, 6, level.cols, level.rows).z;
      const laneX = p.x < 0 ? gridToWorld(4, 6, level.cols, level.rows).x : gridToWorld(9, 6, level.cols, level.rows).x;
      // First go down to the south corridor on our own side; once aligned, head across
      const wx = Math.abs(p.z - southZ) > 0.75 ? laneX : target.x;
      const wz = Math.abs(p.z - southZ) > 0.75 ? southZ : southZ;
      const wdx = wx - p.x;
      const wdz = wz - p.z;
      const wd = Math.max(0.01, Math.hypot(wdx, wdz));
      mx = wdx / wd;
      mz = wdz / wd;
      dash = false;
    }

    // Never dash near a gap and stop safely if any lookahead step enters open lava
    const checkNearGap = [0.65, 1.15, 1.65].some((dist) =>
      isOverGap(p.x + mx * dist, p.z + mz * dist, room.stations, room.platforms, level.cols, level.rows, 0.14)
    );
    if (checkNearGap) {
      dash = false;
      const immediateGap = isOverGap(
        p.x + mx * 0.75,
        p.z + mz * 0.75,
        room.stations,
        room.platforms,
        level.cols,
        level.rows,
        0.14
      );
      if (immediateGap) {
        return { mx: 0, mz: 0, interact: false, dash: false };
      }
    }
  }

  return { mx, mz, interact: false, dash };
}

function tickRoom(room: RoomState, dt: number) {
  const level = LEVELS[room.levelIndex];
  room.elapsedTime += dt;

  // Move platforms smoothly in title & playing
  for (const pl of room.platforms) {
    const prevX = pl.x;
    const prevZ = pl.z;
    const offset = Math.sin(room.elapsedTime * pl.speed + pl.phase) * pl.amplitude;
    pl.x = pl.axis === 'x' ? pl.baseX + offset : pl.baseX;
    pl.z = pl.axis === 'z' ? pl.baseZ + offset : pl.baseZ;
    pl.vx = (pl.x - prevX) / dt;
    pl.vz = (pl.z - prevZ) / dt;
  }

  // Expire old suggestions & callouts
  const now = Date.now();
  room.suggestions = room.suggestions.filter((s) => !s.resolved && s.expiresAt > now);
  room.callouts = room.callouts.filter((c) => now - c.createdAt < 2300);

  if (room.phase === 'paused' || room.phase === 'peer_eval' || room.phase === 'analytics') {
    return;
  }

  const isPlaying = room.phase === 'playing';

  // In title screen, animate chefs idly around the kitchen for a living world feel!
  if (room.phase === 'title') {
    for (let i = 0; i < room.players.length; i++) {
      const p = room.players[i];
      const angle = room.elapsedTime * 0.6 + i * 1.6;
      const moveX = Math.cos(angle) * 0.35;
      const moveZ = Math.sin(angle * 0.8) * 0.25;
      p.vx = moveX * 2.2;
      p.vz = moveZ * 2.2;
      p.angle = Math.atan2(p.vx, p.vz);
      const col = resolveStationCollisions(p.x + p.vx * dt, p.z + p.vz * dt, 0.42, room.stations, room.platforms, level.cols, level.rows);
      p.x = col.x;
      p.z = col.z;
    }
    return;
  }

  // Level timer countdown
  if (isPlaying) {
    room.timeLeft = Math.max(0, room.timeLeft - dt);
    if (room.timeLeft <= 0) {
      room.levelScores.push({
        level: level.id,
        score: room.score,
        completed: room.ordersCompleted,
        failed: room.ordersFailed,
      });
      pushEvent(room, 'level_clear');
      room.phase = 'peer_eval';
      return;
    }
  }

  // Order spawning & expiration
  room.orderSpawnTimer -= dt;
  if (room.orderSpawnTimer <= 0 && room.orders.length < 4) {
    spawnOrder(room);
    room.orderSpawnTimer = Math.max(7.5, 14 - room.levelIndex * 2);
  }
  for (let i = room.orders.length - 1; i >= 0; i--) {
    const o = room.orders[i];
    o.timeLeft -= dt;
    if (o.timeLeft <= 0) {
      room.orders.splice(i, 1);
      room.ordersFailed += 1;
      room.combo = 0;
      pushEvent(room, 'order_fail');
      for (const p of room.players) {
        p.counters.missedOrdersWitnessed += 1;
      }
    }
  }

  // Random No-Touch Conflict Curse timer
  if (room.curse.active) {
    room.curse.timeLeft -= dt;
    if (room.curse.timeLeft <= 0) {
      room.curse.active = false;
      room.curse.timeLeft = 0;
    }
  } else {
    room.curse.cooldown -= dt;
    if (room.curse.cooldown <= 0 && room.players.length >= 2) {
      activateRandomCurse(room);
    }
  }

  // Giant Spaghetti Boss Slam Hazards (Levels 2 & 3)
  if (level.bossActive) {
    room.bossTimer -= dt;
    if (room.bossTimer <= 0) {
      room.bossTimer = level.bossAttackInterval;
      const target = room.players[Math.floor(Math.random() * room.players.length)];
      if (target) {
        room.bossHazards.push({
          id: shortId(),
          x: target.x,
          z: target.z,
          radius: 1.55,
          timer: 2.2,
          duration: 2.2,
          impacted: false,
          impactFade: 1,
        });
      }
    }
  }

  for (let i = room.bossHazards.length - 1; i >= 0; i--) {
    const h = room.bossHazards[i];
    if (!h.impacted) {
      h.timer -= dt;
      if (h.timer <= 0) {
        h.impacted = true;
        pushEvent(room, 'boss_slam', h.x, h.z);
        for (const p of room.players) {
          if (dist2D(p.x, p.z, h.x, h.z) <= h.radius) {
            p.stunTimer = STUN_DURATION * 0.85;
            p.counters.hazardHits += 1;
            p.counters.stunsReceived += 1;
            pushCallout(room, p.x, p.z, '¡Aturdido!', '#ff6d1f');
            pushSuggestion(room, p, 'stress', 10, 'Golpe del Jefe');
          }
        }
      }
    } else {
      h.impactFade -= dt * 1.8;
      if (h.impactFade <= 0) {
        room.bossHazards.splice(i, 1);
      }
    }
  }

  // Stove cooking & burning updates
  for (const s of room.stations) {
    if (s.type === 'stove' && s.item?.kind === 'pot' && s.item.contents && s.item.contents.length > 0 && !s.item.burnt) {
      s.item.cookProgress = (s.item.cookProgress || 0) + dt * 0.14; // ~7s to cook
      if (s.item.cookProgress >= 1.95) {
        s.item.burnt = true;
        s.fireActive = true;
        s.fireTimer = 15;
        const pos = gridToWorld(s.gx, s.gz, level.cols, level.rows);
        pushEvent(room, 'burn', pos.x, pos.z);
        pushCallout(room, pos.x, pos.z, '¡Quema!', '#ef4444');
        // Nearby players receive stress/conflict suggestion
        for (const p of room.players) {
          if (dist2D(p.x, p.z, pos.x, pos.z) < 5.5) {
            p.counters.burntCount += 1;
            pushSuggestion(room, p, 'stress', 8, 'Olla quemada');
          }
        }
      }
    }
  }

  // Update each player
  for (let pIdx = 0; pIdx < room.players.length; pIdx++) {
    const p = room.players[pIdx];
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.stunTimer = Math.max(0, p.stunTimer - dt);
    p.pingTimer = Math.max(0, p.pingTimer - dt);

    // Handle 3-second lava respawn countdown
    if (p.respawnTimer > 0) {
      p.respawnTimer = Math.max(0, p.respawnTimer - dt);
      p.vx = 0;
      p.vz = 0;
      // Keep lastInputSeq synced so client stays clean while dead
      if (!p.isBot) {
        const cl = Array.from(room.clients.values()).find((c) => c.playerId === p.id);
        if (cl) {
          p.lastInputSeq = cl.input.lastSeq;
          cl.input.interactQueued = false;
          cl.input.dashQueued = false;
        }
      }
      if (p.respawnTimer <= 0) {
        const safe = pickSafeRespawn(p.x, p.z, level.spawns, level.cols, level.rows, pIdx);
        p.x = safe.x;
        p.z = safe.z;
        p.stunTimer = 0;
        p.dashTimer = 0;
        p.choppingStationId = null;
        p.washingStationId = null;
        pushEvent(room, 'pickup', p.x, p.z);
        pushCallout(room, p.x, p.z, '¡De vuelta!', '#4ade80');
      }
      continue;
    }

    // Carry player along with moving bridge if standing on one
    const plat = getPlatformAt(p.x, p.z, room.platforms, 0.28);
    if (plat) {
      p.x += plat.vx * dt;
      p.z += plat.vz * dt;
    }

    let mx = 0;
    let mz = 0;
    let doInteract = false;
    let doDash = false;

    if (p.isBot) {
      const botIn = driveBot(room, p, dt);
      mx = botIn.mx;
      mz = botIn.mz;
      doInteract = botIn.interact;
      doDash = botIn.dash;
    } else {
      const cl = Array.from(room.clients.values()).find((c) => c.playerId === p.id);
      if (cl) {
        mx = clamp(cl.input.moveX, -1, 1);
        mz = clamp(cl.input.moveZ, -1, 1);
        p.lastInputSeq = cl.input.lastSeq;
        doInteract = cl.input.interactQueued;
        doDash = cl.input.dashQueued;
        cl.input.interactQueued = false;
        cl.input.dashQueued = false;
        if (cl.input.pingQueued) {
          p.pingTimer = 2.0;
          p.pingLabel = cl.input.pingQueued;
          cl.input.pingQueued = null;
          p.counters.pingsSent += 1;
          pushEvent(room, 'ping', p.x, p.z);
          pushSuggestion(room, p, 'leadership', 5, 'Coordinó equipo');
        }
      }
    }

    if (doDash && p.dashCooldown <= 0 && p.stunTimer <= 0) {
      p.dashTimer = DASH_DURATION;
      p.dashCooldown = DASH_COOLDOWN;
      p.counters.dashCount += 1;
      pushEvent(room, 'dash', p.x, p.z);
    }

    if (doInteract) {
      handleInteract(room, p);
    }

    // Active chopping progress
    if (p.choppingStationId) {
      const st = room.stations.find((s) => s.id === p.choppingStationId);
      const stPos = st ? gridToWorld(st.gx, st.gz, level.cols, level.rows) : null;
      if (!st || !stPos || p.stunTimer > 0 || dist2D(p.x, p.z, stPos.x, stPos.z) > TILE_SIZE * 1.48 || Math.hypot(mx, mz) > 0.25) {
        p.choppingStationId = null;
      } else if (st.item?.kind === 'ingredient' && st.item.ingredient && chopIngredient(st.item.ingredient)) {
        st.chopProgress += dt * 0.65;
        if (Math.random() < 0.22) pushEvent(room, 'chop', stPos.x, stPos.z);
        if (st.chopProgress >= 1) {
          st.item.ingredient = chopIngredient(st.item.ingredient)!;
          st.chopProgress = 0;
          p.choppingStationId = null;
          p.counters.itemsChopped += 1;
          p.counters.tasksCompleted += 1;
          pushCallout(room, stPos.x, stPos.z, '✓ Listo', '#4ade80');
        }
      } else {
        p.choppingStationId = null;
      }
    }

    // Active dish washing progress
    if (p.washingStationId) {
      const st = room.stations.find((s) => s.id === p.washingStationId);
      const stPos = st ? gridToWorld(st.gx, st.gz, level.cols, level.rows) : null;
      if (!st || !stPos || st.dirtyPlates <= 0 || p.stunTimer > 0 || dist2D(p.x, p.z, stPos.x, stPos.z) > TILE_SIZE * 1.48 || Math.hypot(mx, mz) > 0.25) {
        p.washingStationId = null;
      } else {
        st.washProgress += dt * 0.55;
        if (Math.random() < 0.14) pushEvent(room, 'wash', stPos.x, stPos.z);
        if (st.washProgress >= 1) {
          st.washProgress = 0;
          st.dirtyPlates -= 1;
          const rack = room.stations.find((s) => s.type === 'plate_rack');
          if (rack) rack.cleanPlates += 1;
          p.counters.platesWashed += 1;
          p.counters.tasksCompleted += 1;
          pushCallout(room, stPos.x, stPos.z, '✨ Limpio', '#38bdf8');
          if (st.dirtyPlates <= 0) p.washingStationId = null;
        }
      }
    }

    // Velocity & movement
    const len = Math.hypot(mx, mz);
    if (p.stunTimer > 0) {
      p.vx *= 0.85;
      p.vz *= 0.85;
    } else if (len > 0.05) {
      const nx = mx / Math.max(1, len);
      const nz = mz / Math.max(1, len);
      const speed = p.dashTimer > 0 ? DASH_SPEED : MOVE_SPEED;
      p.vx = nx * speed;
      p.vz = nz * speed;
      p.angle = Math.atan2(nx, nz);
      p.counters.timeActiveSeconds += dt;
      p.idleTimer = 0;
    } else {
      p.vx = 0;
      p.vz = 0;
      if (!p.choppingStationId && !p.washingStationId) {
        p.idleTimer += dt;
        p.counters.idleSeconds += dt;
        if (p.idleTimer > 6.5 && room.orders.length > 0) {
          pushSuggestion(room, p, 'leadership', -10, 'Sin actividad');
          p.idleTimer = 1.5; // Re-remind softly after another interval if still idle
        }
      }
    }

    const col = resolveStationCollisions(
      p.x + p.vx * dt,
      p.z + p.vz * dt,
      0.42,
      room.stations,
      room.platforms,
      level.cols,
      level.rows,
      true
    );
    p.x = col.x;
    p.z = col.z;

    if (col.hitGap) {
      p.respawnTimer = RESPAWN_DURATION;
      p.vx = 0;
      p.vz = 0;
      p.dashTimer = 0;
      p.stunTimer = 0;
      p.choppingStationId = null;
      p.washingStationId = null;
      if (p.heldItem) {
        // Return a dirty plate to the sink if lost so the team never runs out of plates
        if (p.heldItem.kind === 'plate' || p.heldItem.kind === 'dirty_plate') {
          const sink = room.stations.find((s) => s.type === 'sink');
          if (sink) sink.dirtyPlates += 1;
        }
        p.heldItem = null;
      }
      p.counters.droppedCount += 1;
      p.counters.stunsReceived += 1;
      pushEvent(room, 'fall', p.x, p.z);
      pushCallout(room, p.x, p.z, '¡A la lava!', '#ff6d1f');
      pushSuggestion(room, p, 'stress', 8, 'Cayó a la lava');
    }

    // Refresh objective telemetry score snapshot
    p.telemetryScores = computeTelemetryScores(p.counters);
  }

  // Resolve Player-to-Player collisions & No-Touch Conflict Curse!
  for (let i = 0; i < room.players.length; i++) {
    for (let j = i + 1; j < room.players.length; j++) {
      const a = room.players[i];
      const b = room.players[j];
      if (a.respawnTimer > 0 || b.respawnTimer > 0) continue;
      const pair = resolvePlayerPairCollision(a, b, room.curse);
      if (!pair.collided) continue;

      // Separate gently
      const push = pair.overlap * 0.52;
      a.x -= pair.nx * push;
      a.z -= pair.nz * push;
      b.x += pair.nx * push;
      b.z += pair.nz * push;

      if (pair.triggeredCurse) {
        a.stunTimer = STUN_DURATION;
        b.stunTimer = STUN_DURATION;
        // Dramatic bounce apart
        a.x -= pair.nx * 0.55;
        a.z -= pair.nz * 0.55;
        b.x += pair.nx * 0.55;
        b.z += pair.nz * 0.55;
        room.curse.collisionsThisCurse += 1;
        a.counters.curseCollisions += 1;
        b.counters.curseCollisions += 1;
        a.counters.stunsReceived += 1;
        b.counters.stunsReceived += 1;
        pushEvent(room, 'stun', (a.x + b.x) / 2, (a.z + b.z) / 2);
        pushCallout(room, a.x, a.z, '¡Choque!', '#ff2e63');
        pushCallout(room, b.x, b.z, '¡Choque!', '#ff2e63');
        pushSuggestion(room, a, 'conflict', 14, 'Choque prohibido');
        pushSuggestion(room, b, 'conflict', 14, 'Choque prohibido');
      } else if (pair.bumperId) {
        const bumper = pair.bumperId === a.id ? a : b;
        bumper.counters.bumpsGiven += 1;
        pushSuggestion(room, bumper, 'conflict', 7, 'Empujón');
      }

      // Re-clamp against solid counters so bumping next to a counter never causes wall jitter
      const colA = resolveStationCollisions(a.x, a.z, 0.42, room.stations, room.platforms, level.cols, level.rows, false);
      a.x = colA.x;
      a.z = colA.z;
      const colB = resolveStationCollisions(b.x, b.z, 0.42, room.stations, room.platforms, level.cols, level.rows, false);
      b.x = colB.x;
      b.z = colB.z;
    }
  }
}

function buildSnapshot(room: RoomState): RoomSnapshot {
  const level = LEVELS[room.levelIndex];
  const adminConnected = Array.from(room.clients.values()).filter((c) => c.role === 'admin').length;
  return {
    roomCode: room.code,
    phase: room.phase,
    levelIndex: room.levelIndex,
    levelName: level.name,
    levelTheme: level.theme,
    cols: level.cols,
    rows: level.rows,
    timeLeft: Math.ceil(room.timeLeft),
    duration: room.duration,
    score: room.score,
    ordersCompleted: room.ordersCompleted,
    ordersFailed: room.ordersFailed,
    combo: room.combo,
    botCount: room.botCount,
    stations: room.stations,
    platforms: room.platforms,
    players: room.players,
    orders: room.orders,
    curse: room.curse,
    bossHazards: room.bossHazards,
    suggestions: room.suggestions,
    callouts: room.callouts,
    events: room.events,
    adminConnected,
    serverTime: Date.now(),
    peerEvalSubmitted: Array.from(room.peerEvalSubmitted),
    levelScores: room.levelScores,
  };
}

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastSnapshot(room: RoomState) {
  const payload = JSON.stringify({ type: 'snapshot', state: buildSnapshot(room) } satisfies ServerMessage);
  for (const c of room.clients.values()) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function broadcastPeers(room: RoomState) {
  const peers = Array.from(room.clients.values()).map((c) => ({ id: c.id, name: c.name, role: c.role }));
  const payload = JSON.stringify({ type: 'rtc_peers', peers } satisfies ServerMessage);
  for (const c of room.clients.values()) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function handleClientMessage(client: ConnectedClient, raw: string) {
  let msg: ClientMessage;
  try {
    msg = JSON.parse(raw) as ClientMessage;
  } catch {
    return;
  }

  if (msg.type === 'join') {
    const prevRoom = rooms.get(client.roomCode);
    if (prevRoom) {
      prevRoom.clients.delete(client.id);
      if (client.playerId) {
        const idx = prevRoom.players.findIndex((p) => p.id === client.playerId);
        if (idx !== -1) prevRoom.players.splice(idx, 1);
        syncBotFill(prevRoom);
      }
      broadcastPeers(prevRoom);
    }

    const code = sanitizeRoomCode(msg.roomCode);
    const room = getOrCreateRoom(code);
    client.roomCode = code;
    client.name = sanitizeName(msg.name);
    client.role = msg.role === 'admin' ? 'admin' : 'player';
    room.lastActiveAt = Date.now();

    if (client.role === 'player') {
      const slot = room.players.filter((p) => !p.isBot).length;
      const pid = `p_${client.id}`;
      const p = createPlayer(pid, client.name, slot, false, room.levelIndex);
      room.players.unshift(p);
      client.playerId = pid;
      if (typeof msg.botFill === 'number') {
        room.botCount = clamp(msg.botFill, 0, 3);
      }
      syncBotFill(room);
    } else {
      client.playerId = null;
      syncBotFill(room);
    }

    room.clients.set(client.id, client);
    send(client.ws, {
      type: 'welcome',
      clientId: client.id,
      playerId: client.playerId,
      role: client.role,
      roomCode: code,
    });
    broadcastPeers(room);
    broadcastSnapshot(room);
    return;
  }

  const room = rooms.get(client.roomCode);
  if (!room) return;
  room.lastActiveAt = Date.now();

  switch (msg.type) {
    case 'input': {
      client.input.moveX = clamp(Number(msg.moveX) || 0, -1, 1);
      client.input.moveZ = clamp(Number(msg.moveZ) || 0, -1, 1);
      if (typeof msg.seq === 'number' && msg.seq > client.input.lastSeq) {
        client.input.lastSeq = msg.seq;
      }
      if (msg.interact) client.input.interactQueued = true;
      if (msg.dash) client.input.dashQueued = true;
      if (msg.ping) client.input.pingQueued = String(msg.ping).slice(0, 12);
      break;
    }
    case 'start_game': {
      if (typeof msg.levelIndex === 'number') {
        loadLevel(room, msg.levelIndex, true);
      } else if (room.phase === 'title' || room.phase === 'analytics' || room.phase === 'peer_eval') {
        if (room.orders.length === 0) spawnOrder(room);
      }
      room.phase = 'playing';
      broadcastSnapshot(room);
      break;
    }
    case 'pause_toggle': {
      if (room.phase === 'playing') room.phase = 'paused';
      else if (room.phase === 'paused') room.phase = 'playing';
      broadcastSnapshot(room);
      break;
    }
    case 'change_level': {
      loadLevel(room, msg.levelIndex, true);
      room.phase = 'playing';
      broadcastSnapshot(room);
      break;
    }
    case 'set_bot_count': {
      room.botCount = clamp(Number(msg.count) || 0, 0, 3);
      syncBotFill(room);
      broadcastSnapshot(room);
      break;
    }
    case 'trigger_curse': {
      activateRandomCurse(room);
      broadcastSnapshot(room);
      break;
    }
    case 'admin_set_score': {
      const target = room.players.find((p) => p.id === msg.playerId);
      if (target && (msg.metric === 'leadership' || msg.metric === 'stress' || msg.metric === 'conflict')) {
        target.adminScores[msg.metric] = clamp(Math.round(Number(msg.value) || 0), 0, 100);
        broadcastSnapshot(room);
      }
      break;
    }
    case 'admin_apply_suggestion': {
      const sg = room.suggestions.find((s) => s.id === msg.suggestionId);
      if (sg && !sg.resolved) {
        sg.resolved = true;
        if (msg.accept) {
          const target = room.players.find((p) => p.id === sg.playerId);
          if (target) {
            target.adminScores[sg.metric] = clamp(target.adminScores[sg.metric] + sg.delta, 0, 100);
          }
        }
        broadcastSnapshot(room);
      }
      break;
    }
    case 'open_peer_eval': {
      room.phase = 'peer_eval';
      broadcastSnapshot(room);
      break;
    }
    case 'open_analytics': {
      room.phase = 'analytics';
      broadcastSnapshot(room);
      break;
    }
    case 'submit_peer_eval': {
      const raterId = client.playerId || client.id;
      for (const [targetId, scores] of Object.entries(msg.ratings || {})) {
        const target = room.players.find((p) => p.id === targetId);
        if (!target) continue;
        target.peerRatings[raterId] = {
          leadership: clamp(Number(scores.leadership) || 50, 0, 100),
          stress: clamp(Number(scores.stress) || 50, 0, 100),
          conflict: clamp(Number(scores.conflict) || 50, 0, 100),
        } satisfies MetricScores;
      }
      room.peerEvalSubmitted.add(raterId);
      room.phase = 'analytics';
      broadcastSnapshot(room);
      break;
    }
    case 'reset_room': {
      loadLevel(room, 0, false);
      room.phase = 'playing';
      broadcastSnapshot(room);
      break;
    }
    case 'voice_state': {
      if (client.playerId) {
        const p = room.players.find((pl) => pl.id === client.playerId);
        if (p) {
          p.micMuted = Boolean(msg.micMuted);
          p.speaking = Boolean(msg.speaking) && !p.micMuted;
        }
      }
      break;
    }
    case 'rtc_signal': {
      const target = room.clients.get(msg.targetId);
      if (target) {
        send(target.ws, { type: 'rtc_signal', fromId: client.id, signal: msg.signal });
      }
      break;
    }
  }
}

async function bootstrap() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const client: ConnectedClient = {
      id: shortId(),
      ws,
      roomCode: '',
      name: 'Chef',
      role: 'player',
      playerId: null,
      input: { moveX: 0, moveZ: 0, lastSeq: 0, interactQueued: false, dashQueued: false, pingQueued: null },
    };

    ws.on('message', (data) => {
      handleClientMessage(client, data.toString());
    });

    ws.on('close', () => {
      const room = rooms.get(client.roomCode);
      if (!room) return;
      room.clients.delete(client.id);
      if (client.playerId) {
        const idx = room.players.findIndex((p) => p.id === client.playerId);
        if (idx !== -1) room.players.splice(idx, 1);
        syncBotFill(room);
      }
      broadcastPeers(room);
      broadcastSnapshot(room);
    });
  });

  // Authoritative 20Hz simulation loop for all active rooms
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      if (room.clients.size === 0 && now - room.lastActiveAt > 60_000) {
        rooms.delete(code);
        continue;
      }
      tickRoom(room, TICK_DT);
      if (room.clients.size > 0) {
        broadcastSnapshot(room);
      }
    }
  }, 1000 / TICK_RATE);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Kaos Chef server running on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
