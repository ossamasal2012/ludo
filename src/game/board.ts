import type { PlayerColor } from './types.ts';

export interface GridCoord {
  col: number; // 0..14
  row: number; // 0..14
}

export const COLOR_ORDER: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

// Standard quadrant pairing for 2v2 Team LUDO (opposite corners)
export const TEAM_BY_COLOR: Record<PlayerColor, 0 | 1> = {
  red: 0,
  yellow: 0,
  green: 1,
  blue: 1,
};

// Clockwise starting square indices along the 52-cell outer loop
export const START_INDEX: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

// Safe squares: 4 start squares + 4 star squares (exact symmetry, 8 steps after each start)
export const START_SQUARES: readonly number[] = [0, 13, 26, 39];
export const STAR_SQUARES: readonly number[] = [8, 21, 34, 47];
export const ALL_SAFE_SQUARES: readonly number[] = [0, 8, 13, 21, 26, 34, 39, 47];

export const TRACK_LENGTH = 52;
export const LAST_TRACK_PROGRESS = 50; // Step 50 is the turn tile right before entering the home column
export const HOME_COLUMN_START = 51;
export const HOME_COLUMN_END = 55;
export const HOME_FINISH_PROGRESS = 56; // Goal center triangle

// Exact 52-cell outer shared track mapped onto a 15x15 LUDO grid (col, row)
export const OUTER_TRACK_COORDS: readonly GridCoord[] = [
  // Red start arm (left -> center-top)
  { col: 1, row: 6 }, // 0  - Red Start
  { col: 2, row: 6 }, // 1
  { col: 3, row: 6 }, // 2
  { col: 4, row: 6 }, // 3
  { col: 5, row: 6 }, // 4
  // Up left side of top arm
  { col: 6, row: 5 }, // 5
  { col: 6, row: 4 }, // 6
  { col: 6, row: 3 }, // 7
  { col: 6, row: 2 }, // 8  - Star Safe
  { col: 6, row: 1 }, // 9
  { col: 6, row: 0 }, // 10
  // Top apex (Green home entry turn)
  { col: 7, row: 0 }, // 11
  { col: 8, row: 0 }, // 12
  // Green start arm (top -> center-right)
  { col: 8, row: 1 }, // 13 - Green Start
  { col: 8, row: 2 }, // 14
  { col: 8, row: 3 }, // 15
  { col: 8, row: 4 }, // 16
  { col: 8, row: 5 }, // 17
  // Right top side of right arm
  { col: 9, row: 6 }, // 18
  { col: 10, row: 6 }, // 19
  { col: 11, row: 6 }, // 20
  { col: 12, row: 6 }, // 21 - Star Safe
  { col: 13, row: 6 }, // 22
  { col: 14, row: 6 }, // 23
  // Right apex (Yellow home entry turn)
  { col: 14, row: 7 }, // 24
  { col: 14, row: 8 }, // 25
  // Yellow start arm (right -> center-bottom)
  { col: 13, row: 8 }, // 26 - Yellow Start
  { col: 12, row: 8 }, // 27
  { col: 11, row: 8 }, // 28
  { col: 10, row: 8 }, // 29
  { col: 9, row: 8 }, // 30
  // Down right side of bottom arm
  { col: 8, row: 9 }, // 31
  { col: 8, row: 10 }, // 32
  { col: 8, row: 11 }, // 33
  { col: 8, row: 12 }, // 34 - Star Safe
  { col: 8, row: 13 }, // 35
  { col: 8, row: 14 }, // 36
  // Bottom apex (Blue home entry turn)
  { col: 7, row: 14 }, // 37
  { col: 6, row: 14 }, // 38
  // Blue start arm (bottom -> center-left)
  { col: 6, row: 13 }, // 39 - Blue Start
  { col: 6, row: 12 }, // 40
  { col: 6, row: 11 }, // 41
  { col: 6, row: 10 }, // 42
  { col: 6, row: 9 }, // 43
  // Left bottom side of left arm
  { col: 5, row: 8 }, // 44
  { col: 4, row: 8 }, // 45
  { col: 3, row: 8 }, // 46
  { col: 2, row: 8 }, // 47 - Star Safe
  { col: 1, row: 8 }, // 48
  { col: 0, row: 8 }, // 49
  // Left apex (Red home entry turn)
  { col: 0, row: 7 }, // 50
  { col: 0, row: 6 }, // 51
];

