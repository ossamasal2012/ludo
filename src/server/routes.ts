import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { and, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  achievements,
  dailyChallenges,
  friendRequests,
  friends,
  matchPlayers,
  matches,
  notifications,
  playerReports,
  playerStatistics,
  tournamentMatches,
  tournamentParticipants,
  tournaments,
  userAchievements,
  userCosmetics,
  userDailyChallenges,
  userProfiles,
  userSessions,
  userSettings,
  users,
} from '../db/schema.ts';
import {
  COSMETICS_CATALOG,
  DEFAULT_RULES_BY_MODE,
  type GameMode,
  type PlayerColor,
  type RuleSet,
} from '../game/types.ts';
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  createSessionForUser,
  ensureUserSubRecords,
  generatePublicCode,
  getFullUserBundle,
  hashPassword,
  hashSessionToken,
  optionalAuth,
  parseCookieHeader,
  requireAuth,
  setSessionCookie,
  uniqueUsername,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import { gameManager, serializeRoom } from './gameManager.ts';
import { ensureAchievementsSeeded, ensureTodayChallengesSeeded } from './seedCatalog.ts';
import { applyMatchOutcomeToUser } from './statsService.ts';

export const apiRouter = Router();

// Simple in-memory rate limit for auth/write endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkHttpRate(ip: string, key: string, max: number, windowMs: number): boolean {
  const k = `${ip}:${key}`;
  const now = Date.now();
  const entry = rateBuckets.get(k);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(k, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count += 1;
  return true;
}

const ruleSetSchema = z.object({
  mode: z.enum(['classic', 'quick', 'team', 'custom']).default('classic'),
  allowThreeSixesPenalty: z.boolean().default(true),
  bonusRollOnCapture: z.boolean().default(true),
  bonusRollOnHome: z.boolean().default(true),
  enableSafeSquares: z.boolean().default(true),
  safeStartSquares: z.boolean().default(true),
  stackingRule: z.enum(['allow', 'same_color_shield', 'block']).default('same_color_shield'),
  exactRollToFinish: z.boolean().default(true),
  turnTimerSeconds: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60)]).default(30),
  allowSpectators: z.boolean().default(true),
  disconnectPolicy: z.enum(['forfeit_on_timeout', 'auto_play_on_timeout']).default('auto_play_on_timeout'),
  disconnectGraceSeconds: z.number().int().min(15).max(180).default(60),
  quickStartOneOut: z.boolean().default(false),
  tokensPerPlayer: z.union([z.literal(2), z.literal(4)]).default(4),
  teamMode: z.boolean().default(false),
});

// ======================== AUTH ROUTES ========================

apiRouter.get('/auth/me', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.user ?? null });
});

apiRouter.post('/auth/guest', async (req: Request, res: Response) => {
  try {
    if (!checkHttpRate(req.ip ?? 'unknown', 'guest', 15, 60_000)) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const parsed = z.object({ displayName: z.string().trim().min(2).max(28).optional() }).safeParse(req.body ?? {});
    const suffix = crypto.randomInt(1000, 9999);
    const displayName = parsed.success && parsed.data.displayName ? parsed.data.displayName : `Guest_${suffix}`;
    const username = await uniqueUsername(`guest_${suffix}`);
    const [inserted] = await db
      .insert(users)
      .values({
        uid: `guest:${crypto.randomUUID()}`,
        publicCode: generatePublicCode(),
        username,
        email: null,
        isGuest: true,
        authProvider: 'guest',
      })
      .returning();

    await ensureUserSubRecords(inserted.id, displayName);
    const token = await createSessionForUser(inserted.id);
    setSessionCookie(res, token);
    const bundle = await getFullUserBundle(inserted.id);
    res.json({ user: bundle });
  } catch (err) {
    console.error('Guest sign-in error:', err);
    res.status(500).json({ error: 'Failed to create guest session.' });
  }
});

apiRouter.post('/auth/register', async (req: Request, res: Response) => {
  try {
    if (!checkHttpRate(req.ip ?? 'unknown', 'register', 10, 60_000)) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const schema = z.object({
      email: z.string().trim().email().max(120),
      password: z.string().min(6).max(100),
      displayName: z.string().trim().min(2).max(28),
      username: z.string().trim().min(3).max(20).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid registration details.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const [existingEmail] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existingEmail) {
      res.status(409).json({ error: 'Email is already registered.' });
      return;
    }
    const username = await uniqueUsername(parsed.data.username ?? parsed.data.displayName);
    const [inserted] = await db
      .insert(users)
      .values({
        uid: `email:${crypto.randomUUID()}`,
        publicCode: generatePublicCode(),
        username,
        email,
        passwordHash: hashPassword(parsed.data.password),
        isGuest: false,
        authProvider: 'email',
      })
      .returning();

    await ensureUserSubRecords(inserted.id, parsed.data.displayName);
    const token = await createSessionForUser(inserted.id);
    setSessionCookie(res, token);
    const bundle = await getFullUserBundle(inserted.id);
    res.status(201).json({ user: bundle });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed.' });
  }
});

apiRouter.post('/auth/login', async (req: Request, res: Response) => {
  try {
    if (!checkHttpRate(req.ip ?? 'unknown', 'login', 15, 60_000)) {
      res.status(429).json({ error: 'Too many login attempts.' });
      return;
    }
    const parsed = z
      .object({
        email: z.string().trim().email(),
        password: z.string().min(1),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid credentials.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!row || !row.passwordHash || !verifyPassword(parsed.data.password, row.passwordHash)) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }
    const token = await createSessionForUser(row.id);
    setSessionCookie(res, token);
    const bundle = await getFullUserBundle(row.id);
    res.json({ user: bundle });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed.' });
  }
});

apiRouter.post('/auth/firebase', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.user });
});

