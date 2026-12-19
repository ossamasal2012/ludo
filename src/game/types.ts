export type PlayerColor = 'red' | 'green' | 'yellow' | 'blue';
export type GameMode = 'classic' | 'quick' | 'team' | 'custom';
export type BotDifficulty = 'easy' | 'medium' | 'hard' | 'expert';
export type StackingRule = 'allow' | 'same_color_shield' | 'block';
export type DisconnectPolicy = 'forfeit_on_timeout' | 'auto_play_on_timeout';
export type TurnTimerOption = 15 | 30 | 45 | 60;

export interface RuleSet {
  mode: GameMode;
  allowThreeSixesPenalty: boolean;
  bonusRollOnCapture: boolean;
  bonusRollOnHome: boolean;
  enableSafeSquares: boolean;
  safeStartSquares: boolean;
  stackingRule: StackingRule;
  exactRollToFinish: boolean;
  turnTimerSeconds: TurnTimerOption;
  allowSpectators: boolean;
  disconnectPolicy: DisconnectPolicy;
  disconnectGraceSeconds: number;
  quickStartOneOut: boolean;
  tokensPerPlayer: 2 | 4;
  teamMode: boolean;
}

export const DEFAULT_RULES_BY_MODE: Record<GameMode, RuleSet> = {
  classic: {
    mode: 'classic',
    allowThreeSixesPenalty: true,
    bonusRollOnCapture: true,
    bonusRollOnHome: true,
    enableSafeSquares: true,
    safeStartSquares: true,
    stackingRule: 'same_color_shield',
    exactRollToFinish: true,
    turnTimerSeconds: 30,
    allowSpectators: true,
    disconnectPolicy: 'auto_play_on_timeout',
    disconnectGraceSeconds: 60,
    quickStartOneOut: false,
    tokensPerPlayer: 4,
    teamMode: false,
  },
  quick: {
    mode: 'quick',
    allowThreeSixesPenalty: false,
    bonusRollOnCapture: true,
    bonusRollOnHome: true,
    enableSafeSquares: true,
    safeStartSquares: true,
    stackingRule: 'allow',
    exactRollToFinish: true,
    turnTimerSeconds: 15,
    allowSpectators: true,
    disconnectPolicy: 'auto_play_on_timeout',
    disconnectGraceSeconds: 45,
    quickStartOneOut: true,
    tokensPerPlayer: 2,
    teamMode: false,
  },
  team: {
    mode: 'team',
    allowThreeSixesPenalty: true,
    bonusRollOnCapture: true,
    bonusRollOnHome: true,
    enableSafeSquares: true,
    safeStartSquares: true,
    stackingRule: 'same_color_shield',
    exactRollToFinish: true,
    turnTimerSeconds: 30,
    allowSpectators: true,
    disconnectPolicy: 'auto_play_on_timeout',
    disconnectGraceSeconds: 60,
    quickStartOneOut: false,
    tokensPerPlayer: 4,
    teamMode: true,
  },
  custom: {
    mode: 'custom',
    allowThreeSixesPenalty: true,
    bonusRollOnCapture: true,
    bonusRollOnHome: true,
    enableSafeSquares: true,
    safeStartSquares: true,
    stackingRule: 'block',
    exactRollToFinish: true,
    turnTimerSeconds: 45,
    allowSpectators: true,
    disconnectPolicy: 'forfeit_on_timeout',
    disconnectGraceSeconds: 60,
    quickStartOneOut: false,
    tokensPerPlayer: 4,
    teamMode: false,
  },
};

export interface TokenState {
  index: number; // 0..3
  // -1 = in yard, 0..50 = outer shared track steps from start, 51..55 = home column, 56 = finished home
  progress: number;
}

export interface PlayerState {
  seatIndex: number;
  userId: number | null;
  displayName: string;
  avatarId: string;
  color: PlayerColor;
  teamIndex: number | null; // 0 (red+yellow) or 1 (green+blue) when teamMode
  isBot: boolean;
  botDifficulty: BotDifficulty | null;
  isConnected: boolean;
  forfeited: boolean;
  finishedRank: number | null;
  tokens: TokenState[];
  capturesMade: number;
  timesCaptured: number;
  rollsCount: number;
  sixesRolled: number;
}

export type TurnPhase = 'await_roll' | 'await_move' | 'finished';

export interface LegalMove {
  ownerSeat: number; // Normally currentTurnSeat, or partner seat in Team mode when current player has finished
  tokenIndex: number;
  fromProgress: number;
  toProgress: number;
  isExitYard: boolean;
  isCapture: boolean;
  capturedTargets: Array<{ seatIndex: number; tokenIndex: number }>;
  isEnterHome: boolean;
  isEnterHomeColumn: boolean;
}

export type MatchEventType =
  | 'match_start'
  | 'roll'
  | 'three_sixes_penalty'
  | 'move'
  | 'exit_yard'
  | 'capture'
  | 'token_home'
  | 'no_moves'
  | 'turn_pass'
  | 'timeout'
  | 'player_disconnected'
  | 'player_reconnected'
  | 'player_forfeited'
  | 'match_finish';

export interface MatchEvent {
  seq: number;
  type: MatchEventType;
  seatIndex: number;
  playerName: string;
  color: PlayerColor;
  diceValue?: number;
  tokenIndex?: number;
  fromProgress?: number;
  toProgress?: number;
  capturedName?: string;
  capturedColor?: PlayerColor;
  capturedCount?: number;
  bonusRoll?: boolean;
  timestamp: number;
}

