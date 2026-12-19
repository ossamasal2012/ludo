import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { eq, and } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  matchActions,
  matchPlayers,
  matchResults,
  matches,
  notifications,
  playerStatistics,
  roomPlayers,
  rooms,
  tournamentMatches,
  tournamentParticipants,
  tournaments,
  userProfiles,
} from '../db/schema.ts';
import { chooseBotMove } from '../game/ai.ts';
import { COLOR_ORDER, HOME_FINISH_PROGRESS, TEAM_BY_COLOR } from '../game/board.ts';
import {
  applyForfeitPlayer,
  applyMoveToken,
  applyRollDice,
  computeEloDeltas,
  createInitialGameState,
} from '../game/rules.ts';
import {
  DEFAULT_RULES_BY_MODE,
  type BotDifficulty,
  type GameMode,
  type GameState,
  type PlayerColor,
  type RuleSet,
} from '../game/types.ts';
import {
  SESSION_COOKIE_NAME,
  hashPassword,
  parseCookieHeader,
  resolveUserByTokenOrCookie,
  verifyPassword,
  type AuthUserBundle,
} from './auth.ts';
import { applyMatchOutcomeToUser } from './statsService.ts';

export interface LiveSeat {
  seatIndex: number;
  userId: number | null;
  isBot: boolean;
  botDifficulty: BotDifficulty | null;
  displayName: string;
  avatarId: string;
  color: PlayerColor;
  teamIndex: number | null;
  isReady: boolean;
  isConnected: boolean;
}

export interface LiveChatMessage {
  id: string;
  senderUserId: number | null;
  senderName: string;
  color: PlayerColor | null;
  kind: 'preset' | 'text' | 'emoji';
  content: string;
  timestamp: number;
}

export interface LiveRoom {
  dbId: number;
  code: string;
  name: string;
  hostUserId: number;
  mode: GameMode;
  maxPlayers: number;
  isPrivate: boolean;
  hasPassword: boolean;
  allowSpectators: boolean;
  allowBots: boolean;
  status: 'waiting' | 'playing' | 'finished' | 'closed';
  rules: RuleSet;
  seats: LiveSeat[];
  spectators: Map<number, { userId: number; displayName: string; avatarId: string }>;
  chat: LiveChatMessage[];
  activeMatchDbId: number | null;
  gameState: GameState | null;
  tournamentMatchId: number | null;
  turnTimer: NodeJS.Timeout | null;
  botTimer: NodeJS.Timeout | null;
  disconnectTimers: Map<number, NodeJS.Timeout>;
}

interface QueueEntry {
  userId: number;
  displayName: string;
  avatarId: string;
  preferredColor: PlayerColor;
  mode: GameMode;
  maxPlayers: number;
  rules: RuleSet;
  joinedAtMs: number;
  socketId: string;
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

export function serializeRoom(room: LiveRoom) {
  return {
    code: room.code,
    name: room.name,
    hostUserId: room.hostUserId,
    mode: room.mode,
    maxPlayers: room.maxPlayers,
    isPrivate: room.isPrivate,
    hasPassword: room.hasPassword,
    allowSpectators: room.allowSpectators,
    allowBots: room.allowBots,
    status: room.status,
    rules: room.rules,
    seats: [...room.seats].sort((a, b) => a.seatIndex - b.seatIndex),
    spectatorCount: room.spectators.size,
    chat: room.chat.slice(-40),
    activeMatchDbId: room.activeMatchDbId,
    gameState: room.gameState,
    tournamentMatchId: room.tournamentMatchId,
  };
}

class LudoGameManager {
  io: SocketIOServer | null = null;
  private onlineUsers = new Map<number, Set<string>>(); // userId -> socketIds
  private userRooms = new Map<number, string>(); // userId -> active roomCode
  private roomsByCode = new Map<string, LiveRoom>();
  private queue = new Map<string, QueueEntry>(); // userId key -> QueueEntry
  private socketCooldowns = new Map<string, number>();

  init(httpServer: HttpServer): SocketIOServer {
    const io = new SocketIOServer(httpServer, {
      path: '/socket.io/',
      cors: {
        origin: true,
        credentials: true,
      },
      pingTimeout: 20000,
      pingInterval: 10000,
    });

    io.use(async (socket, next) => {
      try {
        const authToken =
          typeof socket.handshake.auth?.token === 'string'
            ? `Bearer ${socket.handshake.auth.token}`
            : undefined;
        const cookieToken = parseCookieHeader(socket.handshake.headers.cookie, SESSION_COOKIE_NAME);
        const user = await resolveUserByTokenOrCookie(authToken, cookieToken);
        if (!user) {
          socket.data.user = null;
          next();
          return;
        }
        socket.data.user = user;
        next();
      } catch (err) {
        console.error('Socket auth error:', err);
        socket.data.user = null;
        next();
      }
    });

    io.on('connection', (socket) => this.handleConnection(socket));
    this.io = io;
    return io;
  }

  getOnlineUserIds(): number[] {
    return Array.from(this.onlineUsers.keys());
  }

  getOnlineCount(): number {
    return this.onlineUsers.size;
  }

  isUserOnline(userId: number): boolean {
    return (this.onlineUsers.get(userId)?.size ?? 0) > 0;
  }

  emitToUser(userId: number, event: string, payload: unknown): void {
    const sockets = this.onlineUsers.get(userId);
    if (!sockets || !this.io) return;
    for (const sid of sockets) {
      this.io.to(sid).emit(event, payload);
    }
  }

  getPublicWaitingRooms() {
    const list: ReturnType<typeof serializeRoom>[] = [];
    for (const room of this.roomsByCode.values()) {
      if (!room.isPrivate && (room.status === 'waiting' || (room.status === 'playing' && room.allowSpectators))) {
        list.push(serializeRoom(room));
      }
    }
    return list;
  }

  getSpectatableMatches() {
    const list: ReturnType<typeof serializeRoom>[] = [];
    for (const room of this.roomsByCode.values()) {
      if (room.status === 'playing' && room.allowSpectators && room.gameState) {
        list.push(serializeRoom(room));
      }
    }
    return list;
  }

  private checkRateLimit(socketId: string, minIntervalMs: number): boolean {
    const now = Date.now();
    const last = this.socketCooldowns.get(socketId) ?? 0;
    if (now - last < minIntervalMs) return false;
    this.socketCooldowns.set(socketId, now);
    return true;
  }

  private broadcastPresence(): void {
    if (!this.io) return;
    this.io.emit('presence:update', {
      onlineCount: this.onlineUsers.size,
    });
  }

