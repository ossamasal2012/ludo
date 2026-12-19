import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { achievements, dailyChallenges } from '../db/schema.ts';

export const ACHIEVEMENT_DEFINITIONS = [
  {
    id: 'first_win',
    titleAr: 'أول انتصار',
    titleEn: 'First Victory',
    descAr: 'فز بأول مباراة لك على المنصة',
    descEn: 'Win your first match on LUDO',
    metricKey: 'wins',
    targetValue: 1,
    rewardXp: 100,
    rewardCoins: 60,
    iconKey: 'trophy',
  },
  {
    id: 'ten_wins',
    titleAr: 'لاعب محترف',
    titleEn: 'Seasoned Player',
    descAr: 'حقق 10 انتصارات في المباريات',
    descEn: 'Win 10 completed matches',
    metricKey: 'wins',
    targetValue: 10,
    rewardXp: 300,
    rewardCoins: 180,
    iconKey: 'award',
  },
  {
    id: 'hundred_wins',
    titleAr: 'أسطورة اللودو',
    titleEn: 'LUDO Legend',
    descAr: 'حقق 100 انتصار موثّق',
    descEn: 'Reach 100 documented victories',
    metricKey: 'wins',
    targetValue: 100,
    rewardXp: 1500,
    rewardCoins: 1000,
    iconKey: 'crown',
  },
  {
    id: 'streak_three',
    titleAr: 'سلسلة مشتعلة',
    titleEn: 'Hot Streak',
    descAr: 'حقق 3 انتصارات متتالية',
    descEn: 'Win 3 matches in a row',
    metricKey: 'bestStreak',
    targetValue: 3,
    rewardXp: 180,
    rewardCoins: 100,
    iconKey: 'flame',
  },
  {
    id: 'home_runner',
    titleAr: 'بطل المنزل',
    titleEn: 'Home Runner',
    descAr: 'أوصل 20 حجراً إلى المنزل النهائي',
    descEn: 'Bring 20 tokens safely into home',
    metricKey: 'totalTokensHome',
    targetValue: 20,
    rewardXp: 200,
    rewardCoins: 120,
    iconKey: 'home',
  },
  {
    id: 'tactical_capturer',
    titleAr: 'صياد الأحجار',
    titleEn: 'Tactical Hunter',
    descAr: 'أكل 15 حجراً للخصوم في مباريات مكتملة',
    descEn: 'Capture 15 opponent tokens',
    metricKey: 'totalCaptures',
    targetValue: 15,
    rewardXp: 220,
    rewardCoins: 140,
    iconKey: 'crosshair',
  },
  {
    id: 'beat_expert',
    titleAr: 'قاهر الخبير',
    titleEn: 'Mastermind',
    descAr: 'فز على الذكاء الاصطناعي بمستوى خبير',
    descEn: 'Defeat the Expert AI bot',
    metricKey: 'expertAiWins',
    targetValue: 1,
    rewardXp: 350,
    rewardCoins: 200,
    iconKey: 'cpu',
  },
  {
    id: 'online_champ',
    titleAr: 'نجم الأونلاين',
    titleEn: 'Online Contender',
    descAr: 'فز في مباراة أونلاين ضد لاعبين حقيقيين',
    descEn: 'Win an online multiplayer match',
    metricKey: 'onlineWins',
    targetValue: 1,
    rewardXp: 250,
    rewardCoins: 150,
    iconKey: 'globe',
  },
  {
    id: 'tournament_finisher',
    titleAr: 'منافس البطولات',
    titleEn: 'Tournament Veteran',
    descAr: 'أكمل بطولة بنجاح',
    descEn: 'Complete a tournament bracket',
    metricKey: 'tournamentsCompleted',
    targetValue: 1,
    rewardXp: 400,
    rewardCoins: 250,
    iconKey: 'shield',
  },
];

const DAILY_POOL = [
  {
    challengeKey: 'daily_win_hard',
    titleAr: 'تحدي المهارة',
    titleEn: 'Hard Bot Trial',
    descAr: 'فز بمباراة واحدة ضد روبوت صعب أو خبير',
    descEn: 'Win 1 match against a Hard or Expert bot',
    metricKey: 'hard_or_expert_win',
    targetValue: 1,
    rewardXp: 150,
    rewardCoins: 90,
  },
  {
    challengeKey: 'daily_two_home',
    titleAr: 'رحلة العودة',
    titleEn: 'Homecoming',
    descAr: 'أوصل حجرين إلى المنزل النهائي اليوم',
    descEn: 'Bring 2 tokens to the home finish today',
    metricKey: 'tokens_home',
    targetValue: 2,
    rewardXp: 110,
    rewardCoins: 65,
  },
  {
    challengeKey: 'daily_captures',
    titleAr: 'سيطرة على المسار',
    titleEn: 'Track Control',
    descAr: 'أكل 3 أحجار للخصوم خلال مباريات اليوم',
    descEn: 'Capture 3 opponent tokens today',
    metricKey: 'captures',
    targetValue: 3,
    rewardXp: 130,
    rewardCoins: 80,
  },
  {
    challengeKey: 'daily_play_two',
    titleAr: 'مبارز نشط',
    titleEn: 'Active Competitor',
    descAr: 'أكمل مباراتين اليوم بأي وضع لعب',
    descEn: 'Complete 2 matches today in any mode',
    metricKey: 'matches_played',
    targetValue: 2,
    rewardXp: 120,
    rewardCoins: 70,
  },
  {
    challengeKey: 'daily_clean_win',
    titleAr: 'فوز نظيف',
    titleEn: 'Untouched Victory',
    descAr: 'فز بمباراة دون أن يُؤكل أي من أحجارك',
    descEn: 'Win a match without losing any token',
    metricKey: 'clean_win',
    targetValue: 1,
    rewardXp: 200,
    rewardCoins: 120,
  },
];

let seededAchievements = false;
let lastDailySeedKey = '';

export function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function ensureAchievementsSeeded(): Promise<void> {
  if (seededAchievements) return;
  for (const def of ACHIEVEMENT_DEFINITIONS) {
    await db
      .insert(achievements)
      .values(def)
      .onConflictDoNothing({ target: achievements.id });
  }
  seededAchievements = true;
}

export async function ensureTodayChallengesSeeded(): Promise<string> {
  const dayKey = getTodayKey();
  if (lastDailySeedKey === dayKey) return dayKey;

  const existing = await db
    .select()
    .from(dailyChallenges)
    .where(eq(dailyChallenges.dayKey, dayKey));

  if (existing.length < 3) {
    // Rotate deterministically by date hash so challenges genuinely change daily
    const seed = dayKey.split('-').reduce((acc, part) => acc * 31 + Number(part), 7);
    const picked = [
      DAILY_POOL[seed % DAILY_POOL.length],
      DAILY_POOL[(seed + 1) % DAILY_POOL.length],
      DAILY_POOL[(seed + 3) % DAILY_POOL.length],
    ];
    for (const item of picked) {
      await db
        .insert(dailyChallenges)
        .values({ dayKey, ...item })
        .onConflictDoNothing();
    }
  }
  lastDailySeedKey = dayKey;
  return dayKey;
}