export interface GameState {
  matchId: string;
  rules: RuleSet;
  status: 'active' | 'finished' | 'paused';
  phase: TurnPhase;
  players: PlayerState[];
  currentTurnSeat: number;
  diceValue: number | null;
  consecutiveSixes: number;
  legalMoves: LegalMove[];
  actionSeq: number;
  turnCount: number;
  turnDeadlineMs: number | null;
  startedAtMs: number;
  endedAtMs: number | null;
  winnerSeat: number | null;
  winnerTeam: number | null;
  rankings: number[]; // seatIndices in finish order
  events: MatchEvent[];
  lastCaptureAt?: { squareIndex: number; color: PlayerColor; seq: number } | null;
  lastHomeAt?: { color: PlayerColor; seq: number } | null;
}

export interface CosmeticItem {
  key: string;
  category: 'board' | 'dice' | 'token' | 'frame' | 'avatar';
  nameAr: string;
  nameEn: string;
  price: number;
  isDefault: boolean;
  previewColor: string;
}

export const COSMETICS_CATALOG: CosmeticItem[] = [
  // Boards
  { key: 'royal_walnut', category: 'board', nameAr: 'الجوز الملكي', nameEn: 'Royal Walnut', price: 0, isDefault: true, previewColor: '#3E2723' },
  { key: 'ivory_marble', category: 'board', nameAr: 'الرخام العاجي', nameEn: 'Ivory Marble', price: 0, isDefault: true, previewColor: '#ECE9E2' },
  { key: 'emerald_felt', category: 'board', nameAr: 'المخمل الزمردي', nameEn: 'Emerald Felt', price: 250, isDefault: false, previewColor: '#0F4C3A' },
  { key: 'slate_obsidian', category: 'board', nameAr: 'الأردواز الداكن', nameEn: 'Obsidian Slate', price: 400, isDefault: false, previewColor: '#1E293B' },
  // Dice
  { key: 'ivory', category: 'dice', nameAr: 'نرد عاجي', nameEn: 'Ivory Die', price: 0, isDefault: true, previewColor: '#F7F5EE' },
  { key: 'obsidian', category: 'dice', nameAr: 'نرد بركاني', nameEn: 'Obsidian Die', price: 180, isDefault: false, previewColor: '#1B1F27' },
  { key: 'amber_gold', category: 'dice', nameAr: 'نرد ذهبي', nameEn: 'Amber Gold', price: 320, isDefault: false, previewColor: '#D97706' },
  // Tokens
  { key: 'classic_pawn', category: 'token', nameAr: 'بيدق كلاسيكي', nameEn: 'Classic Pawn', price: 0, isDefault: true, previewColor: '#DC2626' },
  { key: 'crown_jewel', category: 'token', nameAr: 'جوهرة التاج', nameEn: 'Crown Jewel', price: 300, isDefault: false, previewColor: '#2563EB' },
  { key: 'hex_totem', category: 'token', nameAr: 'ختم هندسي', nameEn: 'Geometric Seal', price: 220, isDefault: false, previewColor: '#16A34A' },
  // Frames
  { key: 'classic', category: 'frame', nameAr: 'إطار بسيط', nameEn: 'Clean Frame', price: 0, isDefault: true, previewColor: '#64748B' },
  { key: 'brass', category: 'frame', nameAr: 'إطار نحاسي', nameEn: 'Brushed Brass', price: 200, isDefault: false, previewColor: '#B45309' },
  { key: 'emerald_ring', category: 'frame', nameAr: 'إطار زمردي', nameEn: 'Emerald Ring', price: 260, isDefault: false, previewColor: '#059669' },
  // Avatars
  { key: 'crown', category: 'avatar', nameAr: 'التاج', nameEn: 'Crown', price: 0, isDefault: true, previewColor: '#D97706' },
  { key: 'shield', category: 'avatar', nameAr: 'الدرع', nameEn: 'Shield', price: 0, isDefault: true, previewColor: '#2563EB' },
  { key: 'star', category: 'avatar', nameAr: 'النجمة', nameEn: 'Star', price: 150, isDefault: false, previewColor: '#EAB308' },
  { key: 'compass', category: 'avatar', nameAr: 'البوصلة', nameEn: 'Compass', price: 150, isDefault: false, previewColor: '#16A34A' },
];

export const QUICK_CHAT_PRESETS = [
  { id: 'gl', ar: 'بالتوفيق!', en: 'Good luck!' },
  { id: 'wp', ar: 'لعب رائع!', en: 'Well played!' },
  { id: 'hurry', ar: 'بسرعة من فضلك', en: 'Your turn!' },
  { id: 'oops', ar: 'أوه! حركة غير متوقعة', en: 'Oops! Unlucky!' },
  { id: 'gg', ar: 'مباراة ممتعة!', en: 'Good game!' },
  { id: 'help', ar: 'ركّز على التقدم!', en: 'Focus on the race!' },
  { id: 'rematch', ar: 'إعادة المباراة؟', en: 'Rematch?' },
  { id: 'sorry', ar: 'آسف على الأكل!', en: 'Sorry for that!' },
] as const;

export const QUICK_EMOJIS = ['🎲', '🔥', '👏', '😄', '😮', '🏆', '🤝', '⚡'] as const;
