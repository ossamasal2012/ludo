import type { BotDifficulty, GameMode, GameState, PlayerColor, RuleSet } from '../game/types.ts';

export interface UserDTO {
  id: number;
  uid: string;
  publicCode: string;
  username: string;
  email: string | null;
  isGuest: boolean;
  authProvider: string;
  createdAt: string;
  profile: {
    displayName: string;
    avatarId: string;
    frameId: string;
    boardTheme: string;
    diceSkin: string;
    tokenStyle: string;
    coinBalance: number;
    xp: number;
    level: number;
    bio: string;
    privacyShowLastSeen: boolean;
    privacyAllowInvites: boolean;
  };
  settings: {
    language: 'ar' | 'en';
    theme: 'light' | 'dark';
    soundEnabled: boolean;
    soundVolume: number;
    animationsEnabled: boolean;
    notificationsEnabled: boolean;
    friendOnlineAlerts: boolean;
    preferredColor: PlayerColor;
    defaultTurnTimer: 15 | 30 | 45 | 60;
  };
  stats: {
    eloRating: number;
    weeklyPoints: number;
    monthlyPoints: number;
    gamesPlayed: number;
    wins: number;
    losses: number;
    currentStreak: number;
    bestStreak: number;
    totalTokensHome: number;
    totalCaptures: number;
    totalDurationSeconds: number;
    onlineWins: number;
    expertAiWins: number;
    tournamentsCompleted: number;
  };
  unlockedCosmetics: string[];
}

export interface RoomSeatDTO {
  seatIndex: number;
  userId: number | null;
  isBot: boolean;
  botDifficulty: BotDifficulty | null;
  displayName: string;
  avatarId: string;
  color: PlayerColor;
  teamIndex: number | null;
  isReady: boolean;
  isConnected: boolean;
}

export interface ChatMessageDTO {
  id: string;
  senderUserId: number | null;
  senderName: string;
  color: PlayerColor | null;
  kind: 'preset' | 'text' | 'emoji';
  content: string;
  timestamp: number;
}

export interface RoomDTO {
  code: string;
  name: string;
  hostUserId: number;
  mode: GameMode;
  maxPlayers: number;
  isPrivate: boolean;
  hasPassword: boolean;
  allowSpectators: boolean;
  allowBots: boolean;
  status: 'waiting' | 'playing' | 'finished' | 'closed';
  rules: RuleSet;
  seats: RoomSeatDTO[];
  spectatorCount: number;
  chat: ChatMessageDTO[];
  activeMatchDbId: number | null;
  gameState: GameState | null;
  tournamentMatchId: number | null;
}

export interface DailyChallengeDTO {
  id: number;
  dayKey: string;
  challengeKey: string;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  metricKey: string;
  targetValue: number;
  rewardXp: number;
  rewardCoins: number;
  progress: number;
  completedAt: string | null;
}

export interface AchievementDTO {
  id: string;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  metricKey: string;
  targetValue: number;
  rewardXp: number;
  rewardCoins: number;
  iconKey: string;
  progress: number;
  unlockedAt: string | null;
}

export interface LobbySummaryDTO {
  onlineCount: number;
  onlineFriends: Array<{ id: number; publicCode: string; displayName: string; avatarId: string; isOnline: boolean }>;
  publicRooms: RoomDTO[];
  spectatableMatches: RoomDTO[];
  tournaments: Array<{
    id: number;
    code: string;
    name: string;
    maxParticipants: number;
    participantCount: number;
    mode: GameMode;
    status: string;
  }>;
  recentMatches: Array<{
    matchId: number;
    color: PlayerColor;
    rank: number;
    tokensHome: number;
    capturesMade: number;
    eloDelta: number;
    mode: string;
    source: string;
    durationSeconds: number;
    endedAt: string;
  }>;
  dailyChallenges: DailyChallengeDTO[];
  achievements: AchievementDTO[];
  unreadNotifications: number;
}
