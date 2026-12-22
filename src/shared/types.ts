export type Role = 'player' | 'admin';

export type GamePhase = 'title' | 'playing' | 'paused' | 'peer_eval' | 'analytics';

export type MetricKey = 'leadership' | 'stress' | 'conflict';

export type IngredientId =
  | 'tomato'
  | 'tomato_chopped'
  | 'lettuce'
  | 'lettuce_chopped'
  | 'pasta'
  | 'pasta_cooked'
  | 'meat'
  | 'meat_chopped'
  | 'meat_cooked'
  | 'bun'
  | 'soup'
  | 'salad'
  | 'pasta_dish'
  | 'burger'
  | 'burnt';

export type DishId = 'soup' | 'salad' | 'pasta_dish' | 'burger';

export type StationType =
  | 'counter'
  | 'floor'
  | 'gap' // Lava / rooftop abyss
  | 'moving_bridge'
  | 'crate_tomato'
  | 'crate_lettuce'
  | 'crate_pasta'
  | 'crate_meat'
  | 'crate_bun'
  | 'cutting_board'
  | 'stove'
  | 'sink'
  | 'plate_rack'
  | 'serve'
  | 'trash';

export interface ItemState {
  kind: 'ingredient' | 'plate' | 'dirty_plate' | 'pot';
  ingredient?: IngredientId;
  contents?: IngredientId[]; // For plates or pots
  cookProgress?: number; // 0..1 cooked, 1..2 burning
  burnt?: boolean;
}

export interface StationState {
  id: string;
  gx: number;
  gz: number;
  type: StationType;
  item: ItemState | null;
  chopProgress: number; // 0..1
  washProgress: number; // 0..1
  dirtyPlates: number; // For sink
  cleanPlates: number; // For plate_rack
  fireActive: boolean;
  fireTimer: number;
}

export interface MovingPlatformDef {
  id: string;
  baseX: number;
  baseZ: number;
  width: number;
  depth: number;
  axis: 'x' | 'z';
  amplitude: number;
  speed: number;
  phase: number;
}

export interface MovingPlatformState extends MovingPlatformDef {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

export interface BossHazardState {
  id: string;
  x: number;
  z: number;
  radius: number;
  timer: number; // counts down from telegraphDuration to 0
  duration: number;
  impacted: boolean;
  impactFade: number;
}

export interface RecipeDef {
  id: DishId;
  label: string;
  ingredients: IngredientId[];
  points: number;
  timeLimit: number;
  color: string;
}

export interface OrderState {
  id: string;
  dishId: DishId;
  timeLeft: number;
  timeTotal: number;
  spawnedAt: number;
}

export interface BehavioralSuggestion {
  id: string;
  playerId: string;
  playerName: string;
  metric: MetricKey;
  delta: number; // e.g. -10, +10, +15
  label: string; // concise Spanish tag, e.g. "-Liderazgo · Inactivo"
  createdAt: number;
  expiresAt: number;
  resolved?: boolean;
}

export interface BehavioralCounters {
  tasksCompleted: number;
  dishesServed: number;
  itemsChopped: number;
  platesWashed: number;
  firesSaved: number;
  pingsSent: number;
  coopHandoffs: number;
  idleSeconds: number;
  dashCount: number;
  burntCount: number;
  droppedCount: number;
  missedOrdersWitnessed: number;
  curseCollisions: number;
  stunsReceived: number;
  bumpsGiven: number;
  hazardHits: number;
  timeActiveSeconds: number;
}

export interface MetricScores {
  leadership: number; // 0..100
  stress: number; // 0..100
  conflict: number; // 0..100
}

export interface PlayerState {
  id: string;
  name: string;
  color: string;
  hatColor: string;
  isBot: boolean;
  connected: boolean;
  role: 'player';
  x: number;
  z: number;
  vx: number;
  vz: number;
  angle: number;
  heldItem: ItemState | null;
  dashTimer: number;
  dashCooldown: number;
  stunTimer: number;
  respawnTimer: number;
  lastInputSeq: number;
  pingTimer: number;
  pingLabel: string;
  choppingStationId: string | null;
  washingStationId: string | null;
  idleTimer: number;
  lastActionAt: number;
  speaking: boolean;
  micMuted: boolean;
  stepDist: number;
  actionFlash: number;
  // Evaluation tracking
  counters: BehavioralCounters;
  telemetryScores: MetricScores;
  adminScores: MetricScores;
  peerRatings: Record<string, MetricScores>; // key: rater playerId
}

export interface ConflictCurseState {
  active: boolean;
  playerAId: string;
  playerBId: string;
  timeLeft: number;
  totalDuration: number;
  cooldown: number;
  collisionsThisCurse: number;
}

export interface FloatingCallout {
  id: string;
  x: number;
  z: number;
  text: string;
  color: string;
  createdAt: number;
}

export interface SoundEvent {
  id: string;
  kind:
    | 'pickup'
    | 'drop'
    | 'chop'
    | 'sizzle'
    | 'wash'
    | 'serve'
    | 'burn'
    | 'dash'
    | 'stun'
    | 'curse'
    | 'ping'
    | 'boss_slam'
    | 'order_fail'
    | 'level_clear'
    | 'fall'
    | 'trash';
  x?: number;
  z?: number;
}

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  cols: number;
  rows: number;
  duration: number;
  allowedDishes: DishId[];
  grid: string[]; // char matrix mapped to StationType
  spawns: Array<{ gx: number; gz: number }>;
  platforms: MovingPlatformDef[];
  bossActive: boolean;
  bossAttackInterval: number;
  theme: 'rooftop' | 'magma' | 'inferno';
  curseInterval: number;
}