// 5 colored home column cells leading to center finish (progress 51..55)
export const HOME_COLUMN_COORDS: Record<PlayerColor, readonly GridCoord[]> = {
  red: [
    { col: 1, row: 7 },
    { col: 2, row: 7 },
    { col: 3, row: 7 },
    { col: 4, row: 7 },
    { col: 5, row: 7 },
  ],
  green: [
    { col: 7, row: 1 },
    { col: 7, row: 2 },
    { col: 7, row: 3 },
    { col: 7, row: 4 },
    { col: 7, row: 5 },
  ],
  yellow: [
    { col: 13, row: 7 },
    { col: 12, row: 7 },
    { col: 11, row: 7 },
    { col: 10, row: 7 },
    { col: 9, row: 7 },
  ],
  blue: [
    { col: 7, row: 13 },
    { col: 7, row: 12 },
    { col: 7, row: 11 },
    { col: 7, row: 10 },
    { col: 7, row: 9 },
  ],
};

// Exact yard base circles for each player's 4 tokens (matching 6x6 corner quadrant boxes)
export const YARD_TOKEN_COORDS: Record<PlayerColor, readonly GridCoord[]> = {
  red: [
    { col: 1.5, row: 1.5 },
    { col: 3.5, row: 1.5 },
    { col: 1.5, row: 3.5 },
    { col: 3.5, row: 3.5 },
  ],
  green: [
    { col: 10.5, row: 1.5 },
    { col: 12.5, row: 1.5 },
    { col: 10.5, row: 3.5 },
    { col: 12.5, row: 3.5 },
  ],
  yellow: [
    { col: 10.5, row: 10.5 },
    { col: 12.5, row: 10.5 },
    { col: 10.5, row: 12.5 },
    { col: 12.5, row: 12.5 },
  ],
  blue: [
    { col: 1.5, row: 10.5 },
    { col: 3.5, row: 10.5 },
    { col: 1.5, row: 12.5 },
    { col: 3.5, row: 12.5 },
  ],
};

// Finish triangle landing positions inside the center 3x3 home box (cols 6..8, rows 6..8)
export const HOME_GOAL_COORDS: Record<PlayerColor, readonly GridCoord[]> = {
  red: [
    { col: 6.25, row: 6.5 },
    { col: 6.25, row: 7.0 },
    { col: 6.25, row: 7.5 },
    { col: 6.65, row: 7.0 },
  ],
  green: [
    { col: 6.5, row: 6.25 },
    { col: 7.0, row: 6.25 },
    { col: 7.5, row: 6.25 },
    { col: 7.0, row: 6.65 },
  ],
  yellow: [
    { col: 7.75, row: 6.5 },
    { col: 7.75, row: 7.0 },
    { col: 7.75, row: 7.5 },
    { col: 7.35, row: 7.0 },
  ],
  blue: [
    { col: 6.5, row: 7.75 },
    { col: 7.0, row: 7.75 },
    { col: 7.5, row: 7.75 },
    { col: 7.0, row: 7.35 },
  ],
};

// Color palette tokens (high contrast jewel tones)
export const COLOR_HEX: Record<
  PlayerColor,
  { main: string; light: string; dark: string; softBg: string; labelAr: string; labelEn: string }
> = {
  red: {
    main: '#DC2626',
    light: '#F87171',
    dark: '#7F1D1D',
    softBg: '#FEE2E2',
    labelAr: 'الأحمر',
    labelEn: 'Red',
  },
  green: {
    main: '#16A34A',
    light: '#4ADE80',
    dark: '#14532D',
    softBg: '#DCFCE7',
    labelAr: 'الأخضر',
    labelEn: 'Green',
  },
  yellow: {
    main: '#D97706',
    light: '#FACC15',
    dark: '#854D0E',
    softBg: '#FEF3C7',
    labelAr: 'الأصفر',
    labelEn: 'Yellow',
  },
  blue: {
    main: '#2563EB',
    light: '#60A5FA',
    dark: '#1E3A8A',
    softBg: '#DBEAFE',
    labelAr: 'الأزرق',
    labelEn: 'Blue',
  },
};

export function progressToTrackIndex(color: PlayerColor, progress: number): number | null {
  if (progress < 0 || progress > LAST_TRACK_PROGRESS) return null;
  return (START_INDEX[color] + progress) % TRACK_LENGTH;
}

export function getTokenGridCoord(color: PlayerColor, progress: number, tokenIndex: number): GridCoord {
  if (progress < 0) {
    return YARD_TOKEN_COORDS[color][tokenIndex] ?? YARD_TOKEN_COORDS[color][0];
  }
  if (progress <= LAST_TRACK_PROGRESS) {
    const idx = (START_INDEX[color] + progress) % TRACK_LENGTH;
    return OUTER_TRACK_COORDS[idx];
  }
  if (progress <= HOME_COLUMN_END) {
    const step = progress - HOME_COLUMN_START;
    return HOME_COLUMN_COORDS[color][step];
  }
  return HOME_GOAL_COORDS[color][tokenIndex] ?? { col: 7, row: 7 };
}
