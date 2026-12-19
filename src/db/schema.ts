import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(), // Firebase UID or custom/guest UID
    publicCode: text('public_code').notNull().unique(), // e.g., LUDO-48291
    username: text('username').notNull().unique(),
    email: text('email'),
    passwordHash: text('password_hash'), // scrypt hash for email/password accounts
    isGuest: boolean('is_guest').notNull().default(false),
    authProvider: text('auth_provider').notNull().default('local'), // 'firebase' | 'email' | 'guest'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('users_username_idx').on(t.username)]
);

export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userProfiles = pgTable('user_profiles', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  displayName: text('display_name').notNull(),
  avatarId: text('avatar_id').notNull().default('crown'),
  frameId: text('frame_id').notNull().default('classic'),
  boardTheme: text('board_theme').notNull().default('royal_walnut'),
  diceSkin: text('dice_skin').notNull().default('ivory'),
  tokenStyle: text('token_style').notNull().default('classic_pawn'),
  coinBalance: integer('coin_balance').notNull().default(200),
  xp: integer('xp').notNull().default(0),
  level: integer('level').notNull().default(1),
  bio: text('bio').notNull().default(''),
  lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
  privacyShowLastSeen: boolean('privacy_show_last_seen').notNull().default(true),
  privacyAllowInvites: boolean('privacy_allow_invites').notNull().default(true),
});

export const userSettings = pgTable('user_settings', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  language: text('language').notNull().default('ar'),
  theme: text('theme').notNull().default('dark'),
  soundEnabled: boolean('sound_enabled').notNull().default(true),
  soundVolume: integer('sound_volume').notNull().default(70),
  animationsEnabled: boolean('animations_enabled').notNull().default(true),
  notificationsEnabled: boolean('notifications_enabled').notNull().default(true),
  friendOnlineAlerts: boolean('friend_online_alerts').notNull().default(true),
  preferredColor: text('preferred_color').notNull().default('red'),
  defaultTurnTimer: integer('default_turn_timer').notNull().default(30),
});

