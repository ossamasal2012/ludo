import { useState } from 'react';
import { Bot, Loader2, Shield, X, Zap } from 'lucide-react';
import { COLOR_HEX, COLOR_ORDER } from '../game/board.ts';
import {
  DEFAULT_RULES_BY_MODE,
  type BotDifficulty,
  type GameMode,
  type PlayerColor,
  type RuleSet,
} from '../game/types.ts';
import { TRANSLATIONS, type Lang } from '../i18n/translations.ts';

function ModalFrame({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#161B25] border border-slate-200 dark:border-slate-700 p-6 shadow-2xl animate-soft-enter my-auto">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function AuthModal({
  lang,
  onClose,
  onLoginEmail,
  onRegisterEmail,
  onGoogleSignIn,
  onGuestSignIn,
}: {
  lang: Lang;
  onClose: () => void;
  onLoginEmail: (email: string, password: string) => Promise<void>;
  onRegisterEmail: (email: string, password: string, displayName: string) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onGuestSignIn: (displayName?: string) => Promise<void>;
}) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setError('');
    setLoading(true);
    try {
      await fn();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFrame title={t.signIn} onClose={onClose}>
      <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-4">
        <button
          type="button"
          onClick={() => setTab('login')}
          className={`flex-1 py-2 text-xs font-semibold rounded-lg ${
            tab === 'login' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'
          }`}
        >
          {t.signIn}
        </button>
        <button
          type="button"
          onClick={() => setTab('register')}
          className={`flex-1 py-2 text-xs font-semibold rounded-lg ${
            tab === 'register' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'
          }`}
        >
          {isAr ? 'حساب جديد' : 'Create Account'}
        </button>
      </div>

      {error && (
        <div className="mb-3 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (tab === 'login') run(() => onLoginEmail(email, password));
          else run(() => onRegisterEmail(email, password, displayName));
        }}
        className="space-y-3"
      >
        {tab === 'register' && (
          <div>
            <label className="block text-xs font-medium mb-1">{isAr ? 'الاسم المعروض' : 'Display Name'}</label>
            <input
              required
              minLength={2}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
        )}
        <div>
          <label className="block text-xs font-medium mb-1">{isAr ? 'البريد الإلكتروني' : 'Email'}</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">{isAr ? 'كلمة المرور' : 'Password'}</label>
          <input
            type="password"
            required
            minLength={tab === 'register' ? 6 : 1}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
        >
          {loading ? '...' : tab === 'login' ? t.signIn : isAr ? 'إنشاء حساب' : 'Create Account'}
        </button>
      </form>

      <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <button
          type="button"
          disabled={loading}
          onClick={() => run(onGoogleSignIn)}
          className="w-full py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-semibold text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          {isAr ? 'المتابعة باستخدام Google' : 'Continue with Google'}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => run(() => onGuestSignIn())}
          className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold text-sm"
        >
          {t.playAsGuest}
        </button>
      </div>
    </ModalFrame>
  );
}

