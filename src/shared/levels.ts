import { LevelDef, StationType } from './types';

export const TILE_SIZE = 1.45;

export function charToStationType(ch: string): StationType {
  switch (ch) {
    case '#': return 'counter';
    case '.': return 'floor';
    case '~': return 'gap';
    case 'T': return 'crate_tomato';
    case 'L': return 'crate_lettuce';
    case 'P': return 'crate_pasta';
    case 'M': return 'crate_meat';
    case 'B': return 'crate_bun';
    case 'C': return 'cutting_board';
    case 'S': return 'stove';
    case 'W': return 'sink';
    case 'D': return 'plate_rack';
    case 'E': return 'serve';
    case 'X': return 'trash';
    default: return 'floor';
  }
}

/**
 * 3 distinct Overcooked-style kitchens.
 * Grid orientation:
 * - Row 0 is back edge (facing the giant Spaghetti/Meatball Boss!)
 * - Last row is front edge (closest to camera)
 * - Open walking corridors are >= 2 tiles wide so chefs move cleanly without getting stuck.
 */
export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: 'Terraza del Bistró',
    subtitle: 'Cocina clásica · Sopa y Ensalada',
    cols: 12,
    rows: 8,
    duration: 150,
    allowedDishes: ['soup', 'salad'],
    grid: [
      '##SS#C#C##SS',
      'T..........E',
      'T..##..##..E',
      'L..........D',
      'L..##..##..D',
      '#..........#',
      '##CC##WW##X#',
      '############',
    ],
    spawns: [
      { gx: 2, gz: 1 },
      { gx: 9, gz: 1 },
      { gx: 2, gz: 5 },
      { gx: 9, gz: 5 },
    ],
    platforms: [],
    bossActive: false,
    bossAttackInterval: 18,
    theme: 'rooftop',
    curseInterval: 20,
  },
  {
    id: 2,
    name: 'Islas de Magma',
    subtitle: 'Puente móvil · Pasta y Sopa',
    cols: 14,
    rows: 8,
    duration: 165,
    allowedDishes: ['soup', 'salad', 'pasta_dish'],
    grid: [
      '##SS##~~##SS##',
      'T....#~~#....E',
      'L....~~~~....D',
      'P....~~~~....D',
      '#....#~~#....E',
      '##CC##~~##WWX#',
      '#............#',
      '######~~######',
    ],
    spawns: [
      { gx: 2, gz: 2 },
      { gx: 3, gz: 4 },
      { gx: 10, gz: 2 },
      { gx: 11, gz: 4 },
    ],
    platforms: [
      {
        id: 'bridge_1',
        baseX: 0,
        baseZ: -1.45,
        width: 3.15,
        depth: 2.86,
        axis: 'x',
        amplitude: 1.45,
        speed: 0.72,
        phase: 0,
      },
    ],
    bossActive: true,
    bossAttackInterval: 14,
    theme: 'magma',
    curseInterval: 17,
  },
  {
    id: 3,
    name: 'Cocina del Monstruo',
    subtitle: 'Inferno total · Pasta y Burger',
    cols: 14,
    rows: 9,
    duration: 180,
    allowedDishes: ['pasta_dish', 'burger', 'soup'],
    grid: [
      '#SS#C#~~#C#SS#',
      'T....#~~#....E',
      'M..##.~~.##..E',
      'B.....~~.....D',
      'L..##.~~.##..D',
      'P....#~~#....#',
      '#CC##.~~.##WWX',
      '#####~~~~#####',
      '#####~~~~#####',
    ],
    spawns: [
      { gx: 1, gz: 1 },
      { gx: 12, gz: 1 },
      { gx: 1, gz: 5 },
      { gx: 12, gz: 5 },
    ],
    platforms: [
      {
        id: 'bridge_north',
        baseX: 0,
        baseZ: -2.9,
        width: 3.2,
        depth: 2.7,
        axis: 'z',
        amplitude: 1.45,
        speed: 0.85,
        phase: 0,
      },
      {
        id: 'bridge_south',
        baseX: 0,
        baseZ: 2.2,
        width: 3.2,
        depth: 2.5,
        axis: 'z',
        amplitude: 1.35,
        speed: 0.8,
        phase: Math.PI,
      },
    ],
    bossActive: true,
    bossAttackInterval: 9.5,
    theme: 'inferno',
    curseInterval: 14,
  },
];

export function gridToWorld(gx: number, gz: number, cols: number, rows: number): { x: number; z: number } {
  return {
    x: (gx - (cols - 1) / 2) * TILE_SIZE,
    z: (gz - (rows - 1) / 2) * TILE_SIZE,
  };
}

export function worldToGrid(x: number, z: number, cols: number, rows: number): { gx: number; gz: number } {
  return {
    gx: Math.round(x / TILE_SIZE + (cols - 1) / 2),
    gz: Math.round(z / TILE_SIZE + (rows - 1) / 2),
  };
}

export function isSolidStation(type: StationType): boolean {
  return type !== 'floor' && type !== 'gap' && type !== 'moving_bridge';
}