  private async handleConnection(socket: Socket): Promise<void> {
    const user: AuthUserBundle | null = socket.data.user ?? null;

    if (user) {
      const existing = this.onlineUsers.get(user.id) ?? new Set<string>();
      existing.add(socket.id);
      this.onlineUsers.set(user.id, existing);
      socket.emit('presence:update', { onlineCount: this.onlineUsers.size });
      this.broadcastPresence();

      // Auto-rejoin active room if disconnected earlier
      const activeCode = this.userRooms.get(user.id);
      if (activeCode) {
        const room = this.roomsByCode.get(activeCode);
        if (room && room.status !== 'closed') {
          this.handleUserReconnected(socket, user, room);
        }
      }
    } else {
      socket.emit('presence:update', { onlineCount: this.onlineUsers.size });
    }

    socket.on('room:subscribe', async (payload: { code?: string }, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      const code = String(payload?.code ?? '').trim().toUpperCase();
      if (!code) return cb?.({ error: 'Invalid room code.' });
      const room = await this.ensureRoomLoaded(code);
      if (!room || room.status === 'closed') return cb?.({ error: 'Room not found.' });

      const isMember = currentUser ? room.seats.some((s) => s.userId === currentUser.id) : false;
      if (!isMember && (!room.allowSpectators || !currentUser)) {
        return cb?.({ error: 'Not authorized to view this room.' });
      }
      socket.join(`room:${code}`);
      if (!isMember && currentUser) {
        room.spectators.set(currentUser.id, {
          userId: currentUser.id,
          displayName: currentUser.profile.displayName,
          avatarId: currentUser.profile.avatarId,
        });
        this.emitRoomState(room);
      } else if (isMember && currentUser) {
        this.handleUserReconnected(socket, currentUser, room);
      }
      cb?.({ ok: true, room: serializeRoom(room), isSpectator: !isMember });
    });

    socket.on('room:join', async (payload: { code?: string; password?: string; spectate?: boolean }, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const res = await this.joinRoom(socket, currentUser, code, payload?.password, Boolean(payload?.spectate));
      cb?.(res);
    });

    socket.on('room:leave', async (payload: { code?: string }, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      await this.leaveRoom(socket, currentUser, code);
      cb?.({ ok: true });
    });

    socket.on('room:ready', async (payload: { code?: string; ready?: boolean }, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = this.roomsByCode.get(code);
      if (!room || room.status !== 'waiting') return cb?.({ error: 'Room not waiting.' });
      const seat = room.seats.find((s) => s.userId === currentUser.id);
      if (!seat) return cb?.({ error: 'Not a seated player.' });
      seat.isReady = Boolean(payload?.ready);
      await db
        .update(roomPlayers)
        .set({ isReady: seat.isReady })
        .where(and(eq(roomPlayers.roomId, room.dbId), eq(roomPlayers.seatIndex, seat.seatIndex)));
      this.emitRoomState(room);
      cb?.({ ok: true });
    });

    socket.on('room:update_rules', async (payload: { code?: string; rules?: Partial<RuleSet>; maxPlayers?: number; name?: string }, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = this.roomsByCode.get(code);
      if (!room) return cb?.({ error: 'Room not found.' });
      if (room.hostUserId !== currentUser.id) return cb?.({ error: 'Host only.' });
      if (room.status !== 'waiting') return cb?.({ error: 'Cannot change rules after match starts.' });

      if (payload.maxPlayers && [2, 3, 4].includes(payload.maxPlayers)) {
        if (room.seats.length > payload.maxPlayers) {
          return cb?.({ error: 'Remove extra players before reducing seats.' });
        }
        room.maxPlayers = payload.maxPlayers;
      }
      if (payload.name && payload.name.trim().length >= 2) {
        room.name = payload.name.trim().slice(0, 48);
      }
      if (payload.rules) {
        room.rules = {
          ...room.rules,
          ...payload.rules,
          mode: room.mode,
          teamMode: room.mode === 'team' ? true : Boolean(payload.rules.teamMode),
          turnTimerSeconds: ([15, 30, 45, 60].includes(Number(payload.rules.turnTimerSeconds))
            ? Number(payload.rules.turnTimerSeconds)
            : room.rules.turnTimerSeconds) as 15 | 30 | 45 | 60,
        };
      }
      await db
        .update(rooms)
        .set({ name: room.name, maxPlayers: room.maxPlayers, rulesJson: room.rules, updatedAt: new Date() })
        .where(eq(rooms.id, room.dbId));
      this.emitRoomState(room);
      cb?.({ ok: true });
    });

    socket.on('room:add_bot', async (payload: { code?: string; difficulty?: BotDifficulty }, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = this.roomsByCode.get(code);
      if (!room || room.status !== 'waiting') return cb?.({ error: 'Room not waiting.' });
      if (room.hostUserId !== currentUser.id) return cb?.({ error: 'Host only.' });
      if (!room.allowBots) return cb?.({ error: 'Bots disabled in this room.' });
      if (room.seats.length >= room.maxPlayers) return cb?.({ error: 'Room is full.' });

      const diff: BotDifficulty = ['easy', 'medium', 'hard', 'expert'].includes(String(payload?.difficulty))
        ? (payload.difficulty as BotDifficulty)
        : 'medium';
      const usedSeats = new Set(room.seats.map((s) => s.seatIndex));
      let seatIdx = 0;
      while (usedSeats.has(seatIdx)) seatIdx++;
      const usedColors = new Set(room.seats.map((s) => s.color));
      const color = COLOR_ORDER.find((c) => !usedColors.has(c)) ?? 'blue';
      const botLabel = diff === 'easy' ? 'Easy' : diff === 'hard' ? 'Hard' : diff === 'expert' ? 'Expert' : 'Medium';

      const newSeat: LiveSeat = {
        seatIndex: seatIdx,
        userId: null,
        isBot: true,
        botDifficulty: diff,
        displayName: `Bot (${botLabel})`,
        avatarId: 'cpu',
        color,
        teamIndex: room.rules.teamMode ? TEAM_BY_COLOR[color] : null,
        isReady: true,
        isConnected: true,
      };
      room.seats.push(newSeat);
      await db.insert(roomPlayers).values({
        roomId: room.dbId,
        userId: null,
        isBot: true,
        botDifficulty: diff,
        displayName: newSeat.displayName,
        avatarId: newSeat.avatarId,
        color,
        teamIndex: newSeat.teamIndex,
        seatIndex: seatIdx,
        isReady: true,
        isConnected: true,
      });
      this.emitRoomState(room);
      cb?.({ ok: true });
    });

    socket.on('room:kick', async (payload: { code?: string; seatIndex?: number }, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = this.roomsByCode.get(code);
      if (!room || room.status !== 'waiting') return cb?.({ error: 'Room not waiting.' });
      if (room.hostUserId !== currentUser.id) return cb?.({ error: 'Host only.' });

      const target = room.seats.find((s) => s.seatIndex === payload?.seatIndex);
      if (!target) return cb?.({ error: 'Seat not found.' });
      if (target.userId === currentUser.id) return cb?.({ error: 'Cannot kick yourself.' });

      room.seats = room.seats.filter((s) => s.seatIndex !== target.seatIndex);
      await db
        .delete(roomPlayers)
        .where(and(eq(roomPlayers.roomId, room.dbId), eq(roomPlayers.seatIndex, target.seatIndex)));
      if (target.userId) {
        this.userRooms.delete(target.userId);
        this.emitToUser(target.userId, 'room:kicked', { code: room.code });
      }
      this.emitRoomState(room);
      cb?.({ ok: true });
    });

    socket.on('room:transfer_host', async (payload: { code?: string; targetUserId?: number }, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = this.roomsByCode.get(code);
      if (!room || room.status !== 'waiting') return cb?.({ error: 'Room not waiting.' });
      if (room.hostUserId !== currentUser.id) return cb?.({ error: 'Host only.' });
      const targetSeat = room.seats.find((s) => !s.isBot && s.userId === payload?.targetUserId);
      if (!targetSeat || !targetSeat.userId) return cb?.({ error: 'Target player not in room.' });

      room.hostUserId = targetSeat.userId;
      await db.update(rooms).set({ hostUserId: room.hostUserId, updatedAt: new Date() }).where(eq(rooms.id, room.dbId));
      this.emitRoomState(room);
      cb?.({ ok: true });
    });

    socket.on('room:close', async (payload: { code?: string }, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = this.roomsByCode.get(code);
      if (!room) return cb?.({ error: 'Room not found.' });
      if (room.hostUserId !== currentUser.id) return cb?.({ error: 'Host only.' });
      await this.closeRoom(room);
      cb?.({ ok: true });
    });

    socket.on('room:start', async (payload: { code?: string }, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = this.roomsByCode.get(code);
      if (!room) return cb?.({ error: 'Room not found.' });
      if (room.hostUserId !== currentUser.id) return cb?.({ error: 'Only host can start.' });
      if (room.status !== 'waiting') return cb?.({ error: 'Match already started.' });
      if (room.seats.length < 2) return cb?.({ error: 'At least 2 players required.' });
      if (room.rules.teamMode && room.seats.length !== 4) {
        return cb?.({ error: 'Team mode requires 4 players.' });
      }
      const notReady = room.seats.some((s) => !s.isBot && s.userId !== room.hostUserId && !s.isReady);
      if (notReady) return cb?.({ error: 'All players must be ready.' });

      await this.startRoomMatch(room);
      cb?.({ ok: true });
    });

    socket.on('room:rematch', async (payload: { code?: string }, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = this.roomsByCode.get(code);
      if (!room || room.status !== 'finished') return cb?.({ error: 'Match not finished.' });
      if (room.hostUserId !== currentUser.id) return cb?.({ error: 'Host starts rematch.' });
      room.status = 'waiting';
      room.gameState = null;
      room.activeMatchDbId = null;
      for (const s of room.seats) {
        s.isReady = s.isBot || s.userId === room.hostUserId;
      }
      await db.update(rooms).set({ status: 'waiting', activeMatchId: null, updatedAt: new Date() }).where(eq(rooms.id, room.dbId));
      this.emitRoomState(room);
      cb?.({ ok: true });
    });

    // AUTHORITATIVE GAME ACTIONS
    socket.on('game:roll', async (payload: { code?: string; expectedSeq?: number }, cb?: (res: unknown) => void) => {
      if (!this.checkRateLimit(socket.id, 180)) return cb?.({ error: 'Too fast.' });
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = this.roomsByCode.get(code);
      if (!room || !room.gameState || room.status !== 'playing') return cb?.({ error: 'No active match.' });

      const seat = room.seats.find((s) => !s.isBot && s.userId === currentUser.id);
      if (!seat) return cb?.({ error: 'Spectators cannot roll.' });
      if (room.gameState.currentTurnSeat !== seat.seatIndex) return cb?.({ error: 'Not your turn.' });
      if (typeof payload?.expectedSeq === 'number' && payload.expectedSeq !== room.gameState.actionSeq) {
        return cb?.({ error: 'Stale action ignored.' });
      }

      const dieValue = crypto.randomInt(1, 7); // Cryptographically secure server RNG
      const result = applyRollDice(room.gameState, seat.seatIndex, dieValue);
      if (result.error) return cb?.({ error: result.error });

      room.gameState = result.state;
      await this.persistAction(room, seat.seatIndex, 'roll', dieValue);
      await this.syncMatchSnapshot(room);
      this.emitGameUpdate(room, { type: 'roll', seatIndex: seat.seatIndex, diceValue: dieValue });
      this.scheduleTimers(room);
      cb?.({ ok: true, diceValue: dieValue });
    });

    socket.on(
      'game:move',
      async (payload: { code?: string; tokenIndex?: number; ownerSeat?: number; expectedSeq?: number }, cb?: (res: unknown) => void) => {
        if (!this.checkRateLimit(socket.id, 160)) return cb?.({ error: 'Too fast.' });
        const currentUser: AuthUserBundle | null = socket.data.user;
        if (!currentUser) return cb?.({ error: 'Sign in required.' });
        const code = String(payload?.code ?? '').trim().toUpperCase();
        const room = this.roomsByCode.get(code);
        if (!room || !room.gameState || room.status !== 'playing') return cb?.({ error: 'No active match.' });

        const seat = room.seats.find((s) => !s.isBot && s.userId === currentUser.id);
        if (!seat) return cb?.({ error: 'Spectators cannot move tokens.' });
        if (room.gameState.currentTurnSeat !== seat.seatIndex) return cb?.({ error: 'Not your turn.' });
        if (typeof payload?.expectedSeq === 'number' && payload.expectedSeq !== room.gameState.actionSeq) {
          return cb?.({ error: 'Stale move ignored.' });
        }

        const tokenIndex = Number(payload?.tokenIndex);
        const ownerSeat = typeof payload?.ownerSeat === 'number' ? payload.ownerSeat : undefined;
        const result = applyMoveToken(room.gameState, seat.seatIndex, tokenIndex, ownerSeat);
        if (result.error) return cb?.({ error: result.error });

        room.gameState = result.state;
        await this.persistAction(room, seat.seatIndex, 'move', room.gameState.diceValue, tokenIndex);
        if (room.gameState.status === 'finished') {
          await this.finalizeRoomMatch(room);
        } else {
          await this.syncMatchSnapshot(room);
          this.scheduleTimers(room);
        }
        this.emitGameUpdate(room, {
          type: 'move',
          seatIndex: seat.seatIndex,
          tokenIndex,
          capturedCount: result.capturedCount,
          reachedHome: result.reachedHome,
        });
        cb?.({ ok: true });
      }
    );

    // Room-scoped chat & emoji reactions
    socket.on('room:chat', (payload: { code?: string; kind?: 'preset' | 'text' | 'emoji'; content?: string }, cb?: (res: unknown) => void) => {
      if (!this.checkRateLimit(socket.id, 350)) return cb?.({ error: 'Please wait before sending.' });
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (!currentUser) return cb?.({ error: 'Sign in required.' });
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = this.roomsByCode.get(code);
      if (!room) return cb?.({ error: 'Room not found.' });

      const seat = room.seats.find((s) => s.userId === currentUser.id);
      const isSpectator = room.spectators.has(currentUser.id);
      if (!seat && !isSpectator) return cb?.({ error: 'Join room to chat.' });

      const cleanContent = String(payload?.content ?? '').trim().slice(0, 140);
      if (!cleanContent) return cb?.({ error: 'Empty message.' });

      const msg: LiveChatMessage = {
        id: crypto.randomUUID(),
        senderUserId: currentUser.id,
        senderName: currentUser.profile.displayName,
        color: seat?.color ?? null,
        kind: payload?.kind === 'emoji' ? 'emoji' : payload?.kind === 'preset' ? 'preset' : 'text',
        content: cleanContent,
        timestamp: Date.now(),
      };
      room.chat.push(msg);
      if (room.chat.length > 60) room.chat = room.chat.slice(-60);
      this.io?.to(`room:${code}`).emit('room:chat_message', msg);
      cb?.({ ok: true });
    });

    // REAL MATCHMAKING QUEUE (Quick Match - NO bots, NO self-match, NO fake names)
    socket.on(
      'queue:join',
      async (payload: { mode?: GameMode; maxPlayers?: number }, cb?: (res: unknown) => void) => {
        const currentUser: AuthUserBundle | null = socket.data.user;
        if (!currentUser) return cb?.({ error: 'Sign in required.' });
        const mode: GameMode = ['classic', 'quick', 'team'].includes(String(payload?.mode))
          ? (payload.mode as GameMode)
          : 'classic';
        const maxPlayers = mode === 'team' ? 4 : [2, 3, 4].includes(Number(payload?.maxPlayers)) ? Number(payload.maxPlayers) : 2;
        const queueKey = String(currentUser.id);
        this.queue.set(queueKey, {
          userId: currentUser.id,
          displayName: currentUser.profile.displayName,
          avatarId: currentUser.profile.avatarId,
          preferredColor: currentUser.settings.preferredColor,
          mode,
          maxPlayers,
          rules: { ...DEFAULT_RULES_BY_MODE[mode] },
          joinedAtMs: Date.now(),
          socketId: socket.id,
        });
        await this.tryMatchQueue(mode, maxPlayers);
        this.broadcastQueueStatus(mode, maxPlayers);
        cb?.({ ok: true, waitingCount: this.getQueueGroup(mode, maxPlayers).length });
      }
    );

    socket.on('queue:leave', (_payload: unknown, cb?: (res: unknown) => void) => {
      const currentUser: AuthUserBundle | null = socket.data.user;
      if (currentUser) {
        const prev = this.queue.get(String(currentUser.id));
        this.queue.delete(String(currentUser.id));
        if (prev) this.broadcastQueueStatus(prev.mode, prev.maxPlayers);
      }
      cb?.({ ok: true });
    });

    socket.on('disconnect', () => {
      this.socketCooldowns.delete(socket.id);
      if (!user) return;
      const prevQ = this.queue.get(String(user.id));
      if (prevQ && prevQ.socketId === socket.id) {
        this.queue.delete(String(user.id));
        this.broadcastQueueStatus(prevQ.mode, prevQ.maxPlayers);
      }
      const set = this.onlineUsers.get(user.id);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          this.onlineUsers.delete(user.id);
          db.update(userProfiles).set({ lastSeenAt: new Date() }).where(eq(userProfiles.userId, user.id)).catch(() => {});
          this.handleUserDisconnected(user.id);
        }
      }
      this.broadcastPresence();
    });
  }

  private getQueueGroup(mode: GameMode, maxPlayers: number): QueueEntry[] {
    return Array.from(this.queue.values())
      .filter((e) => e.mode === mode && e.maxPlayers === maxPlayers)
      .sort((a, b) => a.joinedAtMs - b.joinedAtMs);
  }

  private broadcastQueueStatus(mode: GameMode, maxPlayers: number): void {
    const group = this.getQueueGroup(mode, maxPlayers);
    for (const entry of group) {
      this.emitToUser(entry.userId, 'queue:status', {
        mode,
        maxPlayers,
        waitingCount: group.length,
        needed: maxPlayers,
      });
    }
  }

  private async tryMatchQueue(mode: GameMode, maxPlayers: number): Promise<void> {
    const group = this.getQueueGroup(mode, maxPlayers);
    // Ensure distinct users only (never match a player with themselves)
    const unique: QueueEntry[] = [];
    const seen = new Set<number>();
    for (const e of group) {
      if (!seen.has(e.userId)) {
        seen.add(e.userId);
        unique.push(e);
      }
    }
    if (unique.length < maxPlayers) return;

    const matched = unique.slice(0, maxPlayers);
    for (const e of matched) this.queue.delete(String(e.userId));

    const rules = { ...DEFAULT_RULES_BY_MODE[mode] };
    const code = await this.generateUniqueRoomCode();
    const host = matched[0];
    const [roomRow] = await db
      .insert(rooms)
      .values({
        code,
        name: `Quick ${mode.toUpperCase()}`,
        hostUserId: host.userId,
        mode,
        maxPlayers,
        isPrivate: true,
        allowSpectators: true,
        allowBots: false,
        status: 'waiting',
        rulesJson: rules,
      })
      .returning();

    const seats: LiveSeat[] = [];
    for (let i = 0; i < matched.length; i++) {
      const m = matched[i];
      const color = COLOR_ORDER[i % COLOR_ORDER.length];
      const seat: LiveSeat = {
        seatIndex: i,
        userId: m.userId,
        isBot: false,
        botDifficulty: null,
        displayName: m.displayName,
        avatarId: m.avatarId,
        color,
        teamIndex: rules.teamMode ? TEAM_BY_COLOR[color] : null,
        isReady: true,
        isConnected: true,
      };
      seats.push(seat);
      await db.insert(roomPlayers).values({
        roomId: roomRow.id,
        userId: m.userId,
        isBot: false,
        displayName: m.displayName,
        avatarId: m.avatarId,
        color,
        teamIndex: seat.teamIndex,
        seatIndex: i,
        isReady: true,
        isConnected: true,
      });
      this.userRooms.set(m.userId, code);
    }

    const liveRoom: LiveRoom = {
      dbId: roomRow.id,
      code,
      name: roomRow.name,
      hostUserId: host.userId,
      mode,
      maxPlayers,
      isPrivate: true,
      hasPassword: false,
      allowSpectators: true,
      allowBots: false,
      status: 'waiting',
      rules,
      seats,
      spectators: new Map(),
      chat: [],
      activeMatchDbId: null,
      gameState: null,
      tournamentMatchId: null,
      turnTimer: null,
      botTimer: null,
      disconnectTimers: new Map(),
    };

    this.roomsByCode.set(code, liveRoom);
    for (const m of matched) {
      this.emitToUser(m.userId, 'queue:matched', { code });
    }
    await this.startRoomMatch(liveRoom);
  }

  async generateUniqueRoomCode(): Promise<string> {
    for (let i = 0; i < 12; i++) {
      const code = generateRoomCode();
      if (this.roomsByCode.has(code)) continue;
      const [exists] = await db.select({ id: rooms.id }).from(rooms).where(eq(rooms.code, code)).limit(1);
      if (!exists) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  async createRoom(
    host: AuthUserBundle,
    opts: {
      name: string;
      mode: GameMode;
      maxPlayers: number;
      hostColor: PlayerColor;
      isPrivate: boolean;
      password?: string;
      allowSpectators: boolean;
      allowBots: boolean;
      rules: RuleSet;
      tournamentMatchId?: number | null;
    }
  ): Promise<LiveRoom> {
    const code = await this.generateUniqueRoomCode();
    const passwordHash = opts.password && opts.password.trim().length > 0 ? hashPassword(opts.password.trim()) : null;
    const mode: GameMode = opts.mode;
    const rules: RuleSet = {
      ...DEFAULT_RULES_BY_MODE[mode],
      ...opts.rules,
      mode,
      teamMode: mode === 'team' ? true : Boolean(opts.rules.teamMode),
      allowSpectators: opts.allowSpectators,
    };

    const [roomRow] = await db
      .insert(rooms)
      .values({
        code,
        name: opts.name.trim().slice(0, 48) || `${host.profile.displayName}'s Room`,
        hostUserId: host.id,
        mode,
        maxPlayers: mode === 'team' ? 4 : Math.max(2, Math.min(4, opts.maxPlayers)),
        isPrivate: opts.isPrivate,
        passwordHash,
        allowSpectators: opts.allowSpectators,
        allowBots: opts.allowBots,
        status: 'waiting',
        rulesJson: rules,
      })
      .returning();

    const hostSeat: LiveSeat = {
      seatIndex: 0,
      userId: host.id,
      isBot: false,
      botDifficulty: null,
      displayName: host.profile.displayName,
      avatarId: host.profile.avatarId,
      color: opts.hostColor,
      teamIndex: rules.teamMode ? TEAM_BY_COLOR[opts.hostColor] : null,
      isReady: true,
      isConnected: true,
    };

    await db.insert(roomPlayers).values({
      roomId: roomRow.id,
      userId: host.id,
      isBot: false,
      displayName: hostSeat.displayName,
      avatarId: hostSeat.avatarId,
      color: hostSeat.color,
      teamIndex: hostSeat.teamIndex,
      seatIndex: 0,
      isReady: true,
      isConnected: true,
    });

    const liveRoom: LiveRoom = {
      dbId: roomRow.id,
      code,
      name: roomRow.name,
      hostUserId: host.id,
      mode,
      maxPlayers: roomRow.maxPlayers,
      isPrivate: opts.isPrivate,
      hasPassword: Boolean(passwordHash),
      allowSpectators: opts.allowSpectators,
      allowBots: opts.allowBots,
      status: 'waiting',
      rules,
      seats: [hostSeat],
      spectators: new Map(),
      chat: [],
      activeMatchDbId: null,
      gameState: null,
      tournamentMatchId: opts.tournamentMatchId ?? null,
      turnTimer: null,
      botTimer: null,
      disconnectTimers: new Map(),
    };

    this.roomsByCode.set(code, liveRoom);
    this.userRooms.set(host.id, code);
    return liveRoom;
  }

  async ensureRoomLoaded(code: string): Promise<LiveRoom | null> {
    const existing = this.roomsByCode.get(code);
    if (existing) return existing;

    const [row] = await db.select().from(rooms).where(eq(rooms.code, code)).limit(1);
    if (!row || row.status === 'closed') return null;

    const playerRows = await db.select().from(roomPlayers).where(eq(roomPlayers.roomId, row.id));
    const seats: LiveSeat[] = playerRows.map((p) => ({
      seatIndex: p.seatIndex,
      userId: p.userId,
      isBot: p.isBot,
      botDifficulty: p.botDifficulty as BotDifficulty | null,
      displayName: p.displayName,
      avatarId: p.avatarId,
      color: p.color as PlayerColor,
      teamIndex: p.teamIndex,
      isReady: p.isReady,
      isConnected: p.userId ? this.isUserOnline(p.userId) : true,
    }));

    let restoredGameState: GameState | null = null;
    if (row.activeMatchId) {
      const [mRow] = await db.select().from(matches).where(eq(matches.id, row.activeMatchId)).limit(1);
      if (mRow?.stateSnapshotJson) {
        restoredGameState = mRow.stateSnapshotJson as GameState;
      }
    }

    const live: LiveRoom = {
      dbId: row.id,
      code: row.code,
      name: row.name,
      hostUserId: row.hostUserId,
      mode: row.mode as GameMode,
      maxPlayers: row.maxPlayers,
      isPrivate: row.isPrivate,
      hasPassword: Boolean(row.passwordHash),
      allowSpectators: row.allowSpectators,
      allowBots: row.allowBots,
      status: row.status as LiveRoom['status'],
      rules: row.rulesJson as RuleSet,
      seats,
      spectators: new Map(),
      chat: [],
      activeMatchDbId: row.activeMatchId,
      gameState: restoredGameState,
      tournamentMatchId: null,
      turnTimer: null,
      botTimer: null,
      disconnectTimers: new Map(),
    };

    this.roomsByCode.set(code, live);
    return live;
  }

  private async joinRoom(
    socket: Socket,
    user: AuthUserBundle,
    code: string,
    password: string | undefined,
    spectate: boolean
  ): Promise<{ ok?: boolean; error?: string; room?: ReturnType<typeof serializeRoom>; isSpectator?: boolean }> {
    const room = await this.ensureRoomLoaded(code);
    if (!room || room.status === 'closed') return { error: 'Room not found or closed.' };

    const alreadySeat = room.seats.find((s) => s.userId === user.id);
    if (alreadySeat) {
      socket.join(`room:${code}`);
      this.handleUserReconnected(socket, user, room);
      return { ok: true, room: serializeRoom(room), isSpectator: false };
    }

    // Verify password if room has one
    if (room.hasPassword) {
      const [row] = await db.select({ passwordHash: rooms.passwordHash }).from(rooms).where(eq(rooms.id, room.dbId)).limit(1);
      if (row?.passwordHash) {
        if (!password || !verifyPassword(password.trim(), row.passwordHash)) {
          return { error: 'Incorrect room password.' };
        }
      }
    }

    if (spectate || room.status !== 'waiting') {
      if (!room.allowSpectators) return { error: 'Spectators are not allowed.' };
      socket.join(`room:${code}`);
      room.spectators.set(user.id, {
        userId: user.id,
        displayName: user.profile.displayName,
        avatarId: user.profile.avatarId,
      });
      this.emitRoomState(room);
      return { ok: true, room: serializeRoom(room), isSpectator: true };
    }

    if (room.seats.length >= room.maxPlayers) {
      return { error: 'Room is full.' };
    }

    const usedSeats = new Set(room.seats.map((s) => s.seatIndex));
    let seatIndex = 0;
    while (usedSeats.has(seatIndex)) seatIndex++;
    const usedColors = new Set(room.seats.map((s) => s.color));
    const preferred = user.settings.preferredColor;
    const color = !usedColors.has(preferred) ? preferred : COLOR_ORDER.find((c) => !usedColors.has(c)) ?? 'blue';

    const seat: LiveSeat = {
      seatIndex,
      userId: user.id,
      isBot: false,
      botDifficulty: null,
      displayName: user.profile.displayName,
      avatarId: user.profile.avatarId,
      color,
      teamIndex: room.rules.teamMode ? TEAM_BY_COLOR[color] : null,
      isReady: false,
      isConnected: true,
    };

    room.seats.push(seat);
    await db.insert(roomPlayers).values({
      roomId: room.dbId,
      userId: user.id,
      isBot: false,
      displayName: seat.displayName,
      avatarId: seat.avatarId,
      color: seat.color,
      teamIndex: seat.teamIndex,
      seatIndex,
      isReady: false,
      isConnected: true,
    });
    this.userRooms.set(user.id, code);
    socket.join(`room:${code}`);
    this.emitRoomState(room);
    return { ok: true, room: serializeRoom(room), isSpectator: false };
  }

  private async leaveRoom(socket: Socket, user: AuthUserBundle, code: string): Promise<void> {
    const room = this.roomsByCode.get(code);
    if (!room) return;
    socket.leave(`room:${code}`);

    if (room.spectators.has(user.id)) {
      room.spectators.delete(user.id);
      this.emitRoomState(room);
      return;
    }

    if (room.status === 'waiting') {
      const seat = room.seats.find((s) => s.userId === user.id);
      if (!seat) return;
      room.seats = room.seats.filter((s) => s.seatIndex !== seat.seatIndex);
      await db
        .delete(roomPlayers)
        .where(and(eq(roomPlayers.roomId, room.dbId), eq(roomPlayers.seatIndex, seat.seatIndex)));
      this.userRooms.delete(user.id);

      const remainingHumans = room.seats.filter((s) => !s.isBot && s.userId !== null);
      if (remainingHumans.length === 0) {
        await this.closeRoom(room);
        return;
      }
      if (room.hostUserId === user.id && remainingHumans[0].userId) {
        room.hostUserId = remainingHumans[0].userId;
        await db.update(rooms).set({ hostUserId: room.hostUserId }).where(eq(rooms.id, room.dbId));
      }
      this.emitRoomState(room);
    } else if (room.status === 'playing' && room.gameState) {
      const seat = room.seats.find((s) => s.userId === user.id);
      if (seat) {
        this.userRooms.delete(user.id);
        room.gameState = applyForfeitPlayer(room.gameState, seat.seatIndex);
        if (room.gameState.status === 'finished') {
          await this.finalizeRoomMatch(room);
        } else {
          await this.syncMatchSnapshot(room);
          this.scheduleTimers(room);
        }
        this.emitRoomState(room);
      }
    }
  }

  private handleUserReconnected(socket: Socket, user: AuthUserBundle, room: LiveRoom): void {
    const seat = room.seats.find((s) => s.userId === user.id);
    if (!seat) return;
    socket.join(`room:${room.code}`);
    const timer = room.disconnectTimers.get(seat.seatIndex);
    if (timer) {
      clearTimeout(timer);
      room.disconnectTimers.delete(seat.seatIndex);
    }
    seat.isConnected = true;
    if (room.gameState) {
      room.gameState.players[seat.seatIndex].isConnected = true;
      room.gameState.events.push({
        seq: ++room.gameState.actionSeq,
        type: 'player_reconnected',
        seatIndex: seat.seatIndex,
        playerName: seat.displayName,
        color: seat.color,
        timestamp: Date.now(),
      });
    }
    this.emitRoomState(room);
  }

  private handleUserDisconnected(userId: number): void {
    const code = this.userRooms.get(userId);
    if (!code) return;
    const room = this.roomsByCode.get(code);
    if (!room || room.status === 'closed') return;

    const seat = room.seats.find((s) => s.userId === userId);
    if (!seat) return;
    seat.isConnected = false;

    if (room.status === 'playing' && room.gameState && !room.gameState.players[seat.seatIndex].forfeited) {
      room.gameState.players[seat.seatIndex].isConnected = false;
      room.gameState.events.push({
        seq: ++room.gameState.actionSeq,
        type: 'player_disconnected',
        seatIndex: seat.seatIndex,
        playerName: seat.displayName,
        color: seat.color,
        timestamp: Date.now(),
      });
      this.emitRoomState(room);

      const graceMs = Math.max(15, room.rules.disconnectGraceSeconds) * 1000;
      const existingTimer = room.disconnectTimers.get(seat.seatIndex);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(async () => {
        room.disconnectTimers.delete(seat.seatIndex);
        if (room.status !== 'playing' || !room.gameState) return;
        if (!seat.isConnected) {
          room.gameState = applyForfeitPlayer(room.gameState, seat.seatIndex);
          if (room.gameState.status === 'finished') {
            await this.finalizeRoomMatch(room);
          } else {
            await this.syncMatchSnapshot(room);
            this.scheduleTimers(room);
          }
          this.emitRoomState(room);
        }
      }, graceMs);
      room.disconnectTimers.set(seat.seatIndex, timer);
    } else {
      this.emitRoomState(room);
    }
  }

  private async closeRoom(room: LiveRoom): Promise<void> {
    this.clearRoomTimers(room);
    room.status = 'closed';
    await db.update(rooms).set({ status: 'closed', updatedAt: new Date() }).where(eq(rooms.id, room.dbId));
    for (const s of room.seats) {
      if (s.userId) this.userRooms.delete(s.userId);
    }
    this.io?.to(`room:${room.code}`).emit('room:closed', { code: room.code });
    this.roomsByCode.delete(room.code);
  }

  async cleanupUserOnDelete(userId: number): Promise<void> {
    const activeCode = this.userRooms.get(userId);
    if (activeCode) {
      const room = this.roomsByCode.get(activeCode);
      if (room) {
        if (room.status === 'waiting') {
          if (room.hostUserId === userId) {
            await this.closeRoom(room);
          } else {
            room.seats = room.seats.filter((s) => s.userId !== userId);
            this.userRooms.delete(userId);
            this.emitRoomState(room);
          }
        } else if (room.status === 'playing' && room.gameState) {
          const seat = room.seats.find((s) => s.userId === userId);
          if (seat) {
            room.gameState = applyForfeitPlayer(room.gameState, seat.seatIndex);
            seat.userId = null;
            seat.isConnected = false;
            this.userRooms.delete(userId);
            if (room.gameState.status === 'finished') {
              await this.finalizeRoomMatch(room);
            } else {
              await this.syncMatchSnapshot(room);
              this.scheduleTimers(room);
            }
            this.emitRoomState(room);
          }
        }
      }
      this.userRooms.delete(userId);
    }
    for (const [key, entry] of this.queue.entries()) {
      if (entry.userId === userId) {
        this.queue.delete(key);
      }
    }
    this.onlineUsers.delete(userId);
    this.io?.emit('lobby:update');
  }

  private clearRoomTimers(room: LiveRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    for (const t of room.disconnectTimers.values()) clearTimeout(t);
    room.disconnectTimers.clear();
  }

  private async startRoomMatch(room: LiveRoom): Promise<void> {
    const orderedSeats = [...room.seats].sort((a, b) => a.seatIndex - b.seatIndex);
    const startingSeat = crypto.randomInt(0, orderedSeats.length);

    const [matchRow] = await db
      .insert(matches)
      .values({
        roomId: room.dbId,
        roomCode: room.code,
        mode: room.mode,
        source: room.tournamentMatchId ? 'tournament' : 'online',
        rulesJson: room.rules,
        status: 'active',
      })
      .returning();

    const state = createInitialGameState(
      String(matchRow.id),
      orderedSeats.map((s) => ({
        userId: s.userId,
        displayName: s.displayName,
        avatarId: s.avatarId,
        color: s.color,
        isBot: s.isBot,
        botDifficulty: s.botDifficulty,
      })),
      room.rules,
      { startingSeat }
    );

    for (const p of state.players) {
      await db.insert(matchPlayers).values({
        matchId: matchRow.id,
        userId: p.userId,
        isBot: p.isBot,
        botDifficulty: p.botDifficulty,
        displayName: p.displayName,
        color: p.color,
        teamIndex: p.teamIndex,
        seatIndex: p.seatIndex,
      });
    }

    await db
      .update(matches)
      .set({ stateSnapshotJson: state })
      .where(eq(matches.id, matchRow.id));

    await db
      .update(rooms)
      .set({ status: 'playing', activeMatchId: matchRow.id, updatedAt: new Date() })
      .where(eq(rooms.id, room.dbId));

    room.status = 'playing';
    room.activeMatchDbId = matchRow.id;
    room.gameState = state;
    this.emitRoomState(room);

    // Notify seated human players
    for (const s of orderedSeats) {
      if (s.userId) {
        db.insert(notifications)
          .values({
            userId: s.userId,
            type: 'match_start',
            titleAr: 'بدأت المباراة!',
            titleEn: 'Match Started!',
            messageAr: `بدأت مباراة الغرفة ${room.name} (${room.code}).`,
            messageEn: `Match started in ${room.name} (${room.code}).`,
            payloadJson: { code: room.code },
          })
          .catch(() => {});
      }
    }

    this.scheduleTimers(room);
  }

  private scheduleTimers(room: LiveRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (room.status !== 'playing' || !room.gameState || room.gameState.status !== 'active') return;

    const currentSeat = room.gameState.currentTurnSeat;
    const currentPlayer = room.gameState.players[currentSeat];
    if (!currentPlayer) return;

    // Schedule Bot move automatically
    if (currentPlayer.isBot) {
      room.botTimer = setTimeout(async () => {
        if (room.status !== 'playing' || !room.gameState || room.gameState.currentTurnSeat !== currentSeat) return;
        if (room.gameState.phase === 'await_roll') {
          const die = crypto.randomInt(1, 7);
          room.gameState = applyRollDice(room.gameState, currentSeat, die).state;
          await this.persistAction(room, currentSeat, 'roll', die);
          this.emitGameUpdate(room, { type: 'roll', seatIndex: currentSeat, diceValue: die });
          this.scheduleTimers(room);
        } else if (room.gameState.phase === 'await_move') {
          const move = chooseBotMove(room.gameState, currentPlayer.botDifficulty ?? 'medium');
          if (move) {
            const res = applyMoveToken(room.gameState, currentSeat, move.tokenIndex, move.ownerSeat);
            room.gameState = res.state;
            await this.persistAction(room, currentSeat, 'move', room.gameState.diceValue, move.tokenIndex);
            if (room.gameState.status === 'finished') {
              await this.finalizeRoomMatch(room);
            } else {
              await this.syncMatchSnapshot(room);
              this.scheduleTimers(room);
            }
            this.emitGameUpdate(room, {
              type: 'move',
              seatIndex: currentSeat,
              tokenIndex: move.tokenIndex,
              capturedCount: res.capturedCount,
              reachedHome: res.reachedHome,
            });
          }
        }
      }, room.mode === 'quick' ? 500 : 750);
      return;
    }

    // Authoritative server-side turn timeout
    const timeoutMs = Math.max(1000, (room.gameState.turnDeadlineMs ?? Date.now() + room.rules.turnTimerSeconds * 1000) - Date.now());
    room.turnTimer = setTimeout(async () => {
      if (room.status !== 'playing' || !room.gameState || room.gameState.status !== 'active') return;
      if (room.gameState.currentTurnSeat !== currentSeat) return;

      if (room.gameState.phase === 'await_roll') {
        const die = crypto.randomInt(1, 7);
        room.gameState = applyRollDice(room.gameState, currentSeat, die).state;
        room.gameState.events.push({
          seq: ++room.gameState.actionSeq,
          type: 'timeout',
          seatIndex: currentSeat,
          playerName: currentPlayer.displayName,
          color: currentPlayer.color,
          timestamp: Date.now(),
        });
        await this.persistAction(room, currentSeat, 'timeout_roll', die);
        this.emitGameUpdate(room, { type: 'roll', seatIndex: currentSeat, diceValue: die });
        this.scheduleTimers(room);
      } else if (room.gameState.phase === 'await_move') {
        const move = chooseBotMove(room.gameState, 'medium');
        if (move) {
          const res = applyMoveToken(room.gameState, currentSeat, move.tokenIndex, move.ownerSeat);
          room.gameState = res.state;
          await this.persistAction(room, currentSeat, 'timeout_move', room.gameState.diceValue, move.tokenIndex);
          if (room.gameState.status === 'finished') {
            await this.finalizeRoomMatch(room);
          } else {
            await this.syncMatchSnapshot(room);
            this.scheduleTimers(room);
          }
          this.emitGameUpdate(room, {
            type: 'move',
            seatIndex: currentSeat,
            tokenIndex: move.tokenIndex,
            capturedCount: res.capturedCount,
            reachedHome: res.reachedHome,
          });
        }
      }
    }, timeoutMs);
  }

  private async persistAction(
    room: LiveRoom,
    seatIndex: number,
    actionType: string,
    diceValue?: number | null,
    tokenIndex?: number
  ): Promise<void> {
    if (!room.activeMatchDbId || !room.gameState) return;
    try {
      await db
        .insert(matchActions)
        .values({
          matchId: room.activeMatchDbId,
          seq: room.gameState.actionSeq,
          playerSeat: seatIndex,
          actionType,
          diceValue: diceValue ?? null,
          tokenIndex: tokenIndex ?? null,
        })
        .onConflictDoNothing();
    } catch (err) {
      console.error('Failed to persist match action:', err);
    }
  }

  private async syncMatchSnapshot(room: LiveRoom): Promise<void> {
    if (!room.activeMatchDbId || !room.gameState) return;
    try {
      await db
        .update(matches)
        .set({
          turnCount: room.gameState.turnCount,
          stateSnapshotJson: room.gameState,
        })
        .where(eq(matches.id, room.activeMatchDbId));
    } catch (err) {
      console.error('Failed to sync match snapshot:', err);
    }
  }

  private async finalizeRoomMatch(room: LiveRoom): Promise<void> {
    this.clearRoomTimers(room);
    if (!room.gameState || !room.activeMatchDbId) return;

    const state = room.gameState;
    room.status = 'finished';
    const durationSeconds = Math.max(1, Math.round(((state.endedAtMs ?? Date.now()) - state.startedAtMs) / 1000));
    const winnerPlayer = state.winnerSeat !== null ? state.players[state.winnerSeat] : null;

    // Fetch current ratings for ELO computation
    const eloInput: Array<{ seatIndex: number; rating: number; rank: number; isBot: boolean; teamIndex: number | null }> = [];
    for (const p of state.players) {
      let rating = 1000;
      if (p.userId) {
        const [st] = await db
          .select({ eloRating: playerStatistics.eloRating })
          .from(playerStatistics)
          .where(eq(playerStatistics.userId, p.userId))
          .limit(1);
        if (st) rating = st.eloRating;
      }
      eloInput.push({
        seatIndex: p.seatIndex,
        rating,
        rank: p.finishedRank ?? state.players.length,
        isBot: p.isBot,
        teamIndex: p.teamIndex,
      });
    }

    const deltas = computeEloDeltas(eloInput, state.winnerTeam);

    const hasHardOrExpertBot = state.players.some((p) => p.isBot && (p.botDifficulty === 'hard' || p.botDifficulty === 'expert'));
    const hasExpertBot = state.players.some((p) => p.isBot && p.botDifficulty === 'expert');
    const allHumansCount = state.players.filter((p) => !p.isBot && p.userId !== null).length;

    await db
      .update(matches)
      .set({
        status: 'finished',
        winnerUserId: winnerPlayer?.userId ?? null,
        winnerColor: winnerPlayer?.color ?? null,
        winnerTeam: state.winnerTeam,
        turnCount: state.turnCount,
        durationSeconds,
        stateSnapshotJson: state,
        endedAt: new Date(),
      })
      .where(eq(matches.id, room.activeMatchDbId));

    await db
      .update(rooms)
      .set({ status: 'finished', updatedAt: new Date() })
      .where(eq(rooms.id, room.dbId));

    const summaryPlayers = [];
    for (const p of state.players) {
      const tokensHome = p.tokens.filter((t) => t.progress >= HOME_FINISH_PROGRESS).length;
      const won = state.winnerTeam !== null ? p.teamIndex === state.winnerTeam : p.seatIndex === state.winnerSeat;
      const eloDelta = allHumansCount >= 2 ? (deltas.get(p.seatIndex) ?? 0) : 0;
      const xpEarned = won ? 120 : 45;
      const coinsEarned = won ? 60 : 20;

      await db
        .update(matchPlayers)
        .set({
          rank: p.finishedRank ?? state.players.length,
          tokensHome,
          capturesMade: p.capturesMade,
          timesCaptured: p.timesCaptured,
          eloDelta,
          xpEarned,
          coinsEarned,
        })
        .where(and(eq(matchPlayers.matchId, room.activeMatchDbId), eq(matchPlayers.seatIndex, p.seatIndex)));

      if (p.userId && !p.isBot) {
        await applyMatchOutcomeToUser({
          userId: p.userId,
          won,
          tokensHome,
          capturesMade: p.capturesMade,
          timesCaptured: p.timesCaptured,
          durationSeconds,
          isOnline: allHumansCount >= 2,
          beatHardOrExpertBot: hasHardOrExpertBot,
          beatExpertBot: hasExpertBot,
          eloDelta,
          xpEarned,
          coinsEarned,
        });
      }

      summaryPlayers.push({
        seatIndex: p.seatIndex,
        displayName: p.displayName,
        color: p.color,
        rank: p.finishedRank ?? state.players.length,
        won,
        tokensHome,
        capturesMade: p.capturesMade,
        eloDelta,
        xpEarned,
        coinsEarned,
        isBot: p.isBot,
      });
    }

    await db
      .insert(matchResults)
      .values({
        matchId: room.activeMatchDbId,
        summaryJson: {
          mode: room.mode,
          durationSeconds,
          winnerSeat: state.winnerSeat,
          winnerTeam: state.winnerTeam,
          players: summaryPlayers,
        },
      })
      .onConflictDoNothing();

    // Advance tournament bracket if this match belongs to a tournament
    if (room.tournamentMatchId && winnerPlayer?.userId) {
      await this.advanceTournamentMatch(room.tournamentMatchId, winnerPlayer.userId, room.activeMatchDbId);
    }

    this.emitRoomState(room);
  }

  private async advanceTournamentMatch(tmId: number, winnerUserId: number, matchDbId: number): Promise<void> {
    const [tm] = await db.select().from(tournamentMatches).where(eq(tournamentMatches.id, tmId)).limit(1);
    if (!tm) return;

    await db
      .update(tournamentMatches)
      .set({ winnerUserId, matchId: matchDbId, status: 'finished' })
      .where(eq(tournamentMatches.id, tmId));

    const loserId = tm.player1UserId === winnerUserId ? tm.player2UserId : tm.player1UserId;
    if (loserId) {
      await db
        .update(tournamentParticipants)
        .set({ status: 'eliminated', eliminatedRound: tm.round })
        .where(
          and(eq(tournamentParticipants.tournamentId, tm.tournamentId), eq(tournamentParticipants.userId, loserId))
        );
    }

    // Check next round slot
    const nextRound = tm.round + 1;
    const nextSlot = Math.floor(tm.slot / 2);
    const [nextMatch] = await db
      .select()
      .from(tournamentMatches)
      .where(
        and(
          eq(tournamentMatches.tournamentId, tm.tournamentId),
          eq(tournamentMatches.round, nextRound),
          eq(tournamentMatches.slot, nextSlot)
        )
      )
      .limit(1);

    if (nextMatch) {
      const updateField = tm.slot % 2 === 0 ? { player1UserId: winnerUserId } : { player2UserId: winnerUserId };
      const updatedOther = tm.slot % 2 === 0 ? nextMatch.player2UserId : nextMatch.player1UserId;
      await db
        .update(tournamentMatches)
        .set({ ...updateField, status: updatedOther ? 'ready' : 'pending' })
        .where(eq(tournamentMatches.id, nextMatch.id));
    } else {
      // Tournament finished!
      await db
        .update(tournaments)
        .set({ status: 'finished', winnerUserId, endedAt: new Date() })
        .where(eq(tournaments.id, tm.tournamentId));
      await db
        .update(tournamentParticipants)
        .set({ status: 'winner' })
        .where(
          and(eq(tournamentParticipants.tournamentId, tm.tournamentId), eq(tournamentParticipants.userId, winnerUserId))
        );
      // Award tournament completion achievement progress
      const parts = await db
        .select()
        .from(tournamentParticipants)
        .where(eq(tournamentParticipants.tournamentId, tm.tournamentId));
      for (const part of parts) {
        const [st] = await db
          .select({ tournamentsCompleted: playerStatistics.tournamentsCompleted })
          .from(playerStatistics)
          .where(eq(playerStatistics.userId, part.userId))
          .limit(1);
        if (st) {
          await db
            .update(playerStatistics)
            .set({ tournamentsCompleted: st.tournamentsCompleted + 1 })
            .where(eq(playerStatistics.userId, part.userId));
        }
        await db.insert(notifications).values({
          userId: part.userId,
          type: 'tournament',
          titleAr: part.userId === winnerUserId ? 'تُوّجت بطلاً للبطولة!' : 'انتهت البطولة',
          titleEn: part.userId === winnerUserId ? 'Tournament Champion!' : 'Tournament Completed',
          messageAr: 'تم تحديث جدول البطولة والإحصائيات.',
          messageEn: 'Tournament bracket and stats have been updated.',
          payloadJson: { tournamentId: tm.tournamentId },
        });
      }
    }
  }

  private emitRoomState(room: LiveRoom): void {
    if (!this.io) return;
    this.io.to(`room:${room.code}`).emit('room:state', serializeRoom(room));
  }

  private emitGameUpdate(room: LiveRoom, event: Record<string, unknown>): void {
    if (!this.io || !room.gameState) return;
    this.io.to(`room:${room.code}`).emit('game:state', {
      roomCode: room.code,
      gameState: room.gameState,
      event,
    });
  }
}

export const gameManager = new LudoGameManager();
