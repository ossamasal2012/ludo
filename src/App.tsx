import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Globe, Moon, Settings, Sun } from 'lucide-react';
import { chooseBotMove } from './game/ai.ts';
import { COLOR_ORDER, HOME_FINISH_PROGRESS } from './game/board.ts';
import { applyMoveToken, applyRollDice, createInitialGameState } from './game/rules.ts';
import {
  DEFAULT_RULES_BY_MODE,
  type BotDifficulty,
  type GameMode,
  type GameState,
  type LegalMove,
  type PlayerColor,
  type RuleSet,
} from './game/types.ts';
import { TRANSLATIONS, type Lang } from './i18n/translations.ts';
import { logOutFirebase, signInWithGoogle } from './lib/firebase.ts';
import { apiRequest, checkBackendAvailable, disconnectSocket, getSocket } from './services/api.ts';
import { soundEngine } from './utils/audio.ts';
import type { ChatMessageDTO, LobbySummaryDTO, RoomDTO, UserDTO } from './types/client.ts';
import { AvatarGlyph, BrandEmblem } from './components/BrandMark.tsx';
import { GameView } from './components/GameView.tsx';
import { LobbyView } from './components/LobbyView.tsx';
import {
  AuthModal,
  CreateRoomModal,
  JoinRoomModal,
  LocalAiSetupModal,
  QuickMatchModal,
} from './components/Modals.tsx';
import { RoomLobbyView } from './components/RoomLobbyView.tsx';
import {
  FriendsView,
  LeaderboardView,
  ProfileView,
  SettingsView,
  TournamentsView,
} from './components/SocialViews.tsx';

