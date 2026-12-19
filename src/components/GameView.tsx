import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Flag,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  Send,
  Shield,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Eye,
} from 'lucide-react';
import { COLOR_HEX, HOME_FINISH_PROGRESS } from '../game/board.ts';
import {
  QUICK_CHAT_PRESETS,
  QUICK_EMOJIS,
  type GameState,
  type LegalMove,
  type MatchEvent,
} from '../game/types.ts';
import { TRANSLATIONS, type Lang } from '../i18n/translations.ts';
import type { ChatMessageDTO } from '../types/client.ts';
import { AvatarGlyph } from './BrandMark.tsx';
import { Dice3D } from './Dice3D.tsx';
import { LudoBoard } from './LudoBoard.tsx';

function formatEventText(ev: MatchEvent, lang: Lang): string {
  const name = ev.playerName;
  if (lang === 'ar') {
    switch (ev.type) {
      case 'match_start':
        return `بدأت المباراة! دور ${name}`;
      case 'roll':
        return `${name} رمى النرد وحصل على ${ev.diceValue}`;
      case 'three_sixes_penalty':
        return `ثلاث ستات متتالية! أُلغيت حركة ${name}`;
      case 'exit_yard':
        return `${name} أخرج حجراً إلى خانة الانطلاق`;
      case 'move':
        return `${name} حرّك حجراً بمقدار ${ev.diceValue} خانات`;
      case 'capture':
        return `${name} أكل حجراً لـ ${ev.capturedName ?? ''}!`;
      case 'token_home':
        return `${name} أوصل حجراً إلى المنزل النهائي!`;
      case 'no_moves':
        return `لا توجد حركات متاحة لـ ${name}`;
      case 'timeout':
        return `انتهت مهلة دور ${name}`;
      case 'player_disconnected':
        return `انقطع اتصال ${name}`;
      case 'player_reconnected':
        return `عاد ${name} إلى الاتصال`;
      case 'player_forfeited':
        return `انسحب ${name} من المباراة`;
      case 'match_finish':
        return `فاز ${name} بالمباراة!`;
      default:
        return `${name}`;
    }
  }
  switch (ev.type) {
    case 'match_start':
      return `Match started! ${name} goes first`;
    case 'roll':
      return `${name} rolled a ${ev.diceValue}`;
    case 'three_sixes_penalty':
      return `Three 6s in a row! ${name}'s move cancelled`;
    case 'exit_yard':
      return `${name} brought a token into play`;
    case 'move':
      return `${name} moved a token ${ev.diceValue} steps`;
    case 'capture':
      return `${name} captured ${ev.capturedName ?? 'an opponent'}!`;
    case 'token_home':
      return `${name} landed a token home!`;
    case 'no_moves':
      return `${name} has no legal moves`;
    case 'timeout':
      return `${name}'s turn timed out`;
    case 'player_disconnected':
      return `${name} disconnected`;
    case 'player_reconnected':
      return `${name} reconnected`;
    case 'player_forfeited':
      return `${name} forfeited the match`;
    case 'match_finish':
      return `${name} won the match!`;
    default:
      return `${name}`;
  }
}