apiRouter.post('/auth/upgrade', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    if (!user.isGuest) {
      res.status(400).json({ error: 'Account is already permanent.' });
      return;
    }
    const parsed = z
      .object({
        email: z.string().trim().email(),
        password: z.string().min(6).max(100),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password (min 6 chars) required.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const [dup] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (dup && dup.id !== user.id) {
      res.status(409).json({ error: 'Email already in use.' });
      return;
    }
    await db
      .update(users)
      .set({
        email,
        passwordHash: hashPassword(parsed.data.password),
        isGuest: false,
        authProvider: 'email',
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));
    const bundle = await getFullUserBundle(user.id);
    res.json({ user: bundle });
  } catch (err) {
    console.error('Account upgrade error:', err);
    res.status(500).json({ error: 'Failed to upgrade account.' });
  }
});

apiRouter.post('/auth/logout', async (req: Request, res: Response) => {
  try {
    const cookieToken = parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME);
    if (cookieToken) {
      await db.delete(userSessions).where(eq(userSessions.tokenHash, hashSessionToken(cookieToken)));
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Logout failed.' });
  }
});

apiRouter.delete('/auth/account', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await gameManager.cleanupUserOnDelete(req.user!.id);
    await db.delete(users).where(eq(users.id, req.user!.id));
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete account error:', err);
    res.status(500).json({ error: 'Failed to delete account.' });
  }
});

// ======================== PROFILE, SETTINGS & COSMETICS ========================

apiRouter.patch('/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        displayName: z.string().trim().min(2).max(28).optional(),
        bio: z.string().trim().max(160).optional(),
        privacyShowLastSeen: z.boolean().optional(),
        privacyAllowInvites: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update.' });
      return;
    }
    await db
      .update(userProfiles)
      .set(parsed.data)
      .where(eq(userProfiles.userId, req.user!.id));
    res.json({ user: await getFullUserBundle(req.user!.id) });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

apiRouter.patch('/settings', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        language: z.enum(['ar', 'en']).optional(),
        theme: z.enum(['light', 'dark']).optional(),
        soundEnabled: z.boolean().optional(),
        soundVolume: z.number().int().min(0).max(100).optional(),
        animationsEnabled: z.boolean().optional(),
        notificationsEnabled: z.boolean().optional(),
        friendOnlineAlerts: z.boolean().optional(),
        preferredColor: z.enum(['red', 'green', 'yellow', 'blue']).optional(),
        defaultTurnTimer: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60)]).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings update.' });
      return;
    }
    await db
      .update(userSettings)
      .set(parsed.data)
      .where(eq(userSettings.userId, req.user!.id));
    res.json({ user: await getFullUserBundle(req.user!.id) });
  } catch (err) {
    console.error('Settings update error:', err);
    res.status(500).json({ error: 'Failed to save settings.' });
  }
});

apiRouter.post('/cosmetics/buy', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = z.object({ itemKey: z.string() }).safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid item.' });
    const item = COSMETICS_CATALOG.find((c) => c.key === parsed.data.itemKey);
    if (!item) return void res.status(404).json({ error: 'Cosmetic item not found.' });

    const user = req.user!;
    if (item.isDefault || user.unlockedCosmetics.includes(item.key)) {
      res.json({ user });
      return;
    }
    if (user.profile.coinBalance < item.price) {
      res.status(400).json({ error: 'Insufficient coins.' });
      return;
    }
    await db.insert(userCosmetics).values({ userId: user.id, itemKey: item.key, category: item.category }).onConflictDoNothing();
    await db
      .update(userProfiles)
      .set({ coinBalance: user.profile.coinBalance - item.price })
      .where(eq(userProfiles.userId, user.id));
    res.json({ user: await getFullUserBundle(user.id) });
  } catch (err) {
    console.error('Buy cosmetic error:', err);
    res.status(500).json({ error: 'Failed to unlock item.' });
  }
});

