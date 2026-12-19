import { useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  LogOut,
  Play,
  Send,
  Shield,
  Trash2,
  UserMinus,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { COLOR_HEX } from '../game/board.ts';
import type { BotDifficulty, RuleSet } from '../game/types.ts';
import { TRANSLATIONS, type Lang } from '../i18n/translations.ts';
import type { RoomDTO, UserDTO } from '../types/client.ts';
import { AvatarGlyph } from './BrandMark.tsx';

export function RoomLobbyView({
  lang,
  user,
  room,
  onToggleReady,
  onStart,
  onAddBot,
  onKickSeat,
  onTransferHost,
  onUpdateRules,
  onCloseRoom,
  onLeaveRoom,
  onSendChat,
}: {
  lang: Lang;
  user: UserDTO;
  room: RoomDTO;
  onToggleReady: (ready: boolean) => void;
  onStart: () => void;
  onAddBot: (diff: BotDifficulty) => void;
  onKickSeat: (seatIndex: number) => void;
  onTransferHost: (userId: number) => void;
  onUpdateRules: (patch: { rules?: Partial<RuleSet>; maxPlayers?: number }) => void;
  onCloseRoom: () => void;
  onLeaveRoom: () => void;
  onSendChat: (content: string) => void;
}) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [copied, setCopied] = useState(false);
  const [botDiff, setBotDiff] = useState<BotDifficulty>('medium');
  const [chatText, setChatText] = useState('');

  const isHost = room.hostUserId === user.id;
  const mySeat = room.seats.find((s) => s.userId === user.id);
  const allReady = room.seats.every((s) => s.isBot || s.userId === room.hostUserId || s.isReady);
  const canStart =
    isHost &&
    room.seats.length >= 2 &&
    (!room.rules.teamMode || room.seats.length === 4) &&
    allReady;

  const inviteUrl = `${window.location.origin}/?room=${room.code}`;

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored gracefully
    }
  };

  return (
    <div className="w-full max-w-[1120px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header Card */}
      <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {room.mode.toUpperCase()} · {room.isPrivate ? (isAr ? 'غرفة خاصة' : 'Private Room') : isAr ? 'غرفة عامة' : 'Public Room'}
          </div>
          <h1 className="text-2xl font-bold mt-1">{room.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400 text-base tracking-wider">
              {room.code}
            </span>
            <button
              type="button"
              onClick={copyInvite}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold transition-colors"
            >
              {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
              {copied ? t.linkCopied : t.copyLink}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isHost ? (
            <>
              <button
                type="button"
                onClick={onStart}
                disabled={!canStart}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-bold text-sm transition-colors"
              >
                <Play size={16} /> {t.start}
              </button>
              <button
                type="button"
                onClick={onCloseRoom}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-sm font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
              >
                <Trash2 size={15} /> {t.closeRoom}
              </button>
            </>
          ) : (
            mySeat && (
              <button
                type="button"
                onClick={() => onToggleReady(!mySeat.isReady)}
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-colors ${
                  mySeat.isReady
                    ? 'bg-emerald-600 text-white'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                <Check size={16} /> {mySeat.isReady ? t.ready : t.notReady}
              </button>
            )
          )}
          <button
            type="button"
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold"
          >
            <LogOut size={15} /> {t.leaveRoom}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
        {/* Seats Grid */}
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {Array.from({ length: room.maxPlayers }, (_, idx) => {
              const seat = room.seats.find((s) => s.seatIndex === idx);
              if (!seat) {
                return (
                  <div
                    key={idx}
                    className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/50 dark:bg-[#151A24]/50 p-5 flex items-center justify-between gap-3"
                  >
                    <span className="text-sm text-slate-400">
                      {isAr ? `المقعد ${idx + 1} شاغر` : `Seat ${idx + 1} Open`}
                    </span>
                    {isHost && room.allowBots && (
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label="Bot difficulty"
                          value={botDiff}
                          onChange={(e) => setBotDiff(e.target.value as BotDifficulty)}
                          className="text-xs rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1"
                        >
                          <option value="easy">{t.easy}</option>
                          <option value="medium">{t.medium}</option>
                          <option value="hard">{t.hard}</option>
                          <option value="expert">{t.expert}</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => onAddBot(botDiff)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold"
                        >
                          <Bot size={13} /> {t.addBot}
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              const pal = COLOR_HEX[seat.color];
              const isSeatHost = seat.userId === room.hostUserId;

              return (
                <div
                  key={idx}
                  className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarGlyph avatarId={seat.avatarId} color={pal.main} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm truncate">{seat.displayName}</span>
                        {isSeatHost && <Crown size={14} className="text-amber-500 shrink-0" />}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <span style={{ color: pal.main }} className="font-semibold">
                          {isAr ? pal.labelAr : pal.labelEn}
                        </span>
                        <span>·</span>
                        <span>{seat.isReady || isSeatHost ? t.ready : t.notReady}</span>
                        {!seat.isBot && (
                          <>
                            <span>·</span>
                            {seat.isConnected ? (
                              <Wifi size={12} className="text-emerald-500" />
                            ) : (
                              <WifiOff size={12} className="text-rose-500" />
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {isHost && seat.userId !== user.id && (
                    <div className="flex items-center gap-1 shrink-0">
                      {!seat.isBot && seat.userId && (
                        <button
                          type="button"
                          onClick={() => onTransferHost(seat.userId!)}
                          title={t.transferHost}
                          aria-label={t.transferHost}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-amber-500"
                        >
                          <Crown size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onKickSeat(seat.seatIndex)}
                        title={t.kick}
                        aria-label={t.kick}
                        className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-500"
                      >
                        {seat.isBot ? <X size={14} /> : <UserMinus size={14} />}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Host Editable Rules (Locked once started) */}
          <div className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center gap-2 font-bold text-sm">
              <Shield size={16} className="text-amber-500" />
              <span>{isAr ? 'إعدادات وقوانين المباراة' : 'Match Rules'}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <span>{t.ruleThreeSixes}</span>
                <input
                  type="checkbox"
                  disabled={!isHost}
                  checked={room.rules.allowThreeSixesPenalty}
                  onChange={(e) => onUpdateRules({ rules: { allowThreeSixesPenalty: e.target.checked } })}
                />
              </label>
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <span>{t.ruleBonusCapture}</span>
                <input
                  type="checkbox"
                  disabled={!isHost}
                  checked={room.rules.bonusRollOnCapture}
                  onChange={(e) => onUpdateRules({ rules: { bonusRollOnCapture: e.target.checked } })}
                />
              </label>
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <span>{t.ruleBonusHome}</span>
                <input
                  type="checkbox"
                  disabled={!isHost}
                  checked={room.rules.bonusRollOnHome}
                  onChange={(e) => onUpdateRules({ rules: { bonusRollOnHome: e.target.checked } })}
                />
              </label>
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <span>{t.ruleSafeSquares}</span>
                <input
                  type="checkbox"
                  disabled={!isHost}
                  checked={room.rules.enableSafeSquares}
                  onChange={(e) => onUpdateRules({ rules: { enableSafeSquares: e.target.checked } })}
                />
              </label>
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <span>{t.turnTimer}</span>
                <select
                  disabled={!isHost}
                  value={room.rules.turnTimerSeconds}
                  onChange={(e) =>
                    onUpdateRules({
                      rules: { turnTimerSeconds: Number(e.target.value) as 15 | 30 | 45 | 60 },
                    })
                  }
                  className="bg-white dark:bg-slate-900 rounded px-2 py-1"
                >
                  <option value={15}>15s</option>
                  <option value={30}>30s</option>
                  <option value={45}>45s</option>
                  <option value={60}>60s</option>
                </select>
              </label>
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <span>{t.ruleStacking}</span>
                <select
                  disabled={!isHost}
                  value={room.rules.stackingRule}
                  onChange={(e) =>
                    onUpdateRules({
                      rules: { stackingRule: e.target.value as RuleSet['stackingRule'] },
                    })
                  }
                  className="bg-white dark:bg-slate-900 rounded px-2 py-1"
                >
                  <option value="allow">{t.stackAllow}</option>
                  <option value="same_color_shield">{t.stackShield}</option>
                  <option value="block">{t.stackBlock}</option>
                </select>
              </label>
            </div>
          </div>
        </div>

        {/* Room Chat */}
        <aside className="rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200 dark:border-slate-800 flex flex-col h-[360px]">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-bold text-sm">
            {t.quickChat}
          </div>
          <div className="flex-1 overflow-y-auto slim-scroll p-3 space-y-2 text-xs">
            {room.chat.length === 0 ? (
              <p className="text-center text-slate-400 py-8">
                {isAr ? 'تواصل مع اللاعبين داخل الغرفة قبل البداية.' : 'Chat with room members before starting.'}
              </p>
            ) : (
              room.chat.map((m) => (
                <div key={m.id}>
                  <span className="font-semibold" style={{ color: m.color ? COLOR_HEX[m.color].main : undefined }}>
                    {m.senderName}:{' '}
                  </span>
                  <span>{m.content}</span>
                </div>
              ))
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatText.trim()) return;
              onSendChat(chatText.trim());
              setChatText('');
            }}
            className="p-2 border-t border-slate-200 dark:border-slate-800 flex gap-1.5"
          >
            <input
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              maxLength={140}
              placeholder={isAr ? 'اكتب رسالة...' : 'Message...'}
              className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg bg-slate-100 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="submit"
              aria-label={t.send}
              className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-semibold"
            >
              <Send size={14} />
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