export function GameView({
  lang,
  gameState,
  modeLabel,
  isOnline,
  isSpectator,
  mySeatIndex,
  roomCode,
  spectatorCount,
  chatMessages,
  boardTheme,
  tokenStyle,
  diceSkin,
  soundEnabled,
  animationsEnabled,
  rolling,
  onToggleSound,
  onRollDice,
  onSelectMove,
  onSendChat,
  onLeave,
  onRematch,
  onNewMatch,
  onPauseToggle,
  onReportPlayer,
  showPassDevice,
  onConfirmPassDevice,
}: {
  lang: Lang;
  gameState: GameState;
  modeLabel: string;
  isOnline: boolean;
  isSpectator: boolean;
  mySeatIndex: number | null;
  roomCode?: string;
  spectatorCount?: number;
  chatMessages: ChatMessageDTO[];
  boardTheme: string;
  tokenStyle: string;
  diceSkin: string;
  soundEnabled: boolean;
  animationsEnabled: boolean;
  rolling: boolean;
  onToggleSound: () => void;
  onRollDice: () => void;
  onSelectMove: (move: LegalMove) => void;
  onSendChat: (kind: 'preset' | 'text' | 'emoji', content: string) => void;
  onLeave: () => void;
  onRematch: () => void;
  onNewMatch: () => void;
  onPauseToggle?: () => void;
  onReportPlayer?: (reportedName: string) => void;
  showPassDevice?: boolean;
  onConfirmPassDevice?: () => void;
}) {
  const t = TRANSLATIONS[lang];
  const isRtl = lang === 'ar';
  const [sideTab, setSideTab] = useState<'log' | 'chat'>('log');
  const [chatInput, setChatInput] = useState('');
  const [mutedSeats, setMutedSeats] = useState<Set<string>>(new Set());
  const [secondsLeft, setSecondsLeft] = useState<number>(gameState.rules.turnTimerSeconds);
  const [floatingEmoji, setFloatingEmoji] = useState<{ id: string; text: string; sender: string } | null>(null);
  const lastMsgIdRef = useRef<string | null>(null);

  const currentPlayer = gameState.players[gameState.currentTurnSeat];
  const isMyTurn = isOnline
    ? !isSpectator && mySeatIndex !== null && gameState.currentTurnSeat === mySeatIndex
    : !currentPlayer?.isBot;

  const canRoll =
    gameState.status === 'active' &&
    gameState.phase === 'await_roll' &&
    isMyTurn &&
    !rolling &&
    !showPassDevice;

  const canMove =
    gameState.status === 'active' &&
    gameState.phase === 'await_move' &&
    isMyTurn &&
    !showPassDevice;

  // Countdown tick based on server/engine deadline
  useEffect(() => {
    if (gameState.status !== 'active' || !gameState.turnDeadlineMs) return;
    const update = () => {
      const diff = Math.max(0, Math.ceil((gameState.turnDeadlineMs! - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [gameState.turnDeadlineMs, gameState.status, gameState.currentTurnSeat, gameState.phase]);

  // Show incoming emoji toast briefly
  useEffect(() => {
    const last = chatMessages[chatMessages.length - 1];
    if (!last || last.id === lastMsgIdRef.current) return;
    lastMsgIdRef.current = last.id;
    if (last.kind === 'emoji' && !mutedSeats.has(last.senderName)) {
      setFloatingEmoji({ id: last.id, text: last.content, sender: last.senderName });
      const timer = window.setTimeout(() => setFloatingEmoji(null), 2400);
      return () => window.clearTimeout(timer);
    }
  }, [chatMessages, mutedSeats]);

  // Keyboard shortcuts: Space/Enter roll, 1..4 select legal move, M mute, P pause
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'm' || e.key === 'M') {
        onToggleSound();
      } else if ((e.key === 'p' || e.key === 'P') && onPauseToggle) {
        onPauseToggle();
      } else if ((e.key === ' ' || e.key === 'Enter') && canRoll) {
        e.preventDefault();
        onRollDice();
      } else if (['1', '2', '3', '4'].includes(e.key) && canMove) {
        const idx = Number(e.key) - 1;
        if (gameState.legalMoves[idx]) {
          e.preventDefault();
          onSelectMove(gameState.legalMoves[idx]);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [canRoll, canMove, gameState.legalMoves, onRollDice, onSelectMove, onToggleSound, onPauseToggle]);

  const rankedPlayers = useMemo(() => {
    if (gameState.rankings.length > 0) {
      return gameState.rankings.map((seat) => gameState.players[seat]).filter(Boolean);
    }
    return [...gameState.players];
  }, [gameState.players, gameState.rankings]);

  const visibleChat = chatMessages.filter((m) => !mutedSeats.has(m.senderName));
  const turnAccent = currentPlayer ? COLOR_HEX[currentPlayer.color].main : '#D97706';

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F3EF] dark:bg-[#0D1015] text-[#14171D] dark:text-[#F1F3F5]">
      {/* Compact Match Top Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-4 sm:px-6 h-14 bg-white/95 dark:bg-[#131720]/95 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onLeave}
            aria-label={t.leaveRoom}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-sm font-medium rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {isRtl ? <ArrowRight size={17} /> : <ArrowLeft size={17} />}
            <span className="hidden sm:inline">{t.backToLobby}</span>
          </button>
          <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 truncate">
            <span className="font-semibold text-slate-900 dark:text-white truncate">{modeLabel}</span>
            {roomCode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-xs">{roomCode}</span>
              </>
            )}
            {isSpectator && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                  <Eye size={14} /> {t.spectatorMode}
                </span>
              </>
            )}
            {typeof spectatorCount === 'number' && spectatorCount > 0 && !isSpectator && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-xs tabular-nums">
                  <Eye size={13} /> {spectatorCount}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isOnline && onPauseToggle && gameState.status !== 'finished' && (
            <button
              type="button"
              onClick={onPauseToggle}
              aria-label={gameState.status === 'paused' ? t.resume : t.pause}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {gameState.status === 'paused' ? <Play size={18} /> : <Pause size={18} />}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        </div>
      </header>

      {/* Main Arena Layout */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 py-4 grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)_300px] gap-4 items-start">
        {/* Left / Start Perimeter: Player Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-1 gap-2.5 order-2 lg:order-1">
          {gameState.players.map((p) => {
            const isCurrent = gameState.status === 'active' && gameState.currentTurnSeat === p.seatIndex;
            const pal = COLOR_HEX[p.color];
            const yardCount = p.tokens.filter((tk) => tk.progress < 0).length;
            const homeCount = p.tokens.filter((tk) => tk.progress >= HOME_FINISH_PROGRESS).length;
            const trackCount = p.tokens.length - yardCount - homeCount;
            const teamLabel =
              gameState.rules.teamMode && p.teamIndex !== null
                ? p.teamIndex === 0
                  ? lang === 'ar'
                    ? 'فريق 1'
                    : 'Team 1'
                  : lang === 'ar'
                    ? 'فريق 2'
                    : 'Team 2'
                : null;

            return (
              <div
                key={p.seatIndex}
                className={`rounded-xl p-3 bg-white dark:bg-[#151A24] border transition-colors ${
                  isCurrent
                    ? 'border-amber-500 shadow-md'
                    : 'border-slate-200 dark:border-slate-800'
                } ${p.forfeited ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AvatarGlyph avatarId={p.avatarId} color={pal.main} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-sm truncate">{p.displayName}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                        <span style={{ color: pal.main }} className="font-medium">
                          {lang === 'ar' ? pal.labelAr : pal.labelEn}
                        </span>
                        {p.isBot && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            · {t.botLabel}
                          </span>
                        )}
                        {teamLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{teamLabel}</span>
                          </>
                        )}
                        {isOnline && !p.isBot && (
                          <>
                            <span aria-hidden="true">·</span>
                            {p.isConnected ? (
                              <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                                <Wifi size={11} />
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5 text-rose-500">
                                <WifiOff size={11} />
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  {p.finishedRank !== null && (
                    <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                      #{p.finishedRank}
                    </span>
                  )}
                </div>

                {/* Token Distribution */}
                <div className="mt-2.5 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 tabular-nums border-t border-slate-100 dark:border-slate-800 pt-2">
                  <span>
                    {t.yards}: <strong>{yardCount}</strong>
                  </span>
                  <span>
                    {t.track}: <strong>{trackCount}</strong>
                  </span>
                  <span>
                    {t.home}: <strong>{homeCount}/{p.tokens.length}</strong>
                  </span>
                </div>

                {/* Active Turn Timer Bar */}
                {isCurrent && (
                  <div className="mt-2">
                    <div className="flex items-center justify-between text-[11px] font-medium mb-1">
                      <span style={{ color: pal.main }}>
                        {isMyTurn ? t.yourTurn : t.waitingForTurn}
                      </span>
                      <span className="font-mono tabular-nums">{secondsLeft}s</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full transition-all duration-500"
                        style={{
                          width: `${Math.min(100, (secondsLeft / Math.max(1, gameState.rules.turnTimerSeconds)) * 100)}%`,
                          backgroundColor: secondsLeft <= 5 ? '#EF4444' : pal.main,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Active Rules Summary */}
          <div className="col-span-2 lg:col-span-1 rounded-xl p-3 bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 mb-1">
              <Shield size={13} />
              <span>{lang === 'ar' ? 'قواعد هذه المباراة' : 'Match Rules'}</span>
            </div>
            <div>
              {lang === 'ar' ? 'ثلاث ستات:' : 'Three 6s:'}{' '}
              {gameState.rules.allowThreeSixesPenalty
                ? lang === 'ar'
                  ? 'عقوبة'
                  : 'Penalty'
                : lang === 'ar'
                  ? 'مسموح'
                  : 'No penalty'}
              {' · '}
              {gameState.rules.stackingRule === 'block'
                ? lang === 'ar'
                  ? 'حاجز'
                  : 'Block'
                : gameState.rules.stackingRule === 'same_color_shield'
                  ? lang === 'ar'
                    ? 'درع زوجي'
                    : 'Shield'
                  : lang === 'ar'
                    ? 'تكدس عادي'
                    : 'Open stack'}
            </div>
            <div className="tabular-nums">
              {t.turnTimer}: {gameState.rules.turnTimerSeconds}s ·{' '}
              {lang === 'ar' ? 'أحجار:' : 'Tokens:'} {gameState.rules.tokensPerPlayer}
            </div>
          </div>
        </section>

        {/* Center: Game Board + Dice Dock */}
        <section className="flex flex-col items-center gap-3 order-1 lg:order-2 relative">
          {floatingEmoji && (
            <div className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-40 animate-emoji-toast flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900/90 text-white shadow-xl text-sm">
              <span className="text-xl">{floatingEmoji.text}</span>
              <span className="font-medium">{floatingEmoji.sender}</span>
            </div>
          )}

          {isSpectator && (
            <div className="w-full max-w-[640px] px-4 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200 text-center">
              {t.spectatorHint}
            </div>
          )}

          <LudoBoard
            gameState={gameState}
            boardTheme={boardTheme}
            tokenStyle={tokenStyle}
            canAct={canMove}
            onSelectMove={onSelectMove}
            animationsEnabled={animationsEnabled}
          />

          {/* Compact Dice Control Dock */}
          <div className="w-full max-w-[640px] flex items-center justify-between gap-4 px-4 py-3 rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {gameState.phase === 'await_move'
                  ? isMyTurn
                    ? t.chooseToken
                    : t.waitingForTurn
                  : isMyTurn
                    ? t.yourTurn
                    : t.waitingForTurn}
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: turnAccent }}
                  aria-hidden="true"
                />
                <span className="font-bold text-base truncate">
                  {currentPlayer?.displayName ?? ''}
                </span>
              </div>
              {gameState.diceValue !== null && (
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {lang === 'ar' ? `النتيجة: ${gameState.diceValue}` : `Rolled: ${gameState.diceValue}`}
                  {canMove && gameState.legalMoves.length > 0 && (
                    <span> · {lang === 'ar' ? 'اضغط 1-4 أو اختر الحجر' : 'Press 1–4 or tap token'}</span>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
              {canRoll && (
                <button
                  type="button"
                  onClick={onRollDice}
                  className="inline-flex px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white transition-transform active:scale-95 whitespace-nowrap shadow-sm"
                  style={{ backgroundColor: turnAccent }}
                >
                  {t.rollDice}
                </button>
              )}
              <Dice3D
                value={gameState.diceValue}
                rolling={rolling}
                disabled={!canRoll}
                skin={diceSkin}
                accentColor={turnAccent}
                label={t.rollDice}
                onClick={onRollDice}
                size={68}
              />
            </div>
          </div>
        </section>

        {/* Right / End Perimeter: Live Event Log & Room-Scoped Chat */}
        <aside className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 flex flex-col h-[340px] lg:h-[640px] overflow-hidden order-3">
          <div className="flex border-b border-slate-200 dark:border-slate-800 p-1.5 gap-1">
            <button
              type="button"
              onClick={() => setSideTab('log')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                sideTab === 'log'
                  ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <ScrollText size={14} /> {t.matchLog}
            </button>
            <button
              type="button"
              onClick={() => setSideTab('chat')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                sideTab === 'chat'
                  ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <MessageSquare size={14} /> {t.quickChat}
            </button>
          </div>

          {sideTab === 'log' ? (
            <div className="flex-1 overflow-y-auto slim-scroll p-3 space-y-2 text-xs">
              {[...gameState.events].reverse().map((ev) => (
                <div
                  key={ev.seq}
                  className="flex items-start gap-2 pb-2 border-b border-slate-100 dark:border-slate-800/70 last:border-0"
                >
                  <span
                    className="w-2 h-2 rounded-sm mt-1 shrink-0"
                    style={{ backgroundColor: COLOR_HEX[ev.color].main }}
                    aria-hidden="true"
                  />
                  <span className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {formatEventText(ev, lang)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto slim-scroll p-3 space-y-2 text-xs">
                {visibleChat.length === 0 ? (
                  <p className="text-center text-slate-400 py-8">
                    {lang === 'ar' ? 'ابدأ التفاعل برسالة سريعة أو رمز تعبيري.' : 'Send a quick message or reaction.'}
                  </p>
                ) : (
                  visibleChat.map((m) => (
                    <div key={m.id} className="group flex items-start justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800/60">
                      <div className="min-w-0">
                        <span
                          className="font-semibold"
                          style={{ color: m.color ? COLOR_HEX[m.color].main : undefined }}
                        >
                          {m.senderName}:{' '}
                        </span>
                        <span className={m.kind === 'emoji' ? 'text-xl align-middle' : 'text-slate-700 dark:text-slate-200'}>
                          {m.content}
                        </span>
                      </div>
                      {isOnline && (
                        <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setMutedSeats((prev) => {
                                const next = new Set(prev);
                                next.add(m.senderName);
                                return next;
                              })
                            }
                            aria-label={`${t.muteChat} ${m.senderName}`}
                            className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-white"
                          >
                            {t.muteChat}
                          </button>
                          {onReportPlayer && (
                            <button
                              type="button"
                              onClick={() => onReportPlayer(m.senderName)}
                              aria-label={`${t.reportPlayer} ${m.senderName}`}
                              className="text-[11px] text-rose-500 hover:underline"
                            >
                              <Flag size={11} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Quick Emoji Bar */}
              <div className="px-2.5 py-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1 overflow-x-auto">
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => onSendChat('emoji', em)}
                    aria-label={`Send ${em}`}
                    className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-lg transition-transform active:scale-90 shrink-0"
                  >
                    {em}
                  </button>
                ))}
              </div>

              {/* Quick Presets */}
              <div className="px-2.5 pb-2 flex gap-1.5 overflow-x-auto slim-scroll">
                {QUICK_CHAT_PRESETS.slice(0, 5).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSendChat('preset', lang === 'ar' ? preset.ar : preset.en)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors"
                  >
                    {lang === 'ar' ? preset.ar : preset.en}
                  </button>
                ))}
              </div>

              {/* Free Text Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = chatInput.trim();
                  if (!clean) return;
                  onSendChat('text', clean);
                  setChatInput('');
                }}
                className="p-2 border-t border-slate-200 dark:border-slate-800 flex gap-1.5"
              >
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  maxLength={140}
                  placeholder={lang === 'ar' ? 'اكتب رسالة...' : 'Message...'}
                  className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg bg-slate-100 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <button
                  type="submit"
                  aria-label={t.send}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors shrink-0"
                >
                  <Send size={14} />
                </button>
              </form>
            </div>
          )}
        </aside>
      </main>

      {/* Local Pass-The-Device Transition Banner */}
      {showPassDevice && currentPlayer && onConfirmPassDevice && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#161B25] border border-slate-200 dark:border-slate-800 p-6 text-center shadow-2xl animate-soft-enter">
            <div className="flex justify-center mb-3">
              <AvatarGlyph avatarId={currentPlayer.avatarId} color={COLOR_HEX[currentPlayer.color].main} size="lg" />
            </div>
            <h2 className="text-lg font-bold">{t.passDeviceTitle}</h2>
            <p className="mt-1 text-base font-semibold" style={{ color: COLOR_HEX[currentPlayer.color].main }}>
              {currentPlayer.displayName}
            </p>
            <button
              type="button"
              onClick={onConfirmPassDevice}
              className="mt-5 w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold transition-colors"
            >
              {t.passDeviceBtn}
            </button>
          </div>
        </div>
      )}

      {/* Pause Modal (Local / AI) */}
      {gameState.status === 'paused' && onPauseToggle && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#161B25] border border-slate-200 dark:border-slate-800 p-6 text-center shadow-2xl">
            <h2 className="text-xl font-bold mb-5">{t.pause}</h2>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onPauseToggle}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold"
              >
                {t.resume}
              </button>
              <button
                type="button"
                onClick={onRematch}
                className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold"
              >
                {t.newMatch}
              </button>
              <button
                type="button"
                onClick={onLeave}
                className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 font-medium"
              >
                {t.backToLobby}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory / Match Over Modal */}
      {gameState.status === 'finished' && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#161B25] border border-slate-200 dark:border-slate-700 p-6 shadow-2xl animate-soft-enter">
            <div className="text-center mb-5">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-500 mb-3">
                <Trophy size={30} />
              </div>
              <h2 className="text-2xl font-bold">{t.victory}</h2>
              {gameState.winnerTeam !== null ? (
                <p className="text-sm text-amber-600 dark:text-amber-400 font-semibold mt-1">
                  {gameState.winnerTeam === 0 ? t.teamA : t.teamB}
                </p>
              ) : (
                gameState.winnerSeat !== null && (
                  <p
                    className="text-base font-semibold mt-1"
                    style={{ color: COLOR_HEX[gameState.players[gameState.winnerSeat].color].main }}
                  >
                    {gameState.players[gameState.winnerSeat].displayName}
                  </p>
                )
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 mb-6">
              {rankedPlayers.map((p, i) => {
                const tokensHome = p.tokens.filter((tk) => tk.progress >= HOME_FINISH_PROGRESS).length;
                return (
                  <div key={p.seatIndex} className="flex items-center justify-between py-2.5 text-sm">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-bold text-amber-500 w-6">#{i + 1}</span>
                      <span
                        className="w-3 h-3 rounded-sm"
                        style={{ backgroundColor: COLOR_HEX[p.color].main }}
                      />
                      <span className="font-semibold">{p.displayName}</span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {t.home}: {tokensHome}/{p.tokens.length} · {t.captures}: {p.capturesMade}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onRematch}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold transition-colors"
              >
                <RotateCcw size={16} /> {t.rematch}
              </button>
              <button
                type="button"
                onClick={onNewMatch}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold transition-colors"
              >
                {t.newMatch}
              </button>
              <button
                type="button"
                onClick={onLeave}
                className="py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {t.backToLobby}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