export interface RoomSnapshot {
  roomCode: string;
  phase: GamePhase;
  levelIndex: number;
  levelName: string;
  levelTheme: 'rooftop' | 'magma' | 'inferno';
  cols: number;
  rows: number;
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
  callouts: FloatingCallout[];
  events: SoundEvent[];
  adminConnected: number;
  serverTime: number;
  peerEvalSubmitted: string[];
  levelScores: Array<{ level: number; score: number; completed: number; failed: number }>;
}

export interface PlayerAnalyticsRow {
  playerId: string;
  name: string;
  color: string;
  isBot: boolean;
  adminScores: MetricScores;
  peerAverage: MetricScores;
  telemetryScores: MetricScores;
  compositeScores: MetricScores;
  counters: BehavioralCounters;
  suggestionCount: number;
  profileTag: string;
}

export type ClientMessage =
  | { type: 'join'; roomCode: string; name: string; role: Role; botFill?: number }
  | { type: 'input'; moveX: number; moveZ: number; seq?: number; interact?: boolean; dash?: boolean; ping?: string }
  | { type: 'start_game'; levelIndex?: number }
  | { type: 'pause_toggle' }
  | { type: 'change_level'; levelIndex: number }
  | { type: 'set_bot_count'; count: number }
  | { type: 'trigger_curse' }
  | { type: 'admin_set_score'; playerId: string; metric: MetricKey; value: number }
  | { type: 'admin_apply_suggestion'; suggestionId: string; accept: boolean }
  | { type: 'open_peer_eval' }
  | { type: 'open_analytics' }
  | { type: 'submit_peer_eval'; ratings: Record<string, MetricScores> }
  | { type: 'reset_room' }
  | { type: 'voice_state'; micMuted: boolean; speaking: boolean }
  | { type: 'rtc_signal'; targetId: string; signal: unknown };

export type ServerMessage =
  | { type: 'welcome'; clientId: string; playerId: string | null; role: Role; roomCode: string }
  | { type: 'snapshot'; state: RoomSnapshot }
  | { type: 'rtc_signal'; fromId: string; signal: unknown }
  | { type: 'rtc_peers'; peers: Array<{ id: string; name: string; role: Role }> }
  | { type: 'error'; message: string };

export const RECIPES: Record<DishId, RecipeDef> = {
  soup: {
    id: 'soup',
    label: 'Sopa',
    ingredients: ['tomato_chopped'],
    points: 100,
    timeLimit: 55,
    color: '#ef4444',
  },
  salad: {
    id: 'salad',
    label: 'Ensalada',
    ingredients: ['lettuce_chopped', 'tomato_chopped'],
    points: 130,
    timeLimit: 60,
    color: '#22c55e',
  },
  pasta_dish: {
    id: 'pasta_dish',
    label: 'Pasta',
    ingredients: ['pasta_cooked', 'tomato_chopped'],
    points: 160,
    timeLimit: 65,
    color: '#f59e0b',
  },
  burger: {
    id: 'burger',
    label: 'Burger',
    ingredients: ['bun', 'meat_cooked', 'lettuce_chopped'],
    points: 190,
    timeLimit: 72,
    color: '#f97316',
  },
};

export const PLAYER_PALETTE = [
  { color: '#65c42e', hatColor: '#f5f2ea', name: 'Lima' },
  { color: '#ef5350', hatColor: '#fff6ea', name: 'Coral' },
  { color: '#29b6f6', hatColor: '#f0f7ff', name: 'Cielo' },
  { color: '#f7b924', hatColor: '#fffdf2', name: 'Sol' },
];