apiRouter.post('/cosmetics/equip', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = z.object({ itemKey: z.string() }).safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid item.' });
    const item = COSMETICS_CATALOG.find((c) => c.key === parsed.data.itemKey);
    if (!item) return void res.status(404).json({ error: 'Item not found.' });

    const user = req.user!;
    if (!item.isDefault && !user.unlockedCosmetics.includes(item.key)) {
      res.status(403).json({ error: 'Unlock this item first.' });
      return;
    }

    const patch =
      item.category === 'board'
        ? { boardTheme: item.key }
        : item.category === 'dice'
          ? { diceSkin: item.key }
          : item.category === 'token'
            ? { tokenStyle: item.key }
            : item.category === 'frame'
              ? { frameId: item.key }
              : { avatarId: item.key };

    await db.update(userProfiles).set(patch).where(eq(userProfiles.userId, user.id));
    res.json({ user: await getFullUserBundle(user.id) });
  } catch (err) {
    console.error('Equip cosmetic error:', err);
    res.status(500).json({ error: 'Failed to equip item.' });
  }
});

// ======================== LOBBY REAL SUMMARY ========================

apiRouter.get('/lobby/summary', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await ensureAchievementsSeeded();
    const dayKey = await ensureTodayChallengesSeeded();
    const user = req.user ?? null;

    const onlineCount = gameManager.getOnlineCount();
    const publicRooms = gameManager.getPublicWaitingRooms();
    const spectatableMatches = gameManager.getSpectatableMatches();

    const openTournaments = await db
      .select()
      .from(tournaments)
      .where(inArray(tournaments.status, ['open', 'active']))
      .orderBy(desc(tournaments.createdAt))
      .limit(5);

    const tournamentRows = await Promise.all(
      openTournaments.map(async (t) => {
        const parts = await db
          .select({ id: tournamentParticipants.id })
          .from(tournamentParticipants)
          .where(eq(tournamentParticipants.tournamentId, t.id));
        return { ...t, participantCount: parts.length };
      })
    );

    const todaysCh = await db.select().from(dailyChallenges).where(eq(dailyChallenges.dayKey, dayKey));
    const allAchs = await db.select().from(achievements);

    let userChProgress: Record<number, { progress: number; completedAt: string | null }> = {};
    let userAchProgress: Record<string, { progress: number; unlockedAt: string | null }> = {};
    let recentMatches: unknown[] = [];
    let onlineFriends: unknown[] = [];
    let unreadNotifications = 0;

    if (user) {
      const chRows = await db.select().from(userDailyChallenges).where(eq(userDailyChallenges.userId, user.id));
      for (const r of chRows) {
        userChProgress[r.challengeId] = {
          progress: r.progress,
          completedAt: r.completedAt ? r.completedAt.toISOString() : null,
        };
      }
      const achRows = await db.select().from(userAchievements).where(eq(userAchievements.userId, user.id));
      for (const r of achRows) {
        userAchProgress[r.achievementId] = {
          progress: r.progress,
          unlockedAt: r.unlockedAt ? r.unlockedAt.toISOString() : null,
        };
      }

      // Recent matches for this user
      const mpRows = await db
        .select({
          matchId: matchPlayers.matchId,
          color: matchPlayers.color,
          rank: matchPlayers.rank,
          tokensHome: matchPlayers.tokensHome,
          capturesMade: matchPlayers.capturesMade,
          eloDelta: matchPlayers.eloDelta,
          mode: matches.mode,
          source: matches.source,
          durationSeconds: matches.durationSeconds,
          endedAt: matches.endedAt,
        })
        .from(matchPlayers)
        .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
        .where(and(eq(matchPlayers.userId, user.id), eq(matches.status, 'finished')))
        .orderBy(desc(matches.endedAt))
        .limit(5);
      recentMatches = mpRows;

      // Online friends
      const fRows = await db.select({ friendId: friends.friendId }).from(friends).where(eq(friends.userId, user.id));
      const fIds = fRows.map((f) => f.friendId);
      if (fIds.length > 0) {
        const fUsers = await db
          .select({
            id: users.id,
            publicCode: users.publicCode,
            username: users.username,
            displayName: userProfiles.displayName,
            avatarId: userProfiles.avatarId,
            lastSeenAt: userProfiles.lastSeenAt,
            privacyShowLastSeen: userProfiles.privacyShowLastSeen,
          })
          .from(users)
          .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
          .where(inArray(users.id, fIds));
        onlineFriends = fUsers
          .filter((fu) => gameManager.isUserOnline(fu.id))
          .map((fu) => ({ ...fu, isOnline: true }));
      }

      const notifRows = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(and(eq(notifications.userId, user.id), eq(notifications.isRead, false)));
      unreadNotifications = notifRows.length;
    }

    res.json({
      onlineCount,
      onlineFriends,
      publicRooms,
      spectatableMatches,
      tournaments: tournamentRows,
      recentMatches,
      dailyChallenges: todaysCh.map((c) => ({
        ...c,
        progress: userChProgress[c.id]?.progress ?? 0,
        completedAt: userChProgress[c.id]?.completedAt ?? null,
      })),
      achievements: allAchs.map((a) => ({
        ...a,
        progress: userAchProgress[a.id]?.progress ?? 0,
        unlockedAt: userAchProgress[a.id]?.unlockedAt ?? null,
      })),
      unreadNotifications,
    });
  } catch (err) {
    console.error('Lobby summary error:', err);
    res.status(500).json({ error: 'Failed to load lobby summary.' });
  }
});