type NavView = 'lobby' | 'tournaments' | 'friends' | 'leaderboard' | 'profile' | 'settings' | 'room' | 'game';

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem('ludo_lang');
    return saved === 'en' ? 'en' : 'ar';
  });
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('ludo_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [soundVolume, setSoundVolume] = useState(70);
  const [animationsEnabled, setAnimationsEnabled] = useState(true);

  const [view, setView] = useState<NavView>('lobby');
  const [user, setUser] = useState<UserDTO | null>(null);
  const [summary, setSummary] = useState<LobbySummaryDTO | null>(null);
  const [onlineCount, setOnlineCount] = useState(0);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);

  // Modals
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [joinRoomOpen, setJoinRoomOpen] = useState(false);
  const [setupModal, setSetupModal] = useState<'local' | 'ai' | null>(null);
  const [quickMatchOpen, setQuickMatchOpen] = useState(false);
  const [searchingQueue, setSearchingQueue] = useState(false);
  const [queueInfo, setQueueInfo] = useState<{ waitingCount: number; needed: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Online Room & Game state
  const [activeRoom, setActiveRoom] = useState<RoomDTO | null>(null);
  const [isSpectator, setIsSpectator] = useState(false);

  // Offline Local / AI Game state
  const [localGame, setLocalGame] = useState<GameState | null>(null);
  const [localSource, setLocalSource] = useState<'local' | 'ai'>('ai');
  const [localChat, setLocalChat] = useState<ChatMessageDTO[]>([]);
  const [rolling, setRolling] = useState(false);
  const [showPassDevice, setShowPassDevice] = useState(false);
  const localBotTimerRef = useRef<number | null>(null);
  const recordedLocalMatchIds = useRef<Set<string>>(new Set());

  const t = TRANSLATIONS[lang];

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  // Sync RTL / LTR & HTML lang
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('ludo_lang', lang);
  }, [lang]);

  // Sync Dark / Light theme
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('ludo_theme', theme);
  }, [theme]);

  // Sync audio engine
  useEffect(() => {
    soundEngine.enabled = soundEnabled;
    soundEngine.volume = soundVolume / 100;
  }, [soundEnabled, soundVolume]);

  // Sync body dataset for accessibility & state awareness
  useEffect(() => {
    document.body.dataset.state =
      view === 'game' ? (activeRoom?.gameState?.status ?? localGame?.status ?? 'playing') : view;
  }, [view, activeRoom, localGame]);

  const loadSummary = useCallback(async () => {
    try {
      const res = await apiRequest<LobbySummaryDTO>('/api/lobby/summary');
      setSummary(res);
      setOnlineCount(res.onlineCount);
    } catch {
      // Keep UI usable offline for Local / VS AI modes
    }
  }, []);

  // Initial backend availability & auth bootstrap
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const available = await checkBackendAvailable();
      if (cancelled) return;
      setBackendOnline(available);
      if (!available) return;

      try {
        const res = await apiRequest<{ user: UserDTO | null }>('/api/auth/me');
        if (!cancelled && res.user) {
          setUser(res.user);
          setLang(res.user.settings.language);
          setTheme(res.user.settings.theme);
          setSoundEnabled(res.user.settings.soundEnabled);
          setSoundVolume(res.user.settings.soundVolume);
          setAnimationsEnabled(res.user.settings.animationsEnabled);
        }
      } catch {
        // Offline / unauthenticated
      }
      if (!cancelled) loadSummary();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadSummary]);

  const requireBackend = useCallback((): boolean => {
    if (backendOnline === false) {
      notify(
        lang === 'ar'
          ? 'هذه النسخة مستضافة كموقع ثابت (مثل GitHub Pages). يمكنك اللعب ضد الكمبيوتر أو محلياً، أما اللعب أونلاين فيتطلب تشغيل الخادم.'
          : 'This copy is on a static host (e.g. GitHub Pages). VS AI & Local Play work here; online play requires running the backend server.'
      );
      return false;
    }
    return true;
  }, [backendOnline, lang, notify]);

  // Setup Socket.IO real-time listeners only when backend is live
  useEffect(() => {
    if (backendOnline !== true) return;
    let active = true;
    (async () => {
      const socket = await getSocket();
      if (!active) return;

      const onPresence = (p: { onlineCount: number }) => setOnlineCount(p.onlineCount);
      const onRoomState = (room: RoomDTO) => {
        setActiveRoom(room);
        if (room.status === 'playing' || room.status === 'finished') {
          setView('game');
        } else if (room.status === 'waiting') {
          setView('room');
        }
      };
      const onGameState = (payload: {
        roomCode: string;
        gameState: GameState;
        event?: { type?: string; capturedCount?: number; reachedHome?: boolean };
      }) => {
        setActiveRoom((prev) =>
          prev && prev.code === payload.roomCode ? { ...prev, gameState: payload.gameState } : prev
        );
        if (payload.event?.type === 'roll') {
          setRolling(true);
          soundEngine.playDiceRoll();
          window.setTimeout(() => setRolling(false), 380);
        } else if (payload.event?.type === 'move') {
          if ((payload.event.capturedCount ?? 0) > 0) soundEngine.playCapture();
          else if (payload.event.reachedHome) soundEngine.playHome();
          else soundEngine.playStep();
        }
        if (payload.gameState.status === 'finished') {
          soundEngine.playVictory();
          loadSummary();
        }
      };
      const onChatMsg = (msg: ChatMessageDTO) => {
        setActiveRoom((prev) => (prev ? { ...prev, chat: [...prev.chat.slice(-59), msg] } : prev));
      };
      const onQueueStatus = (q: { waitingCount: number; needed: number }) => setQueueInfo(q);
      const onQueueMatched = async (p: { code: string }) => {
        setSearchingQueue(false);
        setQuickMatchOpen(false);
        soundEngine.playNotification();
        socket.emit('room:subscribe', { code: p.code }, (res: { room?: RoomDTO; isSpectator?: boolean }) => {
          if (res?.room) {
            setActiveRoom(res.room);
            setIsSpectator(Boolean(res.isSpectator));
            setView(res.room.status === 'waiting' ? 'room' : 'game');
          }
        });
      };
      const onInvite = (p: { roomCode: string; fromName: string }) => {
        soundEngine.playNotification();
        notify(lang === 'ar' ? `دعوة من ${p.fromName} للغرفة ${p.roomCode}` : `Invite from ${p.fromName}: ${p.roomCode}`);
        loadSummary();
      };
      const onNotif = () => {
        soundEngine.playNotification();
        loadSummary();
      };
      const onKicked = () => {
        setActiveRoom(null);
        setView('lobby');
        notify(lang === 'ar' ? 'تمت إزالتك من الغرفة.' : 'You were removed from the room.');
      };
      const onClosed = () => {
        setActiveRoom(null);
        setView('lobby');
        notify(lang === 'ar' ? 'تم إغلاق الغرفة.' : 'The room was closed.');
      };

      socket.on('presence:update', onPresence);
      socket.on('room:state', onRoomState);
      socket.on('game:state', onGameState);
      socket.on('room:chat_message', onChatMsg);
      socket.on('queue:status', onQueueStatus);
      socket.on('queue:matched', onQueueMatched);
      socket.on('room:invite', onInvite);
      socket.on('notification:new', onNotif);
      socket.on('room:kicked', onKicked);
      socket.on('room:closed', onClosed);

      return () => {
        socket.off('presence:update', onPresence);
        socket.off('room:state', onRoomState);
        socket.off('game:state', onGameState);
        socket.off('room:chat_message', onChatMsg);
        socket.off('queue:status', onQueueStatus);
        socket.off('queue:matched', onQueueMatched);
        socket.off('room:invite', onInvite);
        socket.off('notification:new', onNotif);
        socket.off('room:kicked', onKicked);
        socket.off('room:closed', onClosed);
      };
    })();
    return () => {
      active = false;
    };
  }, [backendOnline, user?.id, lang, loadSummary, notify]);

  // Handle ?room=CODE invite links and ?autostart=1
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomCode = params.get('room');
    const autostart = params.get('autostart');
    if (roomCode && user) {
      handleJoinOnlineRoom(roomCode.toUpperCase());
    } else if (autostart === '1' && !localGame && !activeRoom) {
      startLocalGame({
        mode: 'classic',
        rules: { ...DEFAULT_RULES_BY_MODE.classic },
        seats: [
          { displayName: lang === 'ar' ? 'أنت' : 'You', color: 'red', isBot: false, botDifficulty: null },
          { displayName: lang === 'ar' ? 'روبوت (متوسط)' : 'Bot (Medium)', color: 'green', isBot: true, botDifficulty: 'medium' },
        ],
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Auth helpers
  const afterAuth = async (nextUser: UserDTO) => {
    setUser(nextUser);
    setLang(nextUser.settings.language);
    setTheme(nextUser.settings.theme);
    await getSocket(true);
    loadSummary();
  };

  const handleLoginEmail = async (email: string, password: string) => {
    const res = await apiRequest<{ user: UserDTO }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    await afterAuth(res.user);
  };

  const handleRegisterEmail = async (email: string, password: string, displayName: string) => {
    const res = await apiRequest<{ user: UserDTO }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName }),
    });
    await afterAuth(res.user);
  };

  const handleGoogleSignIn = async () => {
    const cred = await signInWithGoogle();
    const token = await cred.user.getIdToken();
    const res = await apiRequest<{ user: UserDTO }>('/api/auth/firebase', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    await afterAuth(res.user);
  };

  const handleGuestSignIn = async (displayName?: string) => {
    const res = await apiRequest<{ user: UserDTO }>('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ displayName }),
    });
    await afterAuth(res.user);
  };

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await logOutFirebase().catch(() => {});
    disconnectSocket();
    setUser(null);
    setActiveRoom(null);
    setView('lobby');
    loadSummary();
  };

  // Online room helpers
  const handleCreateOnlineRoom = async (payload: {
    name: string;
    mode: GameMode;
    maxPlayers: number;
    hostColor: PlayerColor;
    isPrivate: boolean;
    password?: string;
    allowSpectators: boolean;
    allowBots: boolean;
    rules: RuleSet;
  }) => {
    if (!user) {
      setAuthModalOpen(true);
      throw new Error(lang === 'ar' ? 'يرجى تسجيل الدخول أولاً.' : 'Please sign in first.');
    }
    const res = await apiRequest<{ room: RoomDTO }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const socket = await getSocket();
    socket.emit('room:subscribe', { code: res.room.code });
    setActiveRoom(res.room);
    setIsSpectator(false);
    setLocalGame(null);
    setView('room');
  };

  const handleJoinOnlineRoom = async (code: string, password?: string, spectate = false) => {
    if (!user) {
      setAuthModalOpen(true);
      throw new Error(lang === 'ar' ? 'يرجى تسجيل الدخول أولاً.' : 'Please sign in first.');
    }
    const socket = await getSocket();
    return new Promise<void>((resolve, reject) => {
      socket.emit(
        'room:join',
        { code: code.toUpperCase(), password, spectate },
        (res: { ok?: boolean; error?: string; room?: RoomDTO; isSpectator?: boolean }) => {
          if (res?.error) {
            notify(res.error);
            reject(new Error(res.error));
            return;
          }
          if (res?.room) {
            setActiveRoom(res.room);
            setIsSpectator(Boolean(res.isSpectator));
            setLocalGame(null);
            setView(res.room.status === 'waiting' ? 'room' : 'game');
          }
          resolve();
        }
      );
    });
  };

  // Offline Local / VS AI Engine
  const startLocalGame = (config: {
    mode: GameMode;
    rules: RuleSet;
    seats: Array<{ displayName: string; color: PlayerColor; isBot: boolean; botDifficulty: BotDifficulty | null }>;
  }) => {
    const initial = createInitialGameState(`local-${Date.now()}`, config.seats, config.rules);
    setActiveRoom(null);
    setIsSpectator(false);
    setLocalSource(config.seats.some((s) => s.isBot) ? 'ai' : 'local');
    setLocalChat([]);
    setLocalGame(initial);
    setShowPassDevice(false);
    setView('game');
  };

  // Drive local AI bot turns cleanly
  useEffect(() => {
    if (localBotTimerRef.current) {
      window.clearTimeout(localBotTimerRef.current);
      localBotTimerRef.current = null;
    }
    if (!localGame || activeRoom || localGame.status !== 'active' || view !== 'game') return;
    const current = localGame.players[localGame.currentTurnSeat];
    if (!current?.isBot) return;

    const delay = localGame.rules.mode === 'quick' ? 450 : 720;
    localBotTimerRef.current = window.setTimeout(() => {
      setLocalGame((prev) => {
        if (!prev || prev.status !== 'active') return prev;
        const p = prev.players[prev.currentTurnSeat];
        if (!p?.isBot) return prev;
        if (prev.phase === 'await_roll') {
          const die = Math.floor(Math.random() * 6) + 1;
          setRolling(true);
          soundEngine.playDiceRoll();
          window.setTimeout(() => setRolling(false), 320);
          return applyRollDice(prev, p.seatIndex, die).state;
        }
        if (prev.phase === 'await_move') {
          const chosen = chooseBotMove(prev, p.botDifficulty ?? 'medium');
          if (!chosen) return prev;
          const res = applyMoveToken(prev, p.seatIndex, chosen.tokenIndex, chosen.ownerSeat);
          if (res.capturedCount > 0) soundEngine.playCapture();
          else if (res.reachedHome) soundEngine.playHome();
          else soundEngine.playStep();
          if (res.state.status === 'finished') soundEngine.playVictory();
          return res.state;
        }
        return prev;
      });
    }, delay);

    return () => {
      if (localBotTimerRef.current) window.clearTimeout(localBotTimerRef.current);
    };
  }, [localGame, activeRoom, view]);

  // Persist finished local/AI match stats if user is signed in
  useEffect(() => {
    if (!localGame || localGame.status !== 'finished' || !user) return;
    if (recordedLocalMatchIds.current.has(localGame.matchId)) return;
    recordedLocalMatchIds.current.add(localGame.matchId);

    const p0 = localGame.players[0];
    const durationSeconds = Math.max(1, Math.round(((localGame.endedAtMs ?? Date.now()) - localGame.startedAtMs) / 1000));
    const won = localGame.winnerTeam !== null ? p0.teamIndex === localGame.winnerTeam : localGame.winnerSeat === 0;
    const hasHardOrExpert = localGame.players.some((p) => p.isBot && (p.botDifficulty === 'hard' || p.botDifficulty === 'expert'));
    const hasExpert = localGame.players.some((p) => p.isBot && p.botDifficulty === 'expert');

    apiRequest<{ user?: UserDTO }>('/api/matches/record-local', {
      method: 'POST',
      body: JSON.stringify({
        mode: localGame.rules.mode,
        source: localSource,
        won,
        tokensHome: p0.tokens.filter((tk) => tk.progress >= HOME_FINISH_PROGRESS).length,
        capturesMade: p0.capturesMade,
        timesCaptured: p0.timesCaptured,
        durationSeconds,
        turnCount: localGame.turnCount,
        color: p0.color,
        rank: p0.finishedRank ?? localGame.players.length,
        beatHardOrExpertBot: hasHardOrExpert,
        beatExpertBot: hasExpert,
        players: localGame.players.map((p) => ({
          displayName: p.displayName,
          color: p.color,
          isBot: p.isBot,
          botDifficulty: p.botDifficulty,
          rank: p.finishedRank ?? localGame.players.length,
          tokensHome: p.tokens.filter((tk) => tk.progress >= HOME_FINISH_PROGRESS).length,
          capturesMade: p.capturesMade,
        })),
      }),
    })
      .then((res) => {
        if (res.user) setUser(res.user);
        loadSummary();
      })
      .catch(() => {});
  }, [localGame, localSource, user, loadSummary]);

  const handleRollAction = async () => {
    if (activeRoom && activeRoom.gameState) {
      const socket = await getSocket();
      socket.emit(
        'game:roll',
        { code: activeRoom.code, expectedSeq: activeRoom.gameState.actionSeq },
        (res: { error?: string }) => {
          if (res?.error) notify(res.error);
        }
      );
      return;
    }
    if (!localGame) return;
    const prevSeat = localGame.currentTurnSeat;
    const die = Math.floor(Math.random() * 6) + 1;
    setRolling(true);
    soundEngine.playDiceRoll();
    window.setTimeout(() => {
      setRolling(false);
      setLocalGame((prev) => {
        if (!prev || prev.status !== 'active' || prev.phase !== 'await_roll') return prev;
        const next = applyRollDice(prev, prev.currentTurnSeat, die).state;
        if (localSource === 'local' && next.currentTurnSeat !== prevSeat && !next.players[next.currentTurnSeat]?.isBot) {
          setShowPassDevice(true);
        }
        return next;
      });
    }, 300);
  };

  const handleSelectMove = async (move: LegalMove) => {
    if (activeRoom && activeRoom.gameState) {
      const socket = await getSocket();
      socket.emit(
        'game:move',
        {
          code: activeRoom.code,
          tokenIndex: move.tokenIndex,
          ownerSeat: move.ownerSeat,
          expectedSeq: activeRoom.gameState.actionSeq,
        },
        (res: { error?: string }) => {
          if (res?.error) notify(res.error);
        }
      );
      return;
    }
    if (!localGame) return;
    const prevSeat = localGame.currentTurnSeat;
    setLocalGame((prev) => {
      if (!prev) return prev;
      const res = applyMoveToken(prev, prev.currentTurnSeat, move.tokenIndex, move.ownerSeat);
      if (res.capturedCount > 0) soundEngine.playCapture();
      else if (res.reachedHome) soundEngine.playHome();
      else soundEngine.playStep();
      if (res.state.status === 'finished') soundEngine.playVictory();
      else if (localSource === 'local' && res.state.currentTurnSeat !== prevSeat && !res.state.players[res.state.currentTurnSeat]?.isBot) {
        setShowPassDevice(true);
      }
      return res.state;
    });
  };

  const persistSetting = async (patch: Record<string, unknown>) => {
    if (!user) return;
    try {
      const res = await apiRequest<{ user: UserDTO }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setUser(res.user);
    } catch {
      // ignore if offline
    }
  };

  // Active GameView Render
  if (view === 'game' && (activeRoom?.gameState || localGame)) {
    const isOnline = Boolean(activeRoom?.gameState);
    const gs = activeRoom?.gameState ?? localGame!;
    const mySeatIndex =
      isOnline && user ? (activeRoom?.seats.find((s) => s.userId === user.id)?.seatIndex ?? null) : null;

    return (
      <>
        <GameView
          lang={lang}
          gameState={gs}
          modeLabel={
            isOnline
              ? activeRoom!.name
              : localSource === 'ai'
                ? t.vsAi
                : t.localPlay
          }
          isOnline={isOnline}
          isSpectator={isOnline && isSpectator}
          mySeatIndex={mySeatIndex}
          roomCode={activeRoom?.code}
          spectatorCount={activeRoom?.spectatorCount}
          chatMessages={isOnline ? (activeRoom?.chat ?? []) : localChat}
          boardTheme={user?.profile.boardTheme ?? 'royal_walnut'}
          tokenStyle={user?.profile.tokenStyle ?? 'classic_pawn'}
          diceSkin={user?.profile.diceSkin ?? 'ivory'}
          soundEnabled={soundEnabled}
          animationsEnabled={animationsEnabled}
          rolling={rolling}
          showPassDevice={!isOnline && showPassDevice}
          onConfirmPassDevice={() => setShowPassDevice(false)}
          onToggleSound={() => setSoundEnabled((v) => !v)}
          onRollDice={handleRollAction}
          onSelectMove={handleSelectMove}
          onSendChat={async (kind, content) => {
            if (isOnline && activeRoom) {
              const socket = await getSocket();
              socket.emit('room:chat', { code: activeRoom.code, kind, content });
            } else {
              const curr = gs.players[gs.currentTurnSeat];
              setLocalChat((prev) => [
                ...prev.slice(-40),
                {
                  id: String(Date.now()),
                  senderUserId: null,
                  senderName: curr?.displayName ?? 'Player',
                  color: curr?.color ?? null,
                  kind,
                  content,
                  timestamp: Date.now(),
                },
              ]);
            }
          }}
          onLeave={async () => {
            if (isOnline && activeRoom) {
              const socket = await getSocket();
              socket.emit('room:leave', { code: activeRoom.code });
              setActiveRoom(null);
            } else {
              setLocalGame(null);
            }
            setView('lobby');
            loadSummary();
          }}
          onRematch={async () => {
            if (isOnline && activeRoom) {
              const socket = await getSocket();
              socket.emit('room:rematch', { code: activeRoom.code }, (res: { error?: string }) => {
                if (res?.error) notify(res.error);
              });
            } else if (localGame) {
              startLocalGame({
                mode: localGame.rules.mode,
                rules: localGame.rules,
                seats: localGame.players.map((p) => ({
                  displayName: p.displayName,
                  color: p.color,
                  isBot: p.isBot,
                  botDifficulty: p.botDifficulty,
                })),
              });
            }
          }}
          onNewMatch={() => {
            if (isOnline) {
              setActiveRoom(null);
              setView('lobby');
              setCreateRoomOpen(true);
            } else {
              setSetupModal(localSource);
            }
          }}
          onPauseToggle={
            !isOnline
              ? () =>
                  setLocalGame((prev) =>
                    prev
                      ? { ...prev, status: prev.status === 'paused' ? 'active' : 'paused' }
                      : prev
                  )
              : undefined
          }
          onReportPlayer={
            isOnline && user
              ? async (reportedName) => {
                  await apiRequest('/api/reports', {
                    method: 'POST',
                    body: JSON.stringify({
                      roomCode: activeRoom?.code ?? null,
                      reason: 'chat_conduct',
                      details: `Reported player: ${reportedName}`,
                    }),
                  });
                  notify(lang === 'ar' ? 'تم إرسال البلاغ.' : 'Report submitted.');
                }
              : undefined
          }
        />
        {toast && (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-xl">
            {toast}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F3EF] dark:bg-[#0D1015] text-[#14171D] dark:text-[#F1F3F5]">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-white/95 dark:bg-[#11151D]/95 border-b border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-8">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => setView('lobby')}
          className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight whitespace-nowrap shrink-0"
        >
          <BrandEmblem size={30} />
          <span style={{ fontFamily: 'Fraunces, Cairo, serif' }}>LUDO</span>
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          {(
            [
              { id: 'lobby', label: t.navLobby },
              { id: 'tournaments', label: t.navTournaments },
              { id: 'friends', label: t.navFriends },
              { id: 'leaderboard', label: t.navLeaderboard },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 dark:hover:text-white ${
                view === item.id ? 'text-amber-600 dark:text-amber-400 font-bold' : ''
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Single compact utility/account cluster */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = lang === 'ar' ? 'en' : 'ar';
              setLang(next);
              persistSetting({ language: next });
            }}
            aria-label="Toggle language"
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
          >
            <Globe size={17} />
          </button>
          <button
            type="button"
            onClick={() => {
              const next = theme === 'dark' ? 'light' : 'dark';
              setTheme(next);
              persistSetting({ theme: next });
            }}
            aria-label="Toggle theme"
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          {user && (
            <button
              type="button"
              onClick={() => setView('settings')}
              aria-label={t.notifications}
              className="relative p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <Bell size={17} />
              {(summary?.unreadNotifications ?? 0) > 0 && (
                <span className="absolute top-1.5 end-1.5 w-2 h-2 rounded-full bg-amber-500" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setView('settings')}
            aria-label={t.navSettings}
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hidden sm:inline-flex"
          >
            <Settings size={17} />
          </button>
          {user ? (
            <button
              type="button"
              onClick={() => setView('profile')}
              className="inline-flex items-center gap-2 ps-1 pe-2.5 py-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <AvatarGlyph avatarId={user.profile.avatarId} frameId={user.profile.frameId} size="sm" />
              <span className="hidden lg:inline text-xs font-semibold truncate max-w-[100px]">
                {user.profile.displayName}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (requireBackend()) setAuthModalOpen(true);
              }}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0"
            >
              {t.signIn}
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-20 md:pb-10">
        {view === 'lobby' && (
          <LobbyView
            lang={lang}
            user={user}
            summary={summary}
            onlineCount={onlineCount}
            onQuickMatch={() => {
              if (!requireBackend()) return;
              if (user) setQuickMatchOpen(true);
              else setAuthModalOpen(true);
            }}
            onCreateRoom={() => {
              if (!requireBackend()) return;
              if (user) setCreateRoomOpen(true);
              else setAuthModalOpen(true);
            }}
            onJoinByCode={() => {
              if (!requireBackend()) return;
              if (user) setJoinRoomOpen(true);
              else setAuthModalOpen(true);
            }}
            onLocalPlay={() => setSetupModal('local')}
            onVsAi={() => setSetupModal('ai')}
            onJoinRoom={(r) => handleJoinOnlineRoom(r.code).catch(() => {})}
            onSpectateRoom={(r) => handleJoinOnlineRoom(r.code, undefined, true).catch(() => {})}
            onOpenTournaments={() => setView('tournaments')}
            onOpenFriends={() => setView('friends')}
            onOpenLeaderboard={() => setView('leaderboard')}
            onOpenProfile={() => setView('profile')}
          />
        )}

        {view === 'room' && activeRoom && user && (
          <RoomLobbyView
            lang={lang}
            user={user}
            room={activeRoom}
            onToggleReady={async (ready) => {
              const socket = await getSocket();
              socket.emit('room:ready', { code: activeRoom.code, ready });
            }}
            onStart={async () => {
              const socket = await getSocket();
              socket.emit('room:start', { code: activeRoom.code }, (res: { error?: string }) => {
                if (res?.error) notify(res.error);
              });
            }}
            onAddBot={async (difficulty) => {
              const socket = await getSocket();
              socket.emit('room:add_bot', { code: activeRoom.code, difficulty }, (res: { error?: string }) => {
                if (res?.error) notify(res.error);
              });
            }}
            onKickSeat={async (seatIndex) => {
              const socket = await getSocket();
              socket.emit('room:kick', { code: activeRoom.code, seatIndex });
            }}
            onTransferHost={async (targetUserId) => {
              const socket = await getSocket();
              socket.emit('room:transfer_host', { code: activeRoom.code, targetUserId });
            }}
            onUpdateRules={async (patch) => {
              const socket = await getSocket();
              socket.emit('room:update_rules', { code: activeRoom.code, ...patch });
            }}
            onCloseRoom={async () => {
              const socket = await getSocket();
              socket.emit('room:close', { code: activeRoom.code });
              setActiveRoom(null);
              setView('lobby');
            }}
            onLeaveRoom={async () => {
              const socket = await getSocket();
              socket.emit('room:leave', { code: activeRoom.code });
              setActiveRoom(null);
              setView('lobby');
            }}
            onSendChat={async (content) => {
              const socket = await getSocket();
              socket.emit('room:chat', { code: activeRoom.code, kind: 'text', content });
            }}
          />
        )}

        {view === 'tournaments' && (
          <TournamentsView
            lang={lang}
            user={user}
            onRequireAuth={() => setAuthModalOpen(true)}
            onOpenRoom={(code) => handleJoinOnlineRoom(code).catch(() => {})}
          />
        )}

        {view === 'friends' && (
          <FriendsView
            lang={lang}
            user={user}
            activeRoomCode={activeRoom?.code ?? null}
            onRequireAuth={() => setAuthModalOpen(true)}
          />
        )}

        {view === 'leaderboard' && <LeaderboardView lang={lang} user={user} />}

        {view === 'profile' && (
          <ProfileView
            lang={lang}
            user={user}
            achievements={summary?.achievements ?? []}
            onUserUpdated={setUser}
            onRequireAuth={() => setAuthModalOpen(true)}
          />
        )}

        {view === 'settings' && (
          <SettingsView
            lang={lang}
            theme={theme}
            soundEnabled={soundEnabled}
            soundVolume={soundVolume}
            animationsEnabled={animationsEnabled}
            user={user}
            onChangeLang={(l) => {
              setLang(l);
              persistSetting({ language: l });
            }}
            onChangeTheme={(th) => {
              setTheme(th);
              persistSetting({ theme: th });
            }}
            onChangeSound={(en) => {
              setSoundEnabled(en);
              persistSetting({ soundEnabled: en });
            }}
            onChangeVolume={(v) => {
              setSoundVolume(v);
              persistSetting({ soundVolume: v });
            }}
            onChangeAnimations={(en) => {
              setAnimationsEnabled(en);
              persistSetting({ animationsEnabled: en });
            }}
            onUserUpdated={setUser}
            onLogout={handleLogout}
          />
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 dark:bg-[#11151D]/95 border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 text-[11px] font-medium">
        {(
          [
            { id: 'lobby', label: t.navLobby },
            { id: 'tournaments', label: t.navTournaments },
            { id: 'friends', label: t.navFriends },
            { id: 'leaderboard', label: t.navLeaderboard },
            { id: 'settings', label: t.navSettings },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setView(item.id)}
            className={`flex items-center justify-center truncate px-1 ${
              view === item.id ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-slate-500'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* Modals */}
      {authModalOpen && (
        <AuthModal
          lang={lang}
          onClose={() => setAuthModalOpen(false)}
          onLoginEmail={handleLoginEmail}
          onRegisterEmail={handleRegisterEmail}
          onGoogleSignIn={handleGoogleSignIn}
          onGuestSignIn={handleGuestSignIn}
        />
      )}

      {createRoomOpen && (
        <CreateRoomModal
          lang={lang}
          defaultName={
            user
              ? lang === 'ar'
                ? `غرفة ${user.profile.displayName}`
                : `${user.profile.displayName}'s Room`
              : 'LUDO Room'
          }
          onClose={() => setCreateRoomOpen(false)}
          onSubmit={handleCreateOnlineRoom}
        />
      )}

      {joinRoomOpen && (
        <JoinRoomModal
          lang={lang}
          onClose={() => setJoinRoomOpen(false)}
          onJoin={(code, pw) => handleJoinOnlineRoom(code, pw)}
        />
      )}

      {setupModal && (
        <LocalAiSetupModal
          lang={lang}
          kind={setupModal}
          userDisplayName={user?.profile.displayName ?? (lang === 'ar' ? 'اللاعب 1' : 'Player 1')}
          onClose={() => setSetupModal(null)}
          onStart={startLocalGame}
        />
      )}

      {quickMatchOpen && (
        <QuickMatchModal
          lang={lang}
          searching={searchingQueue}
          waitingInfo={queueInfo}
          onStartSearch={async (mode, maxPlayers) => {
            const socket = await getSocket();
            setSearchingQueue(true);
            setQueueInfo({ waitingCount: 1, needed: maxPlayers });
            socket.emit('queue:join', { mode, maxPlayers }, (res: { error?: string; waitingCount?: number }) => {
              if (res?.error) {
                setSearchingQueue(false);
                notify(res.error);
                return;
              }
              setQueueInfo({ waitingCount: res?.waitingCount ?? 1, needed: maxPlayers });
            });
          }}
          onCancel={async () => {
            const socket = await getSocket();
            socket.emit('queue:leave');
            setSearchingQueue(false);
            setQueueInfo(null);
          }}
          onClose={() => setQuickMatchOpen(false)}
        />
      )}

      {toast && (
        <div className="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
