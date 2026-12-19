import crypto from 'node:crypto';
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { eq, gt, and } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  playerStatistics,
  userCosmetics,
  userProfiles,
  userSessions,
  userSettings,
  users,
} from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

export const SESSION_COOKIE_NAME = 'ludo_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export interface AuthUserBundle {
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
    preferredColor: 'red' | 'green' | 'yellow' | 'blue';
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

export interface AuthenticatedRequest extends Request {
  user?: AuthUserBundle;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generatePublicCode(): string {
  const num = crypto.randomInt(100000, 999999);
  return `LD-${num}`;
}

export function sanitizeUsernameBase(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 18);
  return cleaned.length >= 3 ? cleaned : `player_${crypto.randomInt(100, 999)}`;
}

export function setSessionCookie(res: Response, token: string): void {
  const options: CookieOptions = {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: SESSION_TTL_MS,
    path: '/',
  };
  res.cookie(SESSION_COOKIE_NAME, token, options);
}

export function clearSessionCookie(res: Response): void {
  const options: CookieOptions = {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  };
  res.clearCookie(SESSION_COOKIE_NAME, options);
}

export async function createSessionForUser(userId: number): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(userSessions).values({ userId, tokenHash, expiresAt });
  return rawToken;
}

export async function ensureUserSubRecords(userId: number, displayName: string): Promise<void> {
  await db
    .insert(userProfiles)
    .values({
      userId,
      displayName: displayName.slice(0, 32) || 'Player',
    })
    .onConflictDoNothing();

  await db
    .insert(userSettings)
    .values({ userId })
    .onConflictDoNothing();

  await db
    .insert(playerStatistics)
    .values({ userId })
    .onConflictDoNothing();
}

export async function getFullUserBundle(userId: number): Promise<AuthUserBundle | null> {
  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRow) return null;

  await ensureUserSubRecords(userRow.id, userRow.username);

  const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
  const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  const [stats] = await db.select().from(playerStatistics).where(eq(playerStatistics.userId, userId)).limit(1);
  const cosmetics = await db
    .select({ itemKey: userCosmetics.itemKey })
    .from(userCosmetics)
    .where(eq(userCosmetics.userId, userId));

  return {
    id: userRow.id,
    uid: userRow.uid,
    publicCode: userRow.publicCode,
    username: userRow.username,
    email: userRow.email,
    isGuest: userRow.isGuest,
    authProvider: userRow.authProvider,
    createdAt: userRow.createdAt.toISOString(),
    profile: {
      displayName: profile.displayName,
      avatarId: profile.avatarId,
      frameId: profile.frameId,
      boardTheme: profile.boardTheme,
      diceSkin: profile.diceSkin,
      tokenStyle: profile.tokenStyle,
      coinBalance: profile.coinBalance,
      xp: profile.xp,
      level: profile.level,
      bio: profile.bio,
      privacyShowLastSeen: profile.privacyShowLastSeen,
      privacyAllowInvites: profile.privacyAllowInvites,
    },
    settings: {
      language: settings.language === 'en' ? 'en' : 'ar',
      theme: settings.theme === 'light' ? 'light' : 'dark',
      soundEnabled: settings.soundEnabled,
      soundVolume: settings.soundVolume,
      animationsEnabled: settings.animationsEnabled,
      notificationsEnabled: settings.notificationsEnabled,
      friendOnlineAlerts: settings.friendOnlineAlerts,
      preferredColor: (['red', 'green', 'yellow', 'blue'].includes(settings.preferredColor)
        ? settings.preferredColor
        : 'red') as 'red' | 'green' | 'yellow' | 'blue',
      defaultTurnTimer: ([15, 30, 45, 60].includes(settings.defaultTurnTimer)
        ? settings.defaultTurnTimer
        : 30) as 15 | 30 | 45 | 60,
    },
    stats: {
      eloRating: stats.eloRating,
      weeklyPoints: stats.weeklyPoints,
      monthlyPoints: stats.monthlyPoints,
      gamesPlayed: stats.gamesPlayed,
      wins: stats.wins,
      losses: stats.losses,
      currentStreak: stats.currentStreak,
      bestStreak: stats.bestStreak,
      totalTokensHome: stats.totalTokensHome,
      totalCaptures: stats.totalCaptures,
      totalDurationSeconds: stats.totalDurationSeconds,
      onlineWins: stats.onlineWins,
      expertAiWins: stats.expertAiWins,
      tournamentsCompleted: stats.tournamentsCompleted,
    },
    unlockedCosmetics: cosmetics.map((c) => c.itemKey),
  };
}

export async function resolveUserByTokenOrCookie(
  authHeader?: string,
  cookieToken?: string
): Promise<AuthUserBundle | null> {
  // 1. Check Bearer Firebase ID token first
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const idToken = authHeader.slice('Bearer '.length).trim();
    if (idToken) {
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        const [existing] = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
        if (existing) {
          return getFullUserBundle(existing.id);
        }
        // Auto-sync first-time Firebase user
        const base = sanitizeUsernameBase(decoded.email?.split('@')[0] ?? decoded.name ?? 'player');
        const uniqueUsername = `${base}_${crypto.randomInt(10, 999)}`;
        const [inserted] = await db
          .insert(users)
          .values({
            uid: decoded.uid,
            publicCode: generatePublicCode(),
            username: uniqueUsername,
            email: decoded.email ?? null,
            isGuest: false,
            authProvider: 'firebase',
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: { email: decoded.email ?? null, updatedAt: new Date() },
          })
          .returning();
        await ensureUserSubRecords(inserted.id, decoded.name ?? base);
        return getFullUserBundle(inserted.id);
      } catch {
        // Fall through to cookie check if Bearer token invalid/expired
      }
    }
  }

  // 2. Check custom session cookie (email/password or guest)
  if (cookieToken && cookieToken.length >= 16) {
    const tokenHash = hashSessionToken(cookieToken);
    const [session] = await db
      .select()
      .from(userSessions)
      .where(and(eq(userSessions.tokenHash, tokenHash), gt(userSessions.expiresAt, new Date())))
      .limit(1);
    if (session) {
      return getFullUserBundle(session.userId);
    }
  }

  return null;
}

export function parseCookieHeader(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  const pairs = header.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const cookieToken =
      (req.cookies && typeof req.cookies[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME]
        : undefined) ?? parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME);
    const user = await resolveUserByTokenOrCookie(req.headers.authorization, cookieToken);
    if (user) {
      req.user = user;
    }
  } catch (err) {
    console.error('Auth resolution error:', err);
  }
  next();
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await optionalAuth(req, res, () => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    next();
  });
}

export async function uniqueUsername(base: string): Promise<string> {
  const clean = sanitizeUsernameBase(base);
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = attempt === 0 ? clean : `${clean.slice(0, 14)}${crypto.randomInt(10, 9999)}`;
    const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.username, candidate)).limit(1);
    if (!exists) return candidate;
  }
  return `p_${crypto.randomBytes(4).toString('hex')}`;
}