// ======================== ROOMS ========================

apiRouter.post('/rooms', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(48),
      mode: z.enum(['classic', 'quick', 'team', 'custom']).default('classic'),
      maxPlayers: z.number().int().min(2).max(4).default(4),
      hostColor: z.enum(['red', 'green', 'yellow', 'blue']).default('red'),
      isPrivate: z.boolean().default(true),
      password: z.string().max(32).optional(),
      allowSpectators: z.boolean().default(true),
      allowBots: z.boolean().default(true),
      rules: ruleSetSchema.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid room configuration.' });

    const mode = parsed.data.mode as GameMode;
    const rules: RuleSet = parsed.data.rules ? { ...DEFAULT_RULES_BY_MODE[mode], ...parsed.data.rules, mode } : { ...DEFAULT_RULES_BY_MODE[mode] };
    const room = await gameManager.createRoom(req.user!, {
      name: parsed.data.name,
      mode,
      maxPlayers: parsed.data.maxPlayers,
      hostColor: parsed.data.hostColor as PlayerColor,
      isPrivate: parsed.data.isPrivate,
      password: parsed.data.password,
      allowSpectators: parsed.data.allowSpectators,
      allowBots: parsed.data.allowBots,
      rules,
    });
    res.status(201).json({ room: serializeRoom(room) });
  } catch (err) {
    console.error('Create room error:', err);
    res.status(500).json({ error: 'Failed to create room.' });
  }
});

apiRouter.get('/rooms/public', (_req: Request, res: Response) => {
  res.json({ rooms: gameManager.getPublicWaitingRooms() });
});

apiRouter.get('/rooms/by-code/:code', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const code = String(req.params.code ?? '').trim().toUpperCase();
    const room = await gameManager.ensureRoomLoaded(code);
    if (!room || room.status === 'closed') {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    res.json({ room: serializeRoom(room) });
  } catch (err) {
    console.error('Get room error:', err);
    res.status(500).json({ error: 'Failed to fetch room.' });
  }
});

// ======================== FRIENDS ========================

apiRouter.get('/friends', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.user!.id;
    const friendLinks = await db.select({ friendId: friends.friendId }).from(friends).where(eq(friends.userId, uid));
    const friendIds = friendLinks.map((f) => f.friendId);

    const friendsList =
      friendIds.length === 0
        ? []
        : (
            await db
              .select({
                id: users.id,
                publicCode: users.publicCode,
                username: users.username,
                displayName: userProfiles.displayName,
                avatarId: userProfiles.avatarId,
                frameId: userProfiles.frameId,
                level: userProfiles.level,
                lastSeenAt: userProfiles.lastSeenAt,
                privacyShowLastSeen: userProfiles.privacyShowLastSeen,
                eloRating: playerStatistics.eloRating,
              })
              .from(users)
              .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
              .innerJoin(playerStatistics, eq(users.id, playerStatistics.userId))
              .where(inArray(users.id, friendIds))
          ).map((f) => ({
            ...f,
            isOnline: gameManager.isUserOnline(f.id),
            lastSeenAt: f.privacyShowLastSeen ? f.lastSeenAt.toISOString() : null,
          }));

    const incoming = await db
      .select({
        id: friendRequests.id,
        senderId: friendRequests.senderId,
        createdAt: friendRequests.createdAt,
        displayName: userProfiles.displayName,
        username: users.username,
        publicCode: users.publicCode,
        avatarId: userProfiles.avatarId,
      })
      .from(friendRequests)
      .innerJoin(users, eq(friendRequests.senderId, users.id))
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(and(eq(friendRequests.receiverId, uid), eq(friendRequests.status, 'pending')));

    const outgoing = await db
      .select({
        id: friendRequests.id,
        receiverId: friendRequests.receiverId,
        createdAt: friendRequests.createdAt,
        displayName: userProfiles.displayName,
        username: users.username,
        publicCode: users.publicCode,
      })
      .from(friendRequests)
      .innerJoin(users, eq(friendRequests.receiverId, users.id))
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .where(and(eq(friendRequests.senderId, uid), eq(friendRequests.status, 'pending')));

    res.json({ friends: friendsList, incoming, outgoing });
  } catch (err) {
    console.error('Friends fetch error:', err);
    res.status(500).json({ error: 'Failed to load friends.' });
  }
});