export const playerStatistics = pgTable(
  'player_statistics',
  {
    userId: integer('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    eloRating: integer('elo_rating').notNull().default(1000),
    weeklyPoints: integer('weekly_points').notNull().default(0),
    monthlyPoints: integer('monthly_points').notNull().default(0),
    gamesPlayed: integer('games_played').notNull().default(0),
    wins: integer('wins').notNull().default(0),
    losses: integer('losses').notNull().default(0),
    currentStreak: integer('current_streak').notNull().default(0),
    bestStreak: integer('best_streak').notNull().default(0),
    totalTokensHome: integer('total_tokens_home').notNull().default(0),
    totalCaptures: integer('total_captures').notNull().default(0),
    totalDurationSeconds: integer('total_duration_seconds').notNull().default(0),
    onlineWins: integer('online_wins').notNull().default(0),
    expertAiWins: integer('expert_ai_wins').notNull().default(0),
    tournamentsCompleted: integer('tournaments_completed').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('stats_elo_idx').on(t.eloRating),
    index('stats_weekly_idx').on(t.weeklyPoints),
    index('stats_monthly_idx').on(t.monthlyPoints),
  ]
);

export const friends = pgTable(
  'friends',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    friendId: integer('friend_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('friends_pair_uidx').on(t.userId, t.friendId)]
);

export const friendRequests = pgTable(
  'friend_requests',
  {
    id: serial('id').primaryKey(),
    senderId: integer('sender_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    receiverId: integer('receiver_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'accepted' | 'declined'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('friend_req_pair_uidx').on(t.senderId, t.receiverId)]
);

export const rooms = pgTable(
  'rooms',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    hostUserId: integer('host_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    mode: text('mode').notNull().default('classic'), // 'classic' | 'quick' | 'team' | 'custom'
    maxPlayers: integer('max_players').notNull().default(4),
    isPrivate: boolean('is_private').notNull().default(true),
    passwordHash: text('password_hash'),
    allowSpectators: boolean('allow_spectators').notNull().default(true),
    allowBots: boolean('allow_bots').notNull().default(true),
    status: text('status').notNull().default('waiting'), // 'waiting' | 'playing' | 'finished' | 'closed'
    rulesJson: jsonb('rules_json').notNull(),
    activeMatchId: integer('active_match_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('rooms_status_idx').on(t.status)]
);

export const roomPlayers = pgTable(
  'room_players',
  {
    id: serial('id').primaryKey(),
    roomId: integer('room_id')
      .references(() => rooms.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    isBot: boolean('is_bot').notNull().default(false),
    botDifficulty: text('bot_difficulty'),
    displayName: text('display_name').notNull(),
    avatarId: text('avatar_id').notNull().default('crown'),
    color: text('color').notNull(),
    teamIndex: integer('team_index'),
    seatIndex: integer('seat_index').notNull(),
    isReady: boolean('is_ready').notNull().default(false),
    isConnected: boolean('is_connected').notNull().default(true),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('room_seat_uidx').on(t.roomId, t.seatIndex)]
);

export const matches = pgTable(
  'matches',
  {
    id: serial('id').primaryKey(),
    roomId: integer('room_id').references(() => rooms.id, { onDelete: 'set null' }),
    roomCode: text('room_code'),
    mode: text('mode').notNull().default('classic'),
    source: text('source').notNull().default('online'), // 'online' | 'local' | 'ai' | 'tournament'
    rulesJson: jsonb('rules_json').notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'finished' | 'abandoned'
    winnerUserId: integer('winner_user_id').references(() => users.id, { onDelete: 'set null' }),
    winnerColor: text('winner_color'),
    winnerTeam: integer('winner_team'),
    turnCount: integer('turn_count').notNull().default(0),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    stateSnapshotJson: jsonb('state_snapshot_json'),
    startedAt: timestamp('started_at').defaultNow().notNull(),
    endedAt: timestamp('ended_at'),
  },
  (t) => [index('matches_status_idx').on(t.status)]
);

export const matchPlayers = pgTable(
  'match_players',
  {
    id: serial('id').primaryKey(),
    matchId: integer('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    isBot: boolean('is_bot').notNull().default(false),
    botDifficulty: text('bot_difficulty'),
    displayName: text('display_name').notNull(),
    color: text('color').notNull(),
    teamIndex: integer('team_index'),
    seatIndex: integer('seat_index').notNull(),
    rank: integer('rank'),
    tokensHome: integer('tokens_home').notNull().default(0),
    capturesMade: integer('captures_made').notNull().default(0),
    timesCaptured: integer('times_captured').notNull().default(0),
    eloDelta: integer('elo_delta').notNull().default(0),
    xpEarned: integer('xp_earned').notNull().default(0),
    coinsEarned: integer('coins_earned').notNull().default(0),
  },
  (t) => [
    index('match_players_user_idx').on(t.userId),
    uniqueIndex('match_players_seat_uidx').on(t.matchId, t.seatIndex),
  ]
);

export const matchActions = pgTable(
  'match_actions',
  {
    id: serial('id').primaryKey(),
    matchId: integer('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    seq: integer('seq').notNull(),
    playerSeat: integer('player_seat').notNull(),
    actionType: text('action_type').notNull(),
    diceValue: integer('dice_value'),
    tokenIndex: integer('token_index'),
    fromProgress: integer('from_progress'),
    toProgress: integer('to_progress'),
    capturedSeat: integer('captured_seat'),
    capturedToken: integer('captured_token'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('match_actions_seq_uidx').on(t.matchId, t.seq)]
);

export const matchResults = pgTable('match_results', {
  id: serial('id').primaryKey(),
  matchId: integer('match_id')
    .notNull()
    .unique()
    .references(() => matches.id, { onDelete: 'cascade' }),
  summaryJson: jsonb('summary_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const achievements = pgTable('achievements', {
  id: text('id').primaryKey(),
  titleAr: text('title_ar').notNull(),
  titleEn: text('title_en').notNull(),
  descAr: text('desc_ar').notNull(),
  descEn: text('desc_en').notNull(),
  metricKey: text('metric_key').notNull(),
  targetValue: integer('target_value').notNull(),
  rewardXp: integer('reward_xp').notNull().default(100),
  rewardCoins: integer('reward_coins').notNull().default(50),
  iconKey: text('icon_key').notNull().default('trophy'),
});

export const userAchievements = pgTable(
  'user_achievements',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    achievementId: text('achievement_id')
      .references(() => achievements.id, { onDelete: 'cascade' })
      .notNull(),
    progress: integer('progress').notNull().default(0),
    unlockedAt: timestamp('unlocked_at'),
  },
  (t) => [uniqueIndex('user_ach_uidx').on(t.userId, t.achievementId)]
);

export const dailyChallenges = pgTable(
  'daily_challenges',
  {
    id: serial('id').primaryKey(),
    dayKey: text('day_key').notNull(), // YYYY-MM-DD
    challengeKey: text('challenge_key').notNull(),
    titleAr: text('title_ar').notNull(),
    titleEn: text('title_en').notNull(),
    descAr: text('desc_ar').notNull(),
    descEn: text('desc_en').notNull(),
    metricKey: text('metric_key').notNull(),
    targetValue: integer('target_value').notNull(),
    rewardXp: integer('reward_xp').notNull().default(120),
    rewardCoins: integer('reward_coins').notNull().default(75),
  },
  (t) => [uniqueIndex('daily_ch_uidx').on(t.dayKey, t.challengeKey)]
);

export const userDailyChallenges = pgTable(
  'user_daily_challenges',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    challengeId: integer('challenge_id')
      .references(() => dailyChallenges.id, { onDelete: 'cascade' })
      .notNull(),
    progress: integer('progress').notNull().default(0),
    completedAt: timestamp('completed_at'),
  },
  (t) => [uniqueIndex('user_daily_uidx').on(t.userId, t.challengeId)]
);

export const tournaments = pgTable(
  'tournaments',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    creatorUserId: integer('creator_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    maxParticipants: integer('max_participants').notNull().default(4), // 4 or 8
    format: text('format').notNull().default('knockout'), // 'knockout'
    mode: text('mode').notNull().default('classic'),
    rulesJson: jsonb('rules_json').notNull(),
    status: text('status').notNull().default('open'), // 'open' | 'active' | 'finished'
    currentRound: integer('current_round').notNull().default(0),
    winnerUserId: integer('winner_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    startedAt: timestamp('started_at'),
    endedAt: timestamp('ended_at'),
  },
  (t) => [index('tournaments_status_idx').on(t.status)]
);

export const tournamentParticipants = pgTable(
  'tournament_participants',
  {
    id: serial('id').primaryKey(),
    tournamentId: integer('tournament_id')
      .references(() => tournaments.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    seed: integer('seed').notNull().default(1),
    status: text('status').notNull().default('active'), // 'active' | 'eliminated' | 'winner'
    eliminatedRound: integer('eliminated_round'),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('tour_part_uidx').on(t.tournamentId, t.userId)]
);

export const tournamentMatches = pgTable(
  'tournament_matches',
  {
    id: serial('id').primaryKey(),
    tournamentId: integer('tournament_id')
      .references(() => tournaments.id, { onDelete: 'cascade' })
      .notNull(),
    round: integer('round').notNull(),
    slot: integer('slot').notNull(),
    player1UserId: integer('player1_user_id').references(() => users.id, { onDelete: 'set null' }),
    player2UserId: integer('player2_user_id').references(() => users.id, { onDelete: 'set null' }),
    roomCode: text('room_code'),
    matchId: integer('match_id').references(() => matches.id, { onDelete: 'set null' }),
    winnerUserId: integer('winner_user_id').references(() => users.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('pending'), // 'pending' | 'ready' | 'playing' | 'finished'
  },
  (t) => [uniqueIndex('tour_match_uidx').on(t.tournamentId, t.round, t.slot)]
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(),
    titleAr: text('title_ar').notNull(),
    titleEn: text('title_en').notNull(),
    messageAr: text('message_ar').notNull(),
    messageEn: text('message_en').notNull(),
    payloadJson: jsonb('payload_json'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('notifications_user_idx').on(t.userId)]
);

export const userCosmetics = pgTable(
  'user_cosmetics',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    itemKey: text('item_key').notNull(),
    category: text('category').notNull(), // 'board' | 'dice' | 'token' | 'frame' | 'avatar'
    unlockedAt: timestamp('unlocked_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('user_cosmetic_uidx').on(t.userId, t.itemKey)]
);

export const playerReports = pgTable('player_reports', {
  id: serial('id').primaryKey(),
  reporterUserId: integer('reporter_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  reportedUserId: integer('reported_user_id').references(() => users.id, { onDelete: 'set null' }),
  roomCode: text('room_code'),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
