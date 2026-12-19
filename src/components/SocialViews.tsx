import { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Coins,
  Crown,
  Info,
  Search,
  Send,
  Trash2,
  Trophy,
  UserPlus,
  X,
} from 'lucide-react';
import { COSMETICS_CATALOG, type GameMode } from '../game/types.ts';
import { TRANSLATIONS, type Lang } from '../i18n/translations.ts';
import { apiRequest } from '../services/api.ts';
import type { AchievementDTO, UserDTO } from '../types/client.ts';
import { AvatarGlyph } from './BrandMark.tsx';

// ==================== TOURNAMENTS VIEW ====================
interface TournamentItem {
  id: number;
  code: string;
  name: string;
  creatorUserId: number;
  maxParticipants: number;
  mode: GameMode;
  status: string;
  winnerUserId: number | null;
  participants: Array<{ id: number; userId: number; status: string; displayName: string; avatarId: string }>;
  matches: Array<{
    id: number;
    round: number;
    slot: number;
    player1UserId: number | null;
    player2UserId: number | null;
    roomCode: string | null;
    winnerUserId: number | null;
    status: string;
  }>;
}

export function TournamentsView({
  lang,
  user,
  onRequireAuth,
  onOpenRoom,
}: {
  lang: Lang;
  user: UserDTO | null;
  onRequireAuth: () => void;
  onOpenRoom: (code: string) => void;
}) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [list, setList] = useState<TournamentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [maxP, setMaxP] = useState<4 | 8>(4);
  const [mode, setMode] = useState<'classic' | 'quick'>('classic');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ tournaments: TournamentItem[] }>('/api/tournaments');
      setList(res.tournaments);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    setError('');
    try {
      await apiRequest('/api/tournaments', {
        method: 'POST',
        body: JSON.stringify({ name, maxParticipants: maxP, mode }),
      });
      setName('');
      setCreating(false);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

  return (
    <div className="w-full max-w-[1120px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t.navTournaments}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {isAr ? 'بطولات خروج المغلوب بمباريات حقيقية مسجّلة تلقائياً.' : 'Real knockout tournaments with automatic bracket advancement.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => (user ? setCreating((v) => !v) : onRequireAuth())}
          className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
        >
          + {t.createTournament}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">{t.tournamentName}</label>
            <input
              required
              minLength={3}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t.participants}</label>
            <select
              value={maxP}
              onChange={(e) => setMaxP(Number(e.target.value) as 4 | 8)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            >
              <option value={4}>4</option>
              <option value={8}>8</option>
            </select>
          </div>
          <div className="flex gap-2">
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as 'classic' | 'quick')}
              className="px-2 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            >
              <option value="classic">{t.classicMode}</option>
              <option value="quick">{t.quickMode}</option>
            </select>
            <button type="submit" className="flex-1 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm">
              {t.create}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-sm text-slate-500 py-8 text-center">...</div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
          {t.noTournaments}
        </div>
      ) : (
        <div className="space-y-4">
          {list.map((tr) => {
            const joined = user ? tr.participants.some((p) => p.userId === user.id) : false;
            const isCreator = user?.id === tr.creatorUserId;
            const nameById = (uid: number | null) =>
              tr.participants.find((p) => p.userId === uid)?.displayName ?? (isAr ? 'بانتظار متأهل' : 'TBD');

            return (
              <div
                key={tr.id}
                className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      {tr.code} · {tr.mode} · {tr.status}
                    </div>
                    <h2 className="text-lg font-bold flex items-center gap-2 mt-0.5">
                      <Trophy size={18} className="text-amber-500" /> {tr.name}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 tabular-nums">
                      {tr.participants.length}/{tr.maxParticipants}
                    </span>
                    {tr.status === 'open' && !joined && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return onRequireAuth();
                          await apiRequest(`/api/tournaments/${tr.id}/join`, { method: 'POST' });
                          load();
                        }}
                        className="px-4 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
                      >
                        {t.join}
                      </button>
                    )}
                    {tr.status === 'open' && isCreator && tr.participants.length >= 2 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/tournaments/${tr.id}/start`, { method: 'POST' });
                          load();
                        }}
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-xs"
                      >
                        {t.start}
                      </button>
                    )}
                  </div>
                </div>

                {tr.matches.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {tr.matches.map((m) => {
                      const canEnter =
                        user &&
                        (m.player1UserId === user.id || m.player2UserId === user.id) &&
                        m.status !== 'finished' &&
                        m.player1UserId &&
                        m.player2UserId;
                      return (
                        <div
                          key={m.id}
                          className="rounded-xl bg-slate-50 dark:bg-slate-900/70 p-3 text-xs space-y-1.5"
                        >
                          <div className="font-semibold text-slate-500">
                            {isAr ? `الجولة ${m.round}` : `Round ${m.round}`} · {m.status}
                          </div>
                          <div className="flex justify-between">
                            <span className={m.winnerUserId === m.player1UserId && m.winnerUserId ? 'font-bold text-amber-500' : ''}>
                              {nameById(m.player1UserId)}
                            </span>
                            <span className="text-slate-400">vs</span>
                            <span className={m.winnerUserId === m.player2UserId && m.winnerUserId ? 'font-bold text-amber-500' : ''}>
                              {nameById(m.player2UserId)}
                            </span>
                          </div>
                          {canEnter && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await apiRequest<{ roomCode: string }>(
                                  `/api/tournaments/${tr.id}/match/${m.id}/launch`,
                                  { method: 'POST' }
                                );
                                onOpenRoom(res.roomCode);
                              }}
                              className="w-full py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold"
                            >
                              {t.launchMatch}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ==================== FRIENDS VIEW ====================
export function FriendsView({
  lang,
  user,
  activeRoomCode,
  onRequireAuth,
}: {
  lang: Lang;
  user: UserDTO | null;
  activeRoomCode?: string | null;
  onRequireAuth: () => void;
}) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [data, setData] = useState<{
    friends: Array<{
      id: number;
      publicCode: string;
      displayName: string;
      avatarId: string;
      frameId: string;
      eloRating: number;
      isOnline: boolean;
      lastSeenAt: string | null;
    }>;
    incoming: Array<{ id: number; displayName: string; publicCode: string; avatarId: string }>;
    outgoing: Array<{ id: number; displayName: string; publicCode: string }>;
  }>({ friends: [], incoming: [], outgoing: [] });
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Array<{ id: number; publicCode: string; displayName: string; avatarId: string; eloRating: number }>>([]);
  const [feedback, setFeedback] = useState('');

  const load = async () => {
    if (!user) return;
    const res = await apiRequest<typeof data>('/api/friends');
    setData(res);
  };

  useEffect(() => {
    load();
  }, [user]);

  if (!user) {
    return (
      <div className="max-w-md mx-auto py-20 px-4 text-center space-y-4">
        <p className="text-sm text-slate-500">{isAr ? 'سجّل الدخول لإدارة قائمة الأصدقاء وإرسال الدعوات.' : 'Sign in to manage friends and send room invites.'}</p>
        <button type="button" onClick={onRequireAuth} className="px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm">
          {t.signIn}
        </button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1000px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t.navFriends}</h1>
        <span className="font-mono text-xs text-slate-500">{user.publicCode}</span>
      </div>

      {feedback && (
        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Search */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (query.trim().length < 2) return;
          const res = await apiRequest<{ users: typeof results }>(`/api/friends/search?q=${encodeURIComponent(query.trim())}`);
          setResults(res.users);
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <Search size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full ps-9 pe-3 py-2.5 rounded-xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 text-sm"
          />
        </div>
        <button type="submit" className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold text-sm">
          {isAr ? 'بحث' : 'Search'}
        </button>
      </form>

      {results.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {results.map((r) => (
            <div key={r.id} className="flex items-center justify-between px-4 py-3 text-sm">
              <div className="flex items-center gap-3">
                <AvatarGlyph avatarId={r.avatarId} size="sm" />
                <div>
                  <div className="font-semibold">{r.displayName}</div>
                  <div className="text-xs text-slate-500 font-mono">
                    {r.publicCode} · {r.eloRating} ELO
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiRequest('/api/friends/request', {
                      method: 'POST',
                      body: JSON.stringify({ receiverId: r.id }),
                    });
                    setFeedback(isAr ? 'تم إرسال طلب الصداقة.' : 'Friend request sent.');
                    load();
                  } catch (e) {
                    setFeedback(e instanceof Error ? e.message : 'Error');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold"
              >
                <UserPlus size={13} /> {t.addFriend}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Incoming Requests */}
      {data.incoming.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold text-sm">{t.incomingRequests}</h2>
          <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {data.incoming.map((req) => (
              <div key={req.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <div className="flex items-center gap-3">
                  <AvatarGlyph avatarId={req.avatarId} size="sm" />
                  <div>
                    <div className="font-semibold">{req.displayName}</div>
                    <div className="text-xs text-slate-500 font-mono">{req.publicCode}</div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest('/api/friends/respond', {
                        method: 'POST',
                        body: JSON.stringify({ requestId: req.id, action: 'accept' }),
                      });
                      load();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                  >
                    <Check size={13} /> {t.accept}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest('/api/friends/respond', {
                        method: 'POST',
                        body: JSON.stringify({ requestId: req.id, action: 'decline' }),
                      });
                      load();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs font-semibold"
                  >
                    <X size={13} /> {t.decline}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Friends List */}
      <section className="space-y-2">
        <h2 className="font-bold text-sm">{t.friendsList}</h2>
        {data.friends.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
            {isAr ? 'لا يوجد أصدقاء مضافون بعد. ابحث برمز اللاعب أعلاه.' : 'No friends yet. Search by username or LD-code above.'}
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {data.friends.map((f) => (
              <div key={f.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <div className="flex items-center gap-3">
                  <AvatarGlyph avatarId={f.avatarId} frameId={f.frameId} size="sm" />
                  <div>
                    <div className="font-semibold">{f.displayName}</div>
                    <div className="text-xs text-slate-500 flex items-center gap-1.5 tabular-nums">
                      <span className={f.isOnline ? 'text-emerald-600 dark:text-emerald-400 font-medium' : ''}>
                        {f.isOnline ? t.online : t.offline}
                      </span>
                      <span>·</span>
                      <span>{f.eloRating} ELO</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {activeRoomCode && f.isOnline && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest('/api/friends/invite', {
                          method: 'POST',
                          body: JSON.stringify({ friendId: f.id, roomCode: activeRoomCode }),
                        });
                        setFeedback(isAr ? 'تم إرسال الدعوة للغرفة.' : 'Room invite sent.');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold"
                    >
                      <Send size={12} /> {t.inviteFriends}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={t.remove}
                    onClick={async () => {
                      await apiRequest(`/api/friends/${f.id}`, { method: 'DELETE' });
                      load();
                    }}
                    className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

// ==================== LEADERBOARD & STATS VIEW ====================
export function LeaderboardView({ lang, user }: { lang: Lang; user: UserDTO | null }) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [scope, setScope] = useState<'global' | 'weekly' | 'monthly'>('global');
  const [entries, setEntries] = useState<
    Array<{
      rank: number;
      userId: number;
      displayName: string;
      publicCode: string;
      avatarId: string;
      frameId: string;
      level: number;
      eloRating: number;
      weeklyPoints: number;
      monthlyPoints: number;
      wins: number;
      gamesPlayed: number;
      winRate: number;
    }>
  >([]);
  const [history, setHistory] = useState<
    Array<{
      matchId: number;
      mode: string;
      source: string;
      rank: number;
      tokensHome: number;
      capturesMade: number;
      eloDelta: number;
      durationSeconds: number;
    }>
  >([]);

  useEffect(() => {
    apiRequest<{ entries: typeof entries }>(`/api/leaderboard?scope=${scope}`).then((r) => setEntries(r.entries)).catch(() => {});
  }, [scope]);

  useEffect(() => {
    if (!user) return;
    apiRequest<{ matches: typeof history }>('/api/matches/history').then((r) => setHistory(r.matches)).catch(() => {});
  }, [user]);

  return (
    <div className="w-full max-w-[1060px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{t.navLeaderboard}</h1>
        <div className="flex gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
          {(['global', 'weekly', 'monthly'] as const).map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setScope(sc)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                scope === sc ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {sc === 'global' ? t.globalRank : sc === 'weekly' ? t.weeklyRank : t.monthlyRank}
            </button>
          ))}
        </div>
      </div>

      {/* Documented ELO Formula Note */}
      <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/60 p-4 flex items-start gap-3 text-xs text-slate-700 dark:text-slate-300">
        <Info size={16} className="text-amber-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold">{t.eloDocTitle}: </span>
          {t.eloDocDesc}
        </div>
      </div>

      {/* Leaderboard Table */}
      <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm text-start">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            <tr>
              <th className="py-3 px-4 text-start">#</th>
              <th className="py-3 px-4 text-start">{isAr ? 'اللاعب' : 'Player'}</th>
              <th className="py-3 px-4 text-end">{scope === 'global' ? 'ELO' : isAr ? 'النقاط' : 'Points'}</th>
              <th className="py-3 px-4 text-end">{t.wins}</th>
              <th className="py-3 px-4 text-end">{t.winRate}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 tabular-nums">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-slate-400 text-xs">
                  {isAr ? 'لا توجد نتائج مصنفة بعد.' : 'No ranked players yet.'}
                </td>
              </tr>
            ) : (
              entries.map((e) => (
                <tr key={e.userId} className={e.userId === user?.id ? 'bg-amber-50/40 dark:bg-amber-950/20' : ''}>
                  <td className="py-3 px-4 font-mono font-bold text-amber-600 dark:text-amber-400">{e.rank}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <AvatarGlyph avatarId={e.avatarId} frameId={e.frameId} size="sm" />
                      <div>
                        <div className="font-semibold">{e.displayName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {e.publicCode} · Lv.{e.level}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-end font-mono font-bold">
                    {scope === 'global' ? e.eloRating : scope === 'weekly' ? e.weeklyPoints : e.monthlyPoints}
                  </td>
                  <td className="py-3 px-4 text-end">{e.wins}</td>
                  <td className="py-3 px-4 text-end">{e.winRate}%</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Personal Match History */}
      {user && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">{t.recentMatches}</h2>
          {history.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
              {t.noRecentMatches}
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {history.map((h) => (
                <div key={h.matchId} className="flex items-center justify-between px-4 py-3 text-sm tabular-nums">
                  <div>
                    <div className="font-semibold">
                      #{h.rank} · {h.mode} · {h.source}
                    </div>
                    <div className="text-xs text-slate-500">
                      {t.home}: {h.tokensHome} · {t.captures}: {h.capturesMade} · {Math.round(h.durationSeconds / 60)}m
                    </div>
                  </div>
                  <span className={`font-mono text-xs font-bold ${h.eloDelta >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                    {h.eloDelta > 0 ? `+${h.eloDelta}` : h.eloDelta} ELO
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

// ==================== PROFILE & COSMETICS VIEW ====================
export function ProfileView({
  lang,
  user,
  achievements,
  onUserUpdated,
  onRequireAuth,
}: {
  lang: Lang;
  user: UserDTO | null;
  achievements: AchievementDTO[];
  onUserUpdated: (u: UserDTO) => void;
  onRequireAuth: () => void;
}) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [msg, setMsg] = useState('');

  if (!user) {
    return (
      <div className="max-w-md mx-auto py-20 px-4 text-center space-y-4">
        <p className="text-sm text-slate-500">{isAr ? 'سجّل الدخول لعرض ملفك وإحصائياتك ومقتنياتك.' : 'Sign in to view your profile, stats, and cosmetics.'}</p>
        <button type="button" onClick={onRequireAuth} className="px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm">
          {t.signIn}
        </button>
      </div>
    );
  }

  const avgMin = user.stats.gamesPlayed > 0 ? Math.round(user.stats.totalDurationSeconds / user.stats.gamesPlayed / 60) : 0;
  const winRate = user.stats.gamesPlayed > 0 ? Math.round((user.stats.wins / user.stats.gamesPlayed) * 100) : 0;

  const isEquipped = (key: string) =>
    user.profile.boardTheme === key ||
    user.profile.diceSkin === key ||
    user.profile.tokenStyle === key ||
    user.profile.frameId === key ||
    user.profile.avatarId === key;

  return (
    <div className="w-full max-w-[1060px] mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header */}
      <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <AvatarGlyph avatarId={user.profile.avatarId} frameId={user.profile.frameId} size="lg" />
          <div>
            <h1 className="text-2xl font-bold">{user.profile.displayName}</h1>
            <div className="text-xs text-slate-500 font-mono mt-0.5">
              {user.publicCode} · @{user.username} · Lv.{user.profile.level} · {user.profile.xp} XP
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold tabular-nums">
          <Coins size={20} /> {user.profile.coinBalance}
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
        {[
          { label: t.rating, val: user.stats.eloRating },
          { label: t.games, val: user.stats.gamesPlayed },
          { label: t.wins, val: user.stats.wins },
          { label: t.winRate, val: `${winRate}%` },
          { label: t.streak, val: user.stats.bestStreak },
          { label: t.tokensHome, val: user.stats.totalTokensHome },
          { label: t.captures, val: user.stats.totalCaptures },
          { label: t.avgDuration, val: `${avgMin}m` },
        ].map((st) => (
          <div key={st.label} className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-2xl font-bold">{st.val}</div>
            <div className="text-xs text-slate-500 mt-1">{st.label}</div>
          </div>
        ))}
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-200">
          {msg}
        </div>
      )}

      {/* Cosmetics Shop */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold">{t.cosmeticsShop}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{t.cosmeticsNote}</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {COSMETICS_CATALOG.map((item) => {
            const owned = item.isDefault || user.unlockedCosmetics.includes(item.key);
            const active = isEquipped(item.key);
            return (
              <div
                key={item.key}
                className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="w-full h-12 rounded-xl mb-3 border border-black/10" style={{ backgroundColor: item.previewColor }} />
                  <div className="font-bold text-sm">{isAr ? item.nameAr : item.nameEn}</div>
                  <div className="text-[11px] text-slate-500 capitalize">{item.category}</div>
                </div>
                {active ? (
                  <div className="py-1.5 text-center rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                    {t.equipped}
                  </div>
                ) : owned ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiRequest<{ user: UserDTO }>('/api/cosmetics/equip', {
                        method: 'POST',
                        body: JSON.stringify({ itemKey: item.key }),
                      });
                      onUserUpdated(res.user);
                      setMsg(isAr ? 'تم تفعيل المظهر.' : 'Equipped.');
                    }}
                    className="py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold"
                  >
                    {t.equip}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await apiRequest<{ user: UserDTO }>('/api/cosmetics/buy', {
                          method: 'POST',
                          body: JSON.stringify({ itemKey: item.key }),
                        });
                        onUserUpdated(res.user);
                        setMsg(isAr ? 'تم فتح العنصر التجميلي.' : 'Unlocked!');
                      } catch (e) {
                        setMsg(e instanceof Error ? e.message : 'Error');
                      }
                    }}
                    className="py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold tabular-nums"
                  >
                    {t.unlock} · {item.price}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Achievements */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <Crown size={18} className="text-amber-500" /> {t.achievementsTitle}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {achievements.map((a) => {
            const pct = Math.min(100, Math.round((a.progress / Math.max(1, a.targetValue)) * 100));
            return (
              <div
                key={a.id}
                className={`rounded-2xl bg-white dark:bg-[#151A24] border p-4 ${
                  a.unlockedAt ? 'border-amber-400' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="font-bold text-sm">{isAr ? a.titleAr : a.titleEn}</div>
                <p className="text-xs text-slate-500 mt-1">{isAr ? a.descAr : a.descEn}</p>
                <div className="mt-3 flex justify-between text-[11px] tabular-nums mb-1">
                  <span>{a.progress}/{a.targetValue}</span>
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">+{a.rewardCoins}</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className={`h-full ${a.unlockedAt ? 'bg-amber-500' : 'bg-slate-400'}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

// ==================== SETTINGS VIEW ====================
export function SettingsView({
  lang,
  theme,
  soundEnabled,
  soundVolume,
  animationsEnabled,
  user,
  onChangeLang,
  onChangeTheme,
  onChangeSound,
  onChangeVolume,
  onChangeAnimations,
  onUserUpdated,
  onLogout,
}: {
  lang: Lang;
  theme: 'light' | 'dark';
  soundEnabled: boolean;
  soundVolume: number;
  animationsEnabled: boolean;
  user: UserDTO | null;
  onChangeLang: (l: Lang) => void;
  onChangeTheme: (th: 'light' | 'dark') => void;
  onChangeSound: (enabled: boolean) => void;
  onChangeVolume: (vol: number) => void;
  onChangeAnimations: (enabled: boolean) => void;
  onUserUpdated: (u: UserDTO | null) => void;
  onLogout: () => void;
}) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [displayName, setDisplayName] = useState(user?.profile.displayName ?? '');
  const [upgradeEmail, setUpgradeEmail] = useState('');
  const [upgradePw, setUpgradePw] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [notifs, setNotifs] = useState<Array<{ id: number; titleAr: string; titleEn: string; messageAr: string; messageEn: string; isRead: boolean }>>([]);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.profile.displayName);
    apiRequest<{ notifications: typeof notifs }>('/api/notifications').then((r) => setNotifs(r.notifications)).catch(() => {});
  }, [user]);

  return (
    <div className="w-full max-w-[820px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <h1 className="text-2xl font-bold">{t.navSettings}</h1>
      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}

      {/* Language & Theme */}
      <section className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-sm">
        <div className="flex items-center justify-between">
          <span className="font-semibold">{t.settingsLang}</span>
          <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onChangeLang('ar')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${lang === 'ar' ? 'bg-white dark:bg-slate-900 shadow-sm' : ''}`}
            >
              العربية
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${lang === 'en' ? 'bg-white dark:bg-slate-900 shadow-sm' : ''}`}
            >
              English
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <span className="font-semibold">{t.settingsTheme}</span>
          <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${theme === 'light' ? 'bg-white dark:bg-slate-900 shadow-sm' : ''}`}
            >
              {t.light}
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${theme === 'dark' ? 'bg-white dark:bg-slate-900 shadow-sm' : ''}`}
            >
              {t.dark}
            </button>
          </div>
        </div>

        <label className="flex items-center justify-between">
          <span className="font-semibold">{t.settingsSound}</span>
          <input type="checkbox" checked={soundEnabled} onChange={(e) => onChangeSound(e.target.checked)} />
        </label>

        <div className="flex items-center justify-between gap-4">
          <span className="font-semibold">{t.settingsVolume}</span>
          <input
            type="range"
            min={0}
            max={100}
            value={soundVolume}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
            className="w-40 accent-amber-500"
          />
        </div>

        <label className="flex items-center justify-between">
          <span className="font-semibold">{t.settingsAnimations}</span>
          <input type="checkbox" checked={animationsEnabled} onChange={(e) => onChangeAnimations(e.target.checked)} />
        </label>
      </section>

      {user && (
        <>
          {/* Profile & Privacy */}
          <section className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-sm">
            <h2 className="font-bold">{t.settingsPrivacy}</h2>
            <div className="flex gap-2">
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await apiRequest<{ user: UserDTO }>('/api/profile', {
                    method: 'PATCH',
                    body: JSON.stringify({ displayName }),
                  });
                  onUserUpdated(res.user);
                  setStatusMsg(isAr ? 'تم حفظ الملف.' : 'Profile saved.');
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
              >
                {t.save}
              </button>
            </div>
            <label className="flex items-center justify-between">
              <span>{t.showLastSeen}</span>
              <input
                type="checkbox"
                checked={user.profile.privacyShowLastSeen}
                onChange={async (e) => {
                  const res = await apiRequest<{ user: UserDTO }>('/api/profile', {
                    method: 'PATCH',
                    body: JSON.stringify({ privacyShowLastSeen: e.target.checked }),
                  });
                  onUserUpdated(res.user);
                }}
              />
            </label>
            <label className="flex items-center justify-between">
              <span>{t.allowRoomInvites}</span>
              <input
                type="checkbox"
                checked={user.profile.privacyAllowInvites}
                onChange={async (e) => {
                  const res = await apiRequest<{ user: UserDTO }>('/api/profile', {
                    method: 'PATCH',
                    body: JSON.stringify({ privacyAllowInvites: e.target.checked }),
                  });
                  onUserUpdated(res.user);
                }}
              />
            </label>
          </section>

          {/* Upgrade Guest Account */}
          {user.isGuest && (
            <section className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800 p-5 space-y-3 text-sm">
              <h2 className="font-bold">{t.upgradeAccount}</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const res = await apiRequest<{ user: UserDTO }>('/api/auth/upgrade', {
                      method: 'POST',
                      body: JSON.stringify({ email: upgradeEmail, password: upgradePw }),
                    });
                    onUserUpdated(res.user);
                    setStatusMsg(isAr ? 'تمت ترقية الحساب بنجاح!' : 'Account linked permanently!');
                  } catch (err) {
                    setStatusMsg(err instanceof Error ? err.message : 'Error');
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              >
                <input
                  type="email"
                  required
                  placeholder={isAr ? 'البريد الإلكتروني' : 'Email'}
                  value={upgradeEmail}
                  onChange={(e) => setUpgradeEmail(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder={isAr ? 'كلمة مرور جديدة' : 'New password'}
                  value={upgradePw}
                  onChange={(e) => setUpgradePw(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
                <button type="submit" className="py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs">
                  {t.save}
                </button>
              </form>
            </section>
          )}

          {/* Notifications */}
          <section className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-bold flex items-center gap-2">
                <Bell size={16} /> {t.notifications}
              </h2>
              {notifs.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest('/api/notifications/read-all', { method: 'POST' });
                    setNotifs((prev) => prev.map((n) => ({ ...n, isRead: true })));
                  }}
                  className="text-xs text-amber-600 hover:underline"
                >
                  {t.markAllRead}
                </button>
              )}
            </div>
            {notifs.length === 0 ? (
              <p className="text-xs text-slate-500">{t.noNotifications}</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto slim-scroll">
                {notifs.map((n) => (
                  <div key={n.id} className={`py-2.5 text-xs ${n.isRead ? 'opacity-65' : 'font-semibold'}`}>
                    <div>{isAr ? n.titleAr : n.titleEn}</div>
                    <div className="text-slate-500 font-normal mt-0.5">{isAr ? n.messageAr : n.messageEn}</div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Session & Delete */}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onLogout}
              className="px-5 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 font-semibold text-sm"
            >
              {t.signOut}
            </button>
            <button
              type="button"
              onClick={async () => {
                await apiRequest('/api/auth/account', { method: 'DELETE' });
                onUserUpdated(null);
              }}
              className="px-5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold text-sm"
            >
              {t.deleteAccount}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