apiRouter.get('/friends/search', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) return void res.json({ users: [] });
    const rows = await db
      .select({
        id: users.id,
        publicCode: users.publicCode,
        username: users.username,
        displayName: userProfiles.displayName,
        avatarId: userProfiles.avatarId,
        level: userProfiles.level,
        eloRating: playerStatistics.eloRating,
      })
      .from(users)
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .innerJoin(playerStatistics, eq(users.id, playerStatistics.userId))
      .where(or(ilike(users.username, `%${q}%`), ilike(users.publicCode, `%${q}%`), ilike(userProfiles.displayName, `%${q}%`)))
      .limit(12);
    res.json({ users: rows.filter((r) => r.id !== req.user!.id) });
  } catch (err) {
    console.error('Friends search error:', err);
    res.status(500).json({ error: 'Search failed.' });
  }
});

apiRouter.post('/friends/request', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = z.object({ receiverId: z.number().int().positive() }).safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid user ID.' });
    const senderId = req.user!.id;
    const receiverId = parsed.data.receiverId;
    if (senderId === receiverId) return void res.status(400).json({ error: 'Cannot add yourself.' });

    const [already] = await db
      .select({ id: friends.id })
      .from(friends)
      .where(and(eq(friends.userId, senderId), eq(friends.friendId, receiverId)))
      .limit(1);
    if (already) return void res.status(409).json({ error: 'Already friends.' });

    await db
      .insert(friendRequests)
      .values({ senderId, receiverId, status: 'pending' })
      .onConflictDoUpdate({
        target: [friendRequests.senderId, friendRequests.receiverId],
        set: { status: 'pending', updatedAt: new Date() },
      });

    await db.insert(notifications).values({
      userId: receiverId,
      type: 'friend_request',
      titleAr: 'طلب صداقة جديد',
      titleEn: 'New Friend Request',
      messageAr: `${req.user!.profile.displayName} أرسل إليك طلب صداقة.`,
      messageEn: `${req.user!.profile.displayName} sent you a friend request.`,
      payloadJson: { senderId },
    });
    gameManager.emitToUser(receiverId, 'notification:new', { type: 'friend_request' });

    res.json({ ok: true });
  } catch (err) {
    console.error('Friend request error:', err);
    res.status(500).json({ error: 'Failed to send request.' });
  }
});

apiRouter.post('/friends/respond', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = z.object({ requestId: z.number().int().positive(), action: z.enum(['accept', 'decline']) }).safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid response.' });

    const [reqRow] = await db
      .select()
      .from(friendRequests)
      .where(and(eq(friendRequests.id, parsed.data.requestId), eq(friendRequests.receiverId, req.user!.id)))
      .limit(1);
    if (!reqRow) return void res.status(404).json({ error: 'Request not found.' });

    if (parsed.data.action === 'accept') {
      await db.update(friendRequests).set({ status: 'accepted', updatedAt: new Date() }).where(eq(friendRequests.id, reqRow.id));
      await db.insert(friends).values({ userId: reqRow.senderId, friendId: reqRow.receiverId }).onConflictDoNothing();
      await db.insert(friends).values({ userId: reqRow.receiverId, friendId: reqRow.senderId }).onConflictDoNothing();
      await db.insert(notifications).values({
        userId: reqRow.senderId,
        type: 'friend_accepted',
        titleAr: 'تم قبول طلب الصداقة',
        titleEn: 'Friend Request Accepted',
        messageAr: `${req.user!.profile.displayName} قبل طلب صداقتك.`,
        messageEn: `${req.user!.profile.displayName} accepted your friend request.`,
        payloadJson: { friendId: req.user!.id },
      });
      gameManager.emitToUser(reqRow.senderId, 'notification:new', { type: 'friend_accepted' });
    } else {
      await db.update(friendRequests).set({ status: 'declined', updatedAt: new Date() }).where(eq(friendRequests.id, reqRow.id));
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Friend respond error:', err);
    res.status(500).json({ error: 'Failed to respond.' });
  }
});