export function CreateRoomModal({
  lang,
  defaultName,
  onClose,
  onSubmit,
}: {
  lang: Lang;
  defaultName: string;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    mode: GameMode;
    maxPlayers: number;
    hostColor: PlayerColor;
    isPrivate: boolean;
    password?: string;
    allowSpectators: boolean;
    allowBots: boolean;
    rules: RuleSet;
  }) => Promise<void>;
}) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [name, setName] = useState(defaultName);
  const [mode, setMode] = useState<GameMode>('classic');
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [hostColor, setHostColor] = useState<PlayerColor>('red');
  const [isPrivate, setIsPrivate] = useState(true);
  const [password, setPassword] = useState('');
  const [allowSpectators, setAllowSpectators] = useState(true);
  const [allowBots, setAllowBots] = useState(true);
  const [rules, setRules] = useState<RuleSet>({ ...DEFAULT_RULES_BY_MODE.classic });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const changeMode = (next: GameMode) => {
    setMode(next);
    setRules({ ...DEFAULT_RULES_BY_MODE[next] });
    if (next === 'team') setMaxPlayers(4);
  };

  return (
    <ModalFrame title={t.createRoom} onClose={onClose}>
      {error && (
        <div className="mb-3 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          setLoading(true);
          try {
            await onSubmit({
              name,
              mode,
              maxPlayers: mode === 'team' ? 4 : maxPlayers,
              hostColor,
              isPrivate,
              password: password || undefined,
              allowSpectators,
              allowBots,
              rules,
            });
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create room');
          } finally {
            setLoading(false);
          }
        }}
        className="space-y-4 text-sm"
      >
        <div>
          <label className="block text-xs font-medium mb-1">{isAr ? 'اسم الغرفة' : 'Room Name'}</label>
          <input
            required
            minLength={2}
            maxLength={48}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">{isAr ? 'نمط اللعب' : 'Mode'}</label>
            <select
              value={mode}
              onChange={(e) => changeMode(e.target.value as GameMode)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              <option value="classic">{t.classicMode}</option>
              <option value="quick">{t.quickMode}</option>
              <option value="team">{t.teamMode}</option>
              <option value="custom">{t.customMode}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{isAr ? 'عدد اللاعبين' : 'Players'}</label>
            <select
              value={mode === 'team' ? 4 : maxPlayers}
              disabled={mode === 'team'}
              onChange={(e) => setMaxPlayers(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              <option value={2}>2</option>
              <option value={3}>3</option>
              <option value={4}>4</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1.5">{isAr ? 'اختر لونك' : 'Your Color'}</label>
          <div className="flex gap-2">
            {COLOR_ORDER.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setHostColor(c)}
                className={`flex-1 py-2 rounded-xl text-xs font-bold border-2 transition-all ${
                  hostColor === c ? 'border-slate-900 dark:border-white scale-[1.02]' : 'border-transparent opacity-75'
                }`}
                style={{ backgroundColor: COLOR_HEX[c].main, color: '#FFF' }}
              >
                {isAr ? COLOR_HEX[c].labelAr : COLOR_HEX[c].labelEn}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 p-3 space-y-2.5 text-xs">
          <div className="flex items-center gap-1.5 font-semibold">
            <Shield size={13} className="text-amber-500" />
            <span>{isAr ? 'تخصيص القواعد' : 'Rules'}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="flex items-center justify-between gap-2">
              <span>{t.ruleThreeSixes}</span>
              <input
                type="checkbox"
                checked={rules.allowThreeSixesPenalty}
                onChange={(e) => setRules({ ...rules, allowThreeSixesPenalty: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>{t.ruleBonusCapture}</span>
              <input
                type="checkbox"
                checked={rules.bonusRollOnCapture}
                onChange={(e) => setRules({ ...rules, bonusRollOnCapture: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>{t.ruleBonusHome}</span>
              <input
                type="checkbox"
                checked={rules.bonusRollOnHome}
                onChange={(e) => setRules({ ...rules, bonusRollOnHome: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>{t.ruleSafeSquares}</span>
              <input
                type="checkbox"
                checked={rules.enableSafeSquares}
                onChange={(e) => setRules({ ...rules, enableSafeSquares: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>{t.turnTimer}</span>
              <select
                value={rules.turnTimerSeconds}
                onChange={(e) =>
                  setRules({ ...rules, turnTimerSeconds: Number(e.target.value) as 15 | 30 | 45 | 60 })
                }
                className="bg-white dark:bg-slate-800 rounded px-2 py-1"
              >
                <option value={15}>15</option>
                <option value={30}>30</option>
                <option value={45}>45</option>
                <option value={60}>60</option>
              </select>
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>{t.ruleStacking}</span>
              <select
                value={rules.stackingRule}
                onChange={(e) => setRules({ ...rules, stackingRule: e.target.value as RuleSet['stackingRule'] })}
                className="bg-white dark:bg-slate-800 rounded px-2 py-1"
              >
                <option value="allow">{t.stackAllow}</option>
                <option value="same_color_shield">{t.stackShield}</option>
                <option value="block">{t.stackBlock}</option>
              </select>
            </label>
          </div>
        </div>

        <div className="space-y-2 text-xs">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
            <span>{t.privateRoomLabel}</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={allowSpectators}
              onChange={(e) => setAllowSpectators(e.target.checked)}
            />
            <span>{t.allowSpectators}</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={allowBots} onChange={(e) => setAllowBots(e.target.checked)} />
            <span>{t.allowBotsInRoom}</span>
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t.roomPasswordOptional}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
        >
          {loading ? '...' : t.createRoom}
        </button>
      </form>
    </ModalFrame>
  );
}

export function JoinRoomModal({
  lang,
  onClose,
  onJoin,
}: {
  lang: Lang;
  onClose: () => void;
  onJoin: (code: string, password?: string) => Promise<void>;
}) {
  const t = TRANSLATIONS[lang];
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  return (
    <ModalFrame title={t.joinRoom} onClose={onClose}>
      {error && (
        <div className="mb-3 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          setLoading(true);
          try {
            await onJoin(code.trim().toUpperCase(), password || undefined);
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Unable to join');
          } finally {
            setLoading(false);
          }
        }}
        className="space-y-3"
      >
        <input
          required
          minLength={4}
          maxLength={10}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder={t.roomCode}
          className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-center text-lg tracking-widest uppercase"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t.roomPasswordOptional}
          className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
        />
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
        >
          {loading ? '...' : t.join}
        </button>
      </form>
    </ModalFrame>
  );
}

export function LocalAiSetupModal({
  lang,
  kind,
  userDisplayName,
  onClose,
  onStart,
}: {
  lang: Lang;
  kind: 'local' | 'ai';
  userDisplayName: string;
  onClose: () => void;
  onStart: (config: {
    mode: GameMode;
    rules: RuleSet;
    seats: Array<{ displayName: string; color: PlayerColor; isBot: boolean; botDifficulty: BotDifficulty | null }>;
  }) => void;
}) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [mode, setMode] = useState<GameMode>('classic');
  const [preset, setPreset] = useState<'1v1' | '1v2' | '1v3' | '2v2' | 'bots'>(kind === 'ai' ? '1v1' : '1v1');
  const [localCount, setLocalCount] = useState<2 | 3 | 4>(2);
  const [difficulty, setDifficulty] = useState<BotDifficulty>('medium');
  const [names, setNames] = useState<string[]>([
    userDisplayName || (isAr ? 'اللاعب 1' : 'Player 1'),
    isAr ? 'اللاعب 2' : 'Player 2',
    isAr ? 'اللاعب 3' : 'Player 3',
    isAr ? 'اللاعب 4' : 'Player 4',
  ]);
  const [rules, setRules] = useState<RuleSet>({ ...DEFAULT_RULES_BY_MODE.classic });

  const handleModeChange = (next: GameMode) => {
    setMode(next);
    setRules({ ...DEFAULT_RULES_BY_MODE[next] });
    if (next === 'team') setLocalCount(4);
  };

  const launch = () => {
    const seats: Array<{ displayName: string; color: PlayerColor; isBot: boolean; botDifficulty: BotDifficulty | null }> = [];
    if (kind === 'local') {
      const count = mode === 'team' ? 4 : localCount;
      for (let i = 0; i < count; i++) {
        seats.push({
          displayName: names[i]?.trim() || `${isAr ? 'اللاعب' : 'Player'} ${i + 1}`,
          color: COLOR_ORDER[i],
          isBot: false,
          botDifficulty: null,
        });
      }
    } else {
      const diffName =
        difficulty === 'easy'
          ? t.easy
          : difficulty === 'hard'
            ? t.hard
            : difficulty === 'expert'
              ? t.expert
              : t.medium;
      if (preset === 'bots') {
        for (let i = 0; i < 4; i++) {
          seats.push({
            displayName: `${t.botLabel} ${i + 1} (${diffName})`,
            color: COLOR_ORDER[i],
            isBot: true,
            botDifficulty: difficulty,
          });
        }
      } else if (preset === '2v2') {
        seats.push({ displayName: names[0] || (isAr ? 'اللاعب 1' : 'Player 1'), color: 'red', isBot: false, botDifficulty: null });
        seats.push({ displayName: `${t.botLabel} 1 (${diffName})`, color: 'green', isBot: true, botDifficulty: difficulty });
        seats.push({ displayName: names[1] || (isAr ? 'اللاعب 2' : 'Player 2'), color: 'yellow', isBot: false, botDifficulty: null });
        seats.push({ displayName: `${t.botLabel} 2 (${diffName})`, color: 'blue', isBot: true, botDifficulty: difficulty });
      } else {
        const bots = preset === '1v1' ? 1 : preset === '1v2' ? 2 : 3;
        seats.push({ displayName: names[0] || (isAr ? 'اللاعب 1' : 'Player 1'), color: COLOR_ORDER[0], isBot: false, botDifficulty: null });
        for (let i = 1; i <= bots; i++) {
          seats.push({
            displayName: `${t.botLabel} ${i} (${diffName})`,
            color: COLOR_ORDER[i],
            isBot: true,
            botDifficulty: difficulty,
          });
        }
      }
    }
    onStart({ mode, rules: { ...rules, mode, teamMode: mode === 'team' }, seats });
    onClose();
  };

  return (
    <ModalFrame title={kind === 'ai' ? t.vsAi : t.localPlay} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <p className="text-xs text-slate-500 dark:text-slate-400">{t.localHint}</p>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">{isAr ? 'نمط اللعب' : 'Mode'}</label>
            <select
              value={mode}
              onChange={(e) => handleModeChange(e.target.value as GameMode)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              <option value="classic">{t.classicMode}</option>
              <option value="quick">{t.quickMode}</option>
              <option value="team">{t.teamMode}</option>
              <option value="custom">{t.customMode}</option>
            </select>
          </div>

          {kind === 'ai' ? (
            <div>
              <label className="block text-xs font-medium mb-1">{isAr ? 'صعوبة الذكاء الاصطناعي' : 'Bot Difficulty'}</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as BotDifficulty)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="easy">{t.easy}</option>
                <option value="medium">{t.medium}</option>
                <option value="hard">{t.hard}</option>
                <option value="expert">{t.expert}</option>
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium mb-1">{isAr ? 'عدد اللاعبين' : 'Players'}</label>
              <select
                disabled={mode === 'team'}
                value={mode === 'team' ? 4 : localCount}
                onChange={(e) => setLocalCount(Number(e.target.value) as 2 | 3 | 4)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value={2}>2</option>
                <option value={3}>3</option>
                <option value={4}>4</option>
              </select>
            </div>
          )}
        </div>

        {kind === 'ai' && (
          <div>
            <label className="block text-xs font-medium mb-1.5">{isAr ? 'تشكيلة المباراة' : 'Matchup'}</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {(
                [
                  { id: '1v1', label: isAr ? '1 ضد روبوت' : '1 vs 1 Bot' },
                  { id: '1v2', label: isAr ? '1 ضد روبوتين' : '1 vs 2 Bots' },
                  { id: '1v3', label: isAr ? '1 ضد 3 روبوتات' : '1 vs 3 Bots' },
                  { id: '2v2', label: isAr ? 'لاعباَن ضد روبوتين' : '2 Humans vs 2 Bots' },
                  { id: 'bots', label: isAr ? 'مشاهدة روبوتات' : '4 Bots Watch' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPreset(opt.id)}
                  className={`py-2 px-2.5 rounded-xl border font-semibold transition-colors ${
                    preset === opt.id
                      ? 'bg-amber-500 text-slate-950 border-amber-500'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {kind === 'local' && (
          <div className="grid grid-cols-2 gap-2.5">
            {Array.from({ length: mode === 'team' ? 4 : localCount }, (_, i) => (
              <div key={i}>
                <label className="text-[11px] font-medium flex items-center gap-1.5 mb-1">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: COLOR_HEX[COLOR_ORDER[i]].main }} />
                  {isAr ? COLOR_HEX[COLOR_ORDER[i]].labelAr : COLOR_HEX[COLOR_ORDER[i]].labelEn}
                </label>
                <input
                  value={names[i]}
                  onChange={(e) => {
                    const copy = [...names];
                    copy[i] = e.target.value;
                    setNames(copy);
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
            ))}
          </div>
        )}

        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 p-3.5 space-y-2.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex items-center justify-between gap-2">
              <span>{t.ruleThreeSixes}</span>
              <input
                type="checkbox"
                checked={rules.allowThreeSixesPenalty}
                onChange={(e) => setRules({ ...rules, allowThreeSixesPenalty: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>{t.ruleBonusCapture}</span>
              <input
                type="checkbox"
                checked={rules.bonusRollOnCapture}
                onChange={(e) => setRules({ ...rules, bonusRollOnCapture: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2 sm:col-span-2">
              <span>{t.ruleSafeSquares}</span>
              <input
                type="checkbox"
                checked={rules.enableSafeSquares}
                onChange={(e) => setRules({ ...rules, enableSafeSquares: e.target.checked })}
              />
            </label>
          </div>
          <label className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <span className="shrink-0">{t.ruleStacking}</span>
            <select
              value={rules.stackingRule}
              onChange={(e) => setRules({ ...rules, stackingRule: e.target.value as RuleSet['stackingRule'] })}
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
            >
              <option value="allow">{t.stackAllow}</option>
              <option value="same_color_shield">{t.stackShield}</option>
              <option value="block">{t.stackBlock}</option>
            </select>
          </label>
        </div>

        <button
          type="button"
          onClick={launch}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
        >
          {kind === 'ai' ? <Bot size={17} /> : <Zap size={17} />}
          {t.start}
        </button>
      </div>
    </ModalFrame>
  );
}

export function QuickMatchModal({
  lang,
  searching,
  waitingInfo,
  onStartSearch,
  onCancel,
  onClose,
}: {
  lang: Lang;
  searching: boolean;
  waitingInfo: { waitingCount: number; needed: number } | null;
  onStartSearch: (mode: GameMode, maxPlayers: number) => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [mode, setMode] = useState<GameMode>('classic');
  const [players, setPlayers] = useState<number>(2);

  return (
    <ModalFrame
      title={t.playQuickMatch}
      onClose={() => {
        if (searching) onCancel();
        onClose();
      }}
    >
      {!searching ? (
        <div className="space-y-4 text-sm">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.queueNote}</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">{isAr ? 'النمط' : 'Mode'}</label>
              <select
                value={mode}
                onChange={(e) => {
                  const m = e.target.value as GameMode;
                  setMode(m);
                  if (m === 'team') setPlayers(4);
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="classic">{t.classicMode}</option>
                <option value="quick">{t.quickMode}</option>
                <option value="team">{t.teamMode}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{isAr ? 'اللاعبون' : 'Players'}</label>
              <select
                disabled={mode === 'team'}
                value={mode === 'team' ? 4 : players}
                onChange={(e) => setPlayers(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value={2}>2</option>
                <option value={3}>3</option>
                <option value={4}>4</option>
              </select>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onStartSearch(mode, mode === 'team' ? 4 : players)}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
          >
            <Zap size={16} /> {isAr ? 'ابدأ البحث عن لاعبين' : 'Find Players'}
          </button>
        </div>
      ) : (
        <div className="py-6 text-center space-y-4">
          <Loader2 size={36} className="animate-spin text-amber-500 mx-auto" />
          <div>
            <div className="font-bold text-base">{t.searchingQueue}</div>
            {waitingInfo && (
              <div className="text-sm text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {waitingInfo.waitingCount}/{waitingInfo.needed} {isAr ? 'لاعب في الانتظار' : 'players queued'}
              </div>
            )}
            <p className="text-xs text-slate-400 mt-2">{t.queueNote}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="px-6 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t.cancel}
          </button>
        </div>
      )}
    </ModalFrame>
  );
}
