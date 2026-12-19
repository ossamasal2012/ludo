import { eq, and } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  achievements,
  dailyChallenges,
  notifications,
  playerStatistics,
  userAchievements,
  userDailyChallenges,
  userProfiles,
} from '../db/schema.ts';
import { ensureAchievementsSeeded, ensureTodayChallengesSeeded } from './seedCatalog.ts';

export function xpForLevel(level: number): number {
  return level * 250;
}

export function calculateLevelFromXp(xp: number): number {
  let lvl = 1;
  let remaining = xp;
  while (remaining >= xpForLevel(lvl)) {
    remaining -= xpForLevel(lvl);
    lvl++;
  }
  return lvl;
}

export interface PlayerMatchDeltaInput {
  userId: number;
  won: boolean;
  tokensHome: number;
  capturesMade: number;
  timesCaptured: number;
  durationSeconds: number;
  isOnline: boolean;
  beatHardOrExpertBot: boolean;
  beatExpertBot: boolean;
  eloDelta: number;
  xpEarned: number;
  coinsEarned: number;
}

export async function applyMatchOutcomeToUser(input: PlayerMatchDeltaInput): Promise<{
  unlockedAchievements: string[];
  completedChallenges: string[];
}> {
  await ensureAchievementsSeeded();
  const dayKey = await ensureTodayChallengesSeeded();

  const [stats] = await db
    .select()
    .from(playerStatistics)
    .where(eq(playerStatistics.userId, input.userId))
    .limit(1);

  if (!stats) return { unlockedAchievements: [], completedChallenges: [] };

  const newStreak = input.won ? stats.currentStreak + 1 : 0;
  const newBestStreak = Math.max(stats.bestStreak, newStreak);
  const newWins = stats.wins + (input.won ? 1 : 0);
  const newLosses = stats.losses + (input.won ? 0 : 1);
  const newGames = stats.gamesPlayed + 1;
  const newTotalHome = stats.totalTokensHome + input.tokensHome;
  const newTotalCaptures = stats.totalCaptures + input.capturesMade;
  const newOnlineWins = stats.onlineWins + (input.won && input.isOnline ? 1 : 0);
  const newExpertWins = stats.expertAiWins + (input.won && input.beatExpertBot ? 1 : 0);
  const newElo = Math.max(100, stats.eloRating + (input.isOnline ? input.eloDelta : 0));
  const pointsGain = input.isOnline ? Math.max(0, input.eloDelta) + (input.won ? 20 : 5) : input.won ? 8 : 2;

  await db
    .update(playerStatistics)
    .set({
      eloRating: newElo,
      weeklyPoints: stats.weeklyPoints + pointsGain,
      monthlyPoints: stats.monthlyPoints + pointsGain,
      gamesPlayed: newGames,
      wins: newWins,
      losses: newLosses,
      currentStreak: newStreak,
      bestStreak: newBestStreak,
      totalTokensHome: newTotalHome,
      totalCaptures: newTotalCaptures,
      totalDurationSeconds: stats.totalDurationSeconds + Math.max(1, Math.round(input.durationSeconds)),
      onlineWins: newOnlineWins,
      expertAiWins: newExpertWins,
      updatedAt: new Date(),
    })
    .where(eq(playerStatistics.userId, input.userId));

  // Award XP & Coins
  const [profile] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, input.userId))
    .limit(1);

  let extraXp = 0;
  let extraCoins = 0;

  // Check Achievements
  const unlockedAchievements: string[] = [];
  const allAchs = await db.select().from(achievements);
  const metricValues: Record<string, number> = {
    wins: newWins,
    bestStreak: newBestStreak,
    totalTokensHome: newTotalHome,
    totalCaptures: newTotalCaptures,
    expertAiWins: newExpertWins,
    onlineWins: newOnlineWins,
    tournamentsCompleted: stats.tournamentsCompleted,
  };

  for (const ach of allAchs) {
    const val = metricValues[ach.metricKey] ?? 0;
    const [existing] = await db
      .select()
      .from(userAchievements)
      .where(and(eq(userAchievements.userId, input.userId), eq(userAchievements.achievementId, ach.id)))
      .limit(1);

    if (existing?.unlockedAt) continue;

    const shouldUnlock = val >= ach.targetValue;
    if (existing) {
      await db
        .update(userAchievements)
        .set({
          progress: Math.min(val, ach.targetValue),
          unlockedAt: shouldUnlock ? new Date() : null,
        })
        .where(eq(userAchievements.id, existing.id));
    } else {
      await db.insert(userAchievements).values({
        userId: input.userId,
        achievementId: ach.id,
        progress: Math.min(val, ach.targetValue),
        unlockedAt: shouldUnlock ? new Date() : null,
      });
    }

    if (shouldUnlock) {
      unlockedAchievements.push(ach.id);
      extraXp += ach.rewardXp;
      extraCoins += ach.rewardCoins;
      await db.insert(notifications).values({
        userId: input.userId,
        type: 'achievement',
        titleAr: `إنجاز جديد: ${ach.titleAr}`,
        titleEn: `Achievement Unlocked: ${ach.titleEn}`,
        messageAr: `حصلت على ${ach.rewardXp} نقطة خبرة و${ach.rewardCoins} عملة.`,
        messageEn: `Earned ${ach.rewardXp} XP and ${ach.rewardCoins} coins.`,
        payloadJson: { achievementId: ach.id },
      });
    }
  }

  // Check Daily Challenges
  const completedChallenges: string[] = [];
  const todaysChallenges = await db
    .select()
    .from(dailyChallenges)
    .where(eq(dailyChallenges.dayKey, dayKey));

  for (const ch of todaysChallenges) {
    let increment = 0;
    if (ch.metricKey === 'hard_or_expert_win' && input.won && input.beatHardOrExpertBot) increment = 1;
    else if (ch.metricKey === 'tokens_home') increment = input.tokensHome;
    else if (ch.metricKey === 'captures') increment = input.capturesMade;
    else if (ch.metricKey === 'matches_played') increment = 1;
    else if (ch.metricKey === 'clean_win' && input.won && input.timesCaptured === 0) increment = 1;

    if (increment <= 0) continue;

    const [existing] = await db
      .select()
      .from(userDailyChallenges)
      .where(and(eq(userDailyChallenges.userId, input.userId), eq(userDailyChallenges.challengeId, ch.id)))
      .limit(1);

    if (existing?.completedAt) continue;

    const nextProgress = Math.min((existing?.progress ?? 0) + increment, ch.targetValue);
    const done = nextProgress >= ch.targetValue;

    if (existing) {
      await db
        .update(userDailyChallenges)
        .set({ progress: nextProgress, completedAt: done ? new Date() : null })
        .where(eq(userDailyChallenges.id, existing.id));
    } else {
      await db.insert(userDailyChallenges).values({
        userId: input.userId,
        challengeId: ch.id,
        progress: nextProgress,
        completedAt: done ? new Date() : null,
      });
    }

    if (done) {
      completedChallenges.push(ch.challengeKey);
      extraXp += ch.rewardXp;
      extraCoins += ch.rewardCoins;
      await db.insert(notifications).values({
        userId: input.userId,
        type: 'challenge',
        titleAr: `تحدٍ يومي مكتمل: ${ch.titleAr}`,
        titleEn: `Daily Challenge Complete: ${ch.titleEn}`,
        messageAr: `مكافأتك: ${ch.rewardXp} خبرة و${ch.rewardCoins} عملة.`,
        messageEn: `Reward: ${ch.rewardXp} XP and ${ch.rewardCoins} coins.`,
        payloadJson: { challengeId: ch.id },
      });
    }
  }

  if (profile) {
    const newXp = profile.xp + input.xpEarned + extraXp;
    const newLevel = calculateLevelFromXp(newXp);
    const newCoins = profile.coinBalance + input.coinsEarned + extraCoins;
    await db
      .update(userProfiles)
      .set({
        xp: newXp,
        level: newLevel,
        coinBalance: newCoins,
      })
      .where(eq(userProfiles.userId, input.userId));
  }

  return { unlockedAchievements, completedChallenges };
}