apiRouter.delete('/friends/:friendId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const friendId = Number(req.params.friendId);
    if (!Number.isInteger(friendId) || friendId <= 0) return void res.status(400).json({ error: 'Invalid friendId.' });
    await db.delete(friends).where(and(eq(friends.userId, req.user!.id), eq(friends.friendId, friendId)));
    await db.delete(friends).where(and(eq(friends.userId, friendId), eq(friends.friendId, req.user!.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete friend error:', err);
    res.status(500).json({ error: 'Failed to remove friend.' });
  }
});

apiRouter.post('/friends/invite', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = z.object({ friendId: z.number().int().positive(), roomCode: z.string().min(4).max(12) }).safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid invite.' });
    const code = parsed.data.roomCode.toUpperCase();
    await db.insert(notifications).values({
      userId: parsed.data.friendId,
      type: 'room_invite',
      titleAr: 'دعوة إلى غرفة LUDO',
      titleEn: 'LUDO Room Invitation',
      messageAr: `${req.user!.profile.displayName} يدعوك للانضمام إلى الغرفة ${code}.`,
      messageEn: `${req.user!.profile.displayName} invited you to join room ${code}.`,
      payloadJson: { roomCode: code },
    });
    gameManager.emitToUser(parsed.data.friendId, 'room:invite', {
      roomCode: code,
      fromName: req.user!.profile.displayName,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Friend invite error:', err);
    res.status(500).json({ error: 'Failed to send invite.' });
  }
});

// ======================== LEADERBOARD & HISTORY ========================

apiRouter.get('/leaderboard', async (req: Request, res: Response) => {
  try {
    const scope = String(req.query.scope ?? 'global');
    const orderCol =
      scope === 'weekly'
        ? desc(playerStatistics.weeklyPoints)
        : scope === 'monthly'
          ? desc(playerStatistics.monthlyPoints)
          : desc(playerStatistics.eloRating);

    const rows = await db
      .select({
        userId: users.id,
        publicCode: users.publicCode,
        username: users.username,
        displayName: userProfiles.displayName,
        avatarId: userProfiles.avatarId,
        frameId: userProfiles.frameId,
        level: userProfiles.level,
        eloRating: playerStatistics.eloRating,
        weeklyPoints: playerStatistics.weeklyPoints,
        monthlyPoints: playerStatistics.monthlyPoints,
        gamesPlayed: playerStatistics.gamesPlayed,
        wins: playerStatistics.wins,
        losses: playerStatistics.losses,
        bestStreak: playerStatistics.bestStreak,
      })
      .from(playerStatistics)
      .innerJoin(users, eq(playerStatistics.userId, users.id))
      .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
      .orderBy(orderCol)
      .limit(50);

    res.json({
      scope,
      entries: rows.map((r, i) => ({
        rank: i + 1,
        ...r,
        winRate: r.gamesPlayed > 0 ? Math.round((r.wins / r.gamesPlayed) * 100) : 0,
      })),
    });
  } catch (err) {
    console.error('Leaderboard error:', err);
    res.status(500).json({ error: 'Failed to load leaderboard.' });
  }
});

apiRouter.get('/matches/history', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        matchId: matchPlayers.matchId,
        color: matchPlayers.color,
        rank: matchPlayers.rank,
        tokensHome: matchPlayers.tokensHome,
        capturesMade: matchPlayers.capturesMade,
        timesCaptured: matchPlayers.timesCaptured,
        eloDelta: matchPlayers.eloDelta,
        xpEarned: matchPlayers.xpEarned,
        coinsEarned: matchPlayers.coinsEarned,
        mode: matches.mode,
        source: matches.source,
        durationSeconds: matches.durationSeconds,
        turnCount: matches.turnCount,
        endedAt: matches.endedAt,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .where(and(eq(matchPlayers.userId, req.user!.id), eq(matches.status, 'finished')))
      .orderBy(desc(matches.endedAt))
      .limit(30);
    res.json({ matches: rows });
  } catch (err) {
    console.error('History error:', err);
    res.status(500).json({ error: 'Failed to load history.' });
  }
});

apiRouter.post('/matches/record-local', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        mode: z.enum(['classic', 'quick', 'team', 'custom']),
        source: z.enum(['ai', 'local']),
        won: z.boolean(),
        tokensHome: z.number().int().min(0).max(4),
        capturesMade: z.number().int().min(0).max(100),
        timesCaptured: z.number().int().min(0).max(100),
        durationSeconds: z.number().int().min(1).max(14400),
        turnCount: z.number().int().min(1).max(5000),
        color: z.enum(['red', 'green', 'yellow', 'blue']),
        rank: z.number().int().min(1).max(4),
        beatHardOrExpertBot: z.boolean().default(false),
        beatExpertBot: z.boolean().default(false),
        players: z.array(
          z.object({
            displayName: z.string().max(40),
            color: z.enum(['red', 'green', 'yellow', 'blue']),
            isBot: z.boolean(),
            botDifficulty: z.string().nullable().optional(),
            rank: z.number().int().min(1).max(4),
            tokensHome: z.number().int().min(0).max(4),
            capturesMade: z.number().int().min(0).max(100),
          })
        ),
      })
      .safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid match record.' });

    const d = parsed.data;
    const [mRow] = await db
      .insert(matches)
      .values({
        mode: d.mode,
        source: d.source,
        rulesJson: DEFAULT_RULES_BY_MODE[d.mode],
        status: 'finished',
        winnerUserId: d.won ? req.user!.id : null,
        winnerColor: d.players.find((p) => p.rank === 1)?.color ?? d.color,
        turnCount: d.turnCount,
        durationSeconds: d.durationSeconds,
        endedAt: new Date(),
      })
      .returning();

    const xpEarned = d.source === 'ai' ? (d.won ? (d.beatExpertBot ? 160 : 90) : 30) : 40;
    const coinsEarned = d.source === 'ai' ? (d.won ? (d.beatExpertBot ? 85 : 45) : 15) : 20;

    for (let i = 0; i < d.players.length; i++) {
      const p = d.players[i];
      await db.insert(matchPlayers).values({
        matchId: mRow.id,
        userId: i === 0 ? req.user!.id : null,
        isBot: p.isBot,
        botDifficulty: p.botDifficulty ?? null,
        displayName: p.displayName,
        color: p.color,
        seatIndex: i,
        rank: p.rank,
        tokensHome: p.tokensHome,
        capturesMade: p.capturesMade,
        timesCaptured: i === 0 ? d.timesCaptured : 0,
        eloDelta: 0,
        xpEarned: i === 0 ? xpEarned : 0,
        coinsEarned: i === 0 ? coinsEarned : 0,
      });
    }

    const result = await applyMatchOutcomeToUser({
      userId: req.user!.id,
      won: d.won,
      tokensHome: d.tokensHome,
      capturesMade: d.capturesMade,
      timesCaptured: d.timesCaptured,
      durationSeconds: d.durationSeconds,
      isOnline: false,
      beatHardOrExpertBot: d.beatHardOrExpertBot,
      beatExpertBot: d.beatExpertBot,
      eloDelta: 0,
      xpEarned,
      coinsEarned,
    });

    res.json({
      ok: true,
      matchId: mRow.id,
      xpEarned,
      coinsEarned,
      unlockedAchievements: result.unlockedAchievements,
      completedChallenges: result.completedChallenges,
      user: await getFullUserBundle(req.user!.id),
    });
  } catch (err) {
    console.error('Record local match error:', err);
    res.status(500).json({ error: 'Failed to save match.' });
  }
});

