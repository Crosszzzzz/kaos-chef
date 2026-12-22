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
];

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
