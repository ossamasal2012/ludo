import {
  Bot,
  CalendarCheck,
  Clock,
  Crown,
  Eye,
  KeyRound,
  Plus,
  Smartphone,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { COLOR_HEX } from '../game/board.ts';
import { TRANSLATIONS, type Lang } from '../i18n/translations.ts';
import type { LobbySummaryDTO, RoomDTO, UserDTO } from '../types/client.ts';
import { AvatarGlyph } from './BrandMark.tsx';

import HERO_IMG from '../assets/images/ludo_hero_arena_1797670698113.jpg';
import TROPHY_IMG from '../assets/images/ludo_trophy_crest_1797670698531.jpg';

export function LobbyView({
  lang,
  user,
  summary,
  onlineCount,
  onQuickMatch,
  onCreateRoom,
  onJoinByCode,
  onLocalPlay,
  onVsAi,
  onJoinRoom,
  onSpectateRoom,
  onOpenTournaments,
  onOpenFriends,
  onOpenLeaderboard,
  onOpenProfile,
}: {
  lang: Lang;
  user: UserDTO | null;
  summary: LobbySummaryDTO | null;
  onlineCount: number;
  onQuickMatch: () => void;
  onCreateRoom: () => void;
  onJoinByCode: () => void;
  onLocalPlay: () => void;
  onVsAi: () => void;
  onJoinRoom: (room: RoomDTO) => void;
  onSpectateRoom: (room: RoomDTO) => void;
  onOpenTournaments: () => void;
  onOpenFriends: () => void;
  onOpenLeaderboard: () => void;
  onOpenProfile: () => void;
}) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const winRate =
    user && user.stats.gamesPlayed > 0
      ? Math.round((user.stats.wins / user.stats.gamesPlayed) * 100)
      : 0;

  return (
    <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-10">
      {/* Hero Showcase Split */}
      <section className="relative overflow-hidden rounded-3xl bg-[#11151C] text-white min-h-[340px] sm:min-h-[380px] flex items-center shadow-xl">
        <img
          src={HERO_IMG}
          alt={isAr ? 'طاولة لودو خشبية فاخرة' : 'Luxury wooden LUDO board'}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-right opacity-90"
        />
        <div
          className={`absolute inset-0 ${
            isAr
              ? 'bg-gradient-to-l from-[#0D1015]/95 via-[#0D1015]/78 to-[#0D1015]/25'
              : 'bg-gradient-to-r from-[#0D1015]/95 via-[#0D1015]/78 to-[#0D1015]/25'
          }`}
        />

        <div className="relative z-10 w-full p-6 sm:p-10 lg:p-12 max-w-2xl">
          <div className="flex items-center gap-3 text-xs text-amber-300/90 mb-3 tabular-nums">
            <span>
              {onlineCount} {t.onlinePlayersNow}
            </span>
            {user && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {summary?.onlineFriends.length ?? 0} {t.onlineFriendsNow}
                </span>
              </>
            )}
          </div>

          <h1
            className="font-bold tracking-tight text-white leading-tight"
            style={{ fontSize: 'clamp(1.9rem, 3.6vw, 3.1rem)', textWrap: 'balance' }}
          >
            {t.heroTitle}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-200/90 leading-relaxed max-w-xl">
            {t.heroSubtitle}
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onQuickMatch}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap"
            >
              <Zap size={17} /> {t.playQuickMatch}
            </button>
            <button
              type="button"
              onClick={onCreateRoom}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/12 hover:bg-white/20 text-white border border-white/20 font-semibold text-sm transition-colors whitespace-nowrap"
            >
              <Plus size={17} /> {t.createRoom}
            </button>
            <button
              type="button"
              onClick={onVsAi}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/18 text-white border border-white/15 font-semibold text-sm transition-colors whitespace-nowrap"
            >
              <Bot size={17} /> {t.vsAi}
            </button>
          </div>
        </div>
      </section>

      {/* Primary Play Mode Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={onJoinByCode}
          className="text-start rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 hover:border-amber-500/70 transition-colors"
        >
          <KeyRound size={20} className="text-amber-500 mb-2.5" />
          <div className="font-bold text-sm sm:text-base">{t.joinRoom}</div>
          <div className="text-xs text-slate-600 dark:text-slate-300/85 mt-1">
            {isAr ? 'أدخل رمز الغرفة للعب مع أصدقائك' : 'Enter a 6-character code'}
          </div>
        </button>

        <button
          type="button"
          onClick={onLocalPlay}
          className="text-start rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 hover:border-amber-500/70 transition-colors"
        >
          <Smartphone size={20} className="text-emerald-500 mb-2.5" />
          <div className="font-bold text-sm sm:text-base">{t.localPlay}</div>
          <div className="text-xs text-slate-600 dark:text-slate-300/85 mt-1">
            {isAr ? '2 إلى 4 لاعبين على نفس الجهاز' : '2–4 players offline pass-and-play'}
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenTournaments}
          className="text-start rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 hover:border-amber-500/70 transition-colors"
        >
          <Trophy size={20} className="text-blue-500 mb-2.5" />
          <div className="font-bold text-sm sm:text-base">{t.navTournaments}</div>
          <div className="text-xs text-slate-600 dark:text-slate-300/85 mt-1">
            {isAr ? 'منافسات خروج المغلوب الحقيقية' : 'Live knockout brackets'}
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenFriends}
          className="text-start rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 hover:border-amber-500/70 transition-colors"
        >
          <Users size={20} className="text-rose-500 mb-2.5" />
          <div className="font-bold text-sm sm:text-base">{t.navFriends}</div>
          <div className="text-xs text-slate-600 dark:text-slate-300/85 mt-1">
            {isAr ? 'أضف أصدقاءك وادعهم للغرف' : 'Invite & track online friends'}
          </div>
        </button>
      </section>

      {/* Main Content Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        {/* Left Column: Public Rooms, Live Matches, Daily Challenges */}
        <div className="space-y-8">
          {/* Public Rooms */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-bold">{t.publicRooms}</h2>
              <button
                type="button"
                onClick={onCreateRoom}
                className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
              >
                + {t.createRoom}
              </button>
            </div>
            {summary && summary.publicRooms.length > 0 ? (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 overflow-hidden">
                {summary.publicRooms.map((room) => (
                  <div
                    key={room.code}
                    className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{room.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {room.code} · {room.mode} · {room.seats.length}/{room.maxPlayers}
                      </div>
                    </div>
                    {room.status === 'waiting' ? (
                      <button
                        type="button"
                        onClick={() => onJoinRoom(room)}
                        className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold whitespace-nowrap"
                      >
                        {t.join}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSpectateRoom(room)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold whitespace-nowrap"
                      >
                        <Eye size={13} /> {t.watch}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                {t.noPublicRooms}
              </div>
            )}
          </section>

          {/* Daily Challenges */}
          <section>
            <div className="flex items-center gap-2 mb-3">
              <CalendarCheck size={18} className="text-amber-500" />
              <h2 className="text-lg font-bold">{t.dailyChallenges}</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(summary?.dailyChallenges ?? []).map((ch) => {
                const pct = Math.min(100, Math.round((ch.progress / Math.max(1, ch.targetValue)) * 100));
                return (
                  <div
                    key={ch.id}
                    className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between"
                  >
                    <div>
                      <div className="font-bold text-sm">{isAr ? ch.titleAr : ch.titleEn}</div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        {isAr ? ch.descAr : ch.descEn}
                      </p>
                    </div>
                    <div className="mt-4">
                      <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mb-1">
                        <span>
                          {ch.progress}/{ch.targetValue}
                        </span>
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          +{ch.rewardCoins} {isAr ? 'عملة' : 'coins'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${ch.completedAt ? 'bg-emerald-500' : 'bg-amber-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Recent Matches */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Clock size={18} className="text-slate-400" />
                <h2 className="text-lg font-bold">{t.recentMatches}</h2>
              </div>
              <button
                type="button"
                onClick={onOpenLeaderboard}
                className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
              >
                {t.navLeaderboard}
              </button>
            </div>
            {summary && summary.recentMatches.length > 0 ? (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 overflow-hidden">
                {summary.recentMatches.map((m) => (
                  <div key={m.matchId} className="flex items-center justify-between px-4 py-3 text-sm">
                    <div className="flex items-center gap-3">
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: COLOR_HEX[m.color]?.main ?? '#64748B' }}
                      />
                      <div>
                        <div className="font-semibold">
                          #{m.rank} · {m.mode} · {m.source}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {t.home}: {m.tokensHome} · {t.captures}: {m.capturesMade} · {Math.round(m.durationSeconds / 60)}m
                        </div>
                      </div>
                    </div>
                    {m.eloDelta !== 0 && (
                      <span
                        className={`font-mono text-xs font-bold tabular-nums ${
                          m.eloDelta > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                        }`}
                      >
                        {m.eloDelta > 0 ? `+${m.eloDelta}` : m.eloDelta} ELO
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                {t.noRecentMatches}
              </div>
            )}
          </section>

          {/* Spectatable Live Matches */}
          {summary && summary.spectatableMatches.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-3">
                <Swords size={18} className="text-emerald-500" />
                <h2 className="text-lg font-bold">{t.liveMatches}</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {summary.spectatableMatches.map((m) => (
                  <div
                    key={m.code}
                    className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{m.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {m.seats.length} {isAr ? 'لاعبين' : 'players'} · {m.spectatorCount} {isAr ? 'مشاهد' : 'watching'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSpectateRoom(m)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold"
                    >
                      <Eye size={13} /> {t.watch}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Stats Snapshot, Tournament Spotlight, Online Friends, Achievements */}
        <aside className="space-y-6">
          {/* Compact Player Stats */}
          <section className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <AvatarGlyph
                  avatarId={user?.profile.avatarId ?? 'crown'}
                  frameId={user?.profile.frameId ?? 'classic'}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="font-bold text-sm truncate">
                    {user ? user.profile.displayName : isAr ? 'زائر' : 'Guest Visitor'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {user ? `${user.publicCode} · Lv.${user.profile.level}` : isAr ? 'سجّل لحفظ الإحصائيات' : 'Sign in to track stats'}
                  </div>
                </div>
              </div>
              {user && (
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline shrink-0"
                >
                  {t.navProfile}
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center border-t border-slate-100 dark:border-slate-800 pt-4 tabular-nums">
              <div>
                <div className="text-lg font-bold">{user?.stats.eloRating ?? 1000}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.rating}</div>
              </div>
              <div>
                <div className="text-lg font-bold">{user?.stats.wins ?? 0}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.wins}</div>
              </div>
              <div>
                <div className="text-lg font-bold">{winRate}%</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.winRate}</div>
              </div>
            </div>
          </section>

          {/* Tournament Spotlight */}
          <section className="overflow-hidden rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800">
            <div className="relative h-32">
              <img
                src={TROPHY_IMG}
                alt={isAr ? 'كأس بطولة اللودو' : 'LUDO championship trophy'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex items-end p-4">
                <div className="text-white">
                  <div className="font-bold text-sm">{t.availableTournaments}</div>
                </div>
              </div>
            </div>
            <div className="p-4">
              {summary && summary.tournaments.length > 0 ? (
                <div className="space-y-2.5">
                  {summary.tournaments.slice(0, 3).map((tr) => (
                    <div key={tr.id} className="flex items-center justify-between text-xs">
                      <span className="font-semibold truncate">{tr.name}</span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {tr.participantCount}/{tr.maxParticipants}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.noTournaments}</p>
              )}
              <button
                type="button"
                onClick={onOpenTournaments}
                className="mt-3 w-full py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold transition-colors"
              >
                {t.navTournaments}
              </button>
            </div>
          </section>

          {/* Online Friends */}
          <section className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-sm">{t.onlineFriendsNow}</h3>
              <button
                type="button"
                onClick={onOpenFriends}
                className="text-xs text-amber-600 dark:text-amber-400 hover:underline"
              >
                {t.navFriends}
              </button>
            </div>
            {summary && summary.onlineFriends.length > 0 ? (
              <div className="space-y-2">
                {summary.onlineFriends.map((f) => (
                  <div key={f.id} className="flex items-center gap-2.5 text-sm">
                    <AvatarGlyph avatarId={f.avatarId} size="sm" />
                    <div className="min-w-0">
                      <div className="font-semibold text-xs truncate">{f.displayName}</div>
                      <div className="text-[11px] text-emerald-600 dark:text-emerald-400">{t.online}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.noFriendsOnline}</p>
            )}
          </section>

          {/* Achievements Preview */}
          <section className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-4">
            <div className="flex items-center gap-2 mb-3">
              <Crown size={15} className="text-amber-500" />
              <h3 className="font-bold text-sm">{t.achievementsTitle}</h3>
            </div>
            <div className="space-y-2.5">
              {(summary?.achievements ?? []).slice(0, 4).map((ach) => {
                const pct = Math.min(100, Math.round((ach.progress / Math.max(1, ach.targetValue)) * 100));
                return (
                  <div key={ach.id} className="text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <span className={ach.unlockedAt ? 'font-bold text-amber-600 dark:text-amber-400' : 'font-medium'}>
                        {isAr ? ach.titleAr : ach.titleEn}
                      </span>
                      <span className="tabular-nums text-slate-500 dark:text-slate-400">
                        {ach.progress}/{ach.targetValue}
                      </span>
                    </div>
                    <div className="h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full ${ach.unlockedAt ? 'bg-amber-500' : 'bg-slate-400 dark:bg-slate-600'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