// ======================== TOURNAMENTS ========================

apiRouter.get('/tournaments', async (_req: Request, res: Response) => {
  try {
    const list = await db.select().from(tournaments).orderBy(desc(tournaments.createdAt)).limit(25);
    const enriched = await Promise.all(
      list.map(async (t) => {
        const parts = await db
          .select({
            id: tournamentParticipants.id,
            userId: tournamentParticipants.userId,
            status: tournamentParticipants.status,
            displayName: userProfiles.displayName,
            avatarId: userProfiles.avatarId,
          })
          .from(tournamentParticipants)
          .innerJoin(userProfiles, eq(tournamentParticipants.userId, userProfiles.userId))
          .where(eq(tournamentParticipants.tournamentId, t.id));
        const tMatches = await db.select().from(tournamentMatches).where(eq(tournamentMatches.tournamentId, t.id));
        return { ...t, participants: parts, matches: tMatches };
      })
    );
    res.json({ tournaments: enriched });
  } catch (err) {
    console.error('Tournaments list error:', err);
    res.status(500).json({ error: 'Failed to load tournaments.' });
  }
});

apiRouter.post('/tournaments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        name: z.string().trim().min(3).max(50),
        maxParticipants: z.union([z.literal(4), z.literal(8)]).default(4),
        mode: z.enum(['classic', 'quick']).default('classic'),
      })
      .safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid tournament options.' });

    const code = `TR-${crypto.randomInt(1000, 9999)}`;
    const [tRow] = await db
      .insert(tournaments)
      .values({
        code,
        name: parsed.data.name,
        creatorUserId: req.user!.id,
        maxParticipants: parsed.data.maxParticipants,
        format: 'knockout',
        mode: parsed.data.mode,
        rulesJson: DEFAULT_RULES_BY_MODE[parsed.data.mode],
        status: 'open',
      })
      .returning();

    await db.insert(tournamentParticipants).values({
      tournamentId: tRow.id,
      userId: req.user!.id,
      seed: 1,
      status: 'active',
    });

    res.status(201).json({ tournament: tRow });
  } catch (err) {
    console.error('Create tournament error:', err);
    res.status(500).json({ error: 'Failed to create tournament.' });
  }
});

apiRouter.post('/tournaments/:id/join', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [tRow] = await db.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
    if (!tRow || tRow.status !== 'open') return void res.status(400).json({ error: 'Tournament not open.' });

    const parts = await db.select().from(tournamentParticipants).where(eq(tournamentParticipants.tournamentId, id));
    if (parts.some((p) => p.userId === req.user!.id)) return void res.json({ ok: true });
    if (parts.length >= tRow.maxParticipants) return void res.status(400).json({ error: 'Tournament is full.' });

    await db.insert(tournamentParticipants).values({
      tournamentId: id,
      userId: req.user!.id,
      seed: parts.length + 1,
      status: 'active',
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Join tournament error:', err);
    res.status(500).json({ error: 'Failed to join tournament.' });
  }
});

apiRouter.post('/tournaments/:id/start', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [tRow] = await db.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
    if (!tRow || tRow.status !== 'open') return void res.status(400).json({ error: 'Tournament already started.' });
    if (tRow.creatorUserId !== req.user!.id) return void res.status(403).json({ error: 'Creator only.' });

    const parts = await db.select().from(tournamentParticipants).where(eq(tournamentParticipants.tournamentId, id));
    if (parts.length < 2) return void res.status(400).json({ error: 'Need at least 2 participants.' });

    // Build knockout bracket slots
    const bracketSize = parts.length <= 2 ? 2 : parts.length <= 4 ? 4 : 8;
    const round1Matches = bracketSize / 2;
    const totalRounds = Math.log2(bracketSize);

    for (let slot = 0; slot < round1Matches; slot++) {
      const p1 = parts[slot * 2]?.userId ?? null;
      const p2 = parts[slot * 2 + 1]?.userId ?? null;
      await db.insert(tournamentMatches).values({
        tournamentId: id,
        round: 1,
        slot,
        player1UserId: p1,
        player2UserId: p2,
        status: p1 && p2 ? 'ready' : 'pending',
      });
    }
    for (let r = 2; r <= totalRounds; r++) {
      const slots = bracketSize / Math.pow(2, r);
      for (let slot = 0; slot < slots; slot++) {
        await db.insert(tournamentMatches).values({
          tournamentId: id,
          round: r,
          slot,
          status: 'pending',
        });
      }
    }

    await db
      .update(tournaments)
      .set({ status: 'active', currentRound: 1, startedAt: new Date() })
      .where(eq(tournaments.id, id));

    for (const p of parts) {
      await db.insert(notifications).values({
        userId: p.userId,
        type: 'tournament',
        titleAr: `بدأت بطولة ${tRow.name}`,
        titleEn: `Tournament Started: ${tRow.name}`,
        messageAr: 'تم إنشاء جدول المواجهات. افتح صفحة البطولات لبدء مباراتك.',
        messageEn: 'The bracket is live. Open Tournaments to launch your match.',
        payloadJson: { tournamentId: id },
      });
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Start tournament error:', err);
    res.status(500).json({ error: 'Failed to start tournament.' });
  }
});

apiRouter.post('/tournaments/:id/match/:tmId/launch', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const tmId = Number(req.params.tmId);
    const [tm] = await db
      .select()
      .from(tournamentMatches)
      .where(and(eq(tournamentMatches.id, tmId), eq(tournamentMatches.tournamentId, id)))
      .limit(1);
    if (!tm) return void res.status(404).json({ error: 'Match slot not found.' });
    if (tm.player1UserId !== req.user!.id && tm.player2UserId !== req.user!.id) {
      return void res.status(403).json({ error: 'You are not in this bracket match.' });
    }
    if (tm.roomCode) {
      return void res.json({ roomCode: tm.roomCode });
    }
    const [tRow] = await db.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
    if (!tRow) return void res.status(404).json({ error: 'Tournament not found.' });

    const room = await gameManager.createRoom(req.user!, {
      name: `${tRow.name} R${tm.round}`,
      mode: tRow.mode as GameMode,
      maxPlayers: 2,
      hostColor: 'red',
      isPrivate: true,
      allowSpectators: true,
      allowBots: false,
      rules: tRow.rulesJson as RuleSet,
      tournamentMatchId: tm.id,
    });
    await db
      .update(tournamentMatches)
      .set({ roomCode: room.code, status: 'playing' })
      .where(eq(tournamentMatches.id, tm.id));

    const oppId = tm.player1UserId === req.user!.id ? tm.player2UserId : tm.player1UserId;
    if (oppId) {
      await db.insert(notifications).values({
        userId: oppId,
        type: 'room_invite',
        titleAr: 'مباراتك في البطولة جاهزة',
        titleEn: 'Your Tournament Match Is Ready',
        messageAr: `انضم الآن إلى الغرفة ${room.code}.`,
        messageEn: `Join room ${room.code} to play your bracket match.`,
        payloadJson: { roomCode: room.code },
      });
      gameManager.emitToUser(oppId, 'room:invite', { roomCode: room.code, fromName: tRow.name });
    }

    res.json({ roomCode: room.code });
  } catch (err) {
    console.error('Launch tournament match error:', err);
    res.status(500).json({ error: 'Failed to launch tournament match.' });
  }
});

// ======================== NOTIFICATIONS & REPORTS ========================

apiRouter.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.user!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(30);
    res.json({ notifications: rows });
  } catch (err) {
    console.error('Notifications error:', err);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

apiRouter.post('/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, req.user!.id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark read error:', err);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

apiRouter.post('/reports', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        reportedUserId: z.number().int().positive().nullable().optional(),
        roomCode: z.string().max(12).nullable().optional(),
        reason: z.string().trim().min(2).max(60),
        details: z.string().trim().max(300).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid report payload.' });
    await db.insert(playerReports).values({
      reporterUserId: req.user!.id,
      reportedUserId: parsed.data.reportedUserId ?? null,
      roomCode: parsed.data.roomCode ?? null,
      reason: parsed.data.reason,
      details: parsed.data.details ?? '',
    });
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('Report error:', err);
    res.status(500).json({ error: 'Failed to submit report.' });
  }
});
