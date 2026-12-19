import {
  HOME_FINISH_PROGRESS,
  LAST_TRACK_PROGRESS,
  START_SQUARES,
  STAR_SQUARES,
  TEAM_BY_COLOR,
  progressToTrackIndex,
} from './board.ts';
import type {
  BotDifficulty,
  GameState,
  LegalMove,
  MatchEvent,
  PlayerColor,
  PlayerState,
  RuleSet,
} from './types.ts';

export interface PlayerSetup {
  userId?: number | null;
  displayName: string;
  avatarId?: string;
  color: PlayerColor;
  isBot?: boolean;
  botDifficulty?: BotDifficulty | null;
}

export function isSquareSafe(trackIndex: number, rules: RuleSet): boolean {
  if (rules.safeStartSquares && START_SQUARES.includes(trackIndex)) {
    return true;
  }
  if (rules.enableSafeSquares && STAR_SQUARES.includes(trackIndex)) {
    return true;
  }
  return false;
}

export function areAllies(a: PlayerState, b: PlayerState, rules: RuleSet): boolean {
  if (a.seatIndex === b.seatIndex) return true;
  if (rules.teamMode && a.teamIndex !== null && a.teamIndex === b.teamIndex) {
    return true;
  }
  return false;
}

export function createInitialGameState(
  matchId: string,
  playerSetups: PlayerSetup[],
  rules: RuleSet,
  options?: { startingSeat?: number; nowMs?: number }
): GameState {
  if (playerSetups.length < 2 || playerSetups.length > 4) {
    throw new Error('LUDO requires between 2 and 4 players.');
  }
  const nowMs = options?.nowMs ?? Date.now();
  const tokensCount = rules.tokensPerPlayer === 2 ? 2 : 4;

  const players: PlayerState[] = playerSetups.map((setup, idx) => {
    const tokens = Array.from({ length: tokensCount }, (_, tIdx) => ({
      index: tIdx,
      // In Quick mode with quickStartOneOut enabled, start token 0 on the color's start square (progress 0)
      progress: rules.quickStartOneOut && tIdx === 0 ? 0 : -1,
    }));

    return {
      seatIndex: idx,
      userId: setup.userId ?? null,
      displayName: setup.displayName,
      avatarId: setup.avatarId ?? 'crown',
      color: setup.color,
      teamIndex: rules.teamMode ? TEAM_BY_COLOR[setup.color] : null,
      isBot: Boolean(setup.isBot),
      botDifficulty: setup.isBot ? (setup.botDifficulty ?? 'medium') : null,
      isConnected: true,
      forfeited: false,
      finishedRank: null,
      tokens,
      capturesMade: 0,
      timesCaptured: 0,
      rollsCount: 0,
      sixesRolled: 0,
    };
  });

  const startingSeat =
    options?.startingSeat !== undefined && options.startingSeat >= 0 && options.startingSeat < players.length
      ? options.startingSeat
      : 0;

  const firstPlayer = players[startingSeat];
  const startEvent: MatchEvent = {
    seq: 1,
    type: 'match_start',
    seatIndex: startingSeat,
    playerName: firstPlayer.displayName,
    color: firstPlayer.color,
    timestamp: nowMs,
  };

  return {
    matchId,
    rules: { ...rules },
    status: 'active',
    phase: 'await_roll',
    players,
    currentTurnSeat: startingSeat,
    diceValue: null,
    consecutiveSixes: 0,
    legalMoves: [],
    actionSeq: 1,
    turnCount: 1,
    turnDeadlineMs: nowMs + rules.turnTimerSeconds * 1000,
    startedAtMs: nowMs,
    endedAtMs: null,
    winnerSeat: null,
    winnerTeam: null,
    rankings: [],
    events: [startEvent],
    lastCaptureAt: null,
    lastHomeAt: null,
  };
}

export function getActiveSeatTokensCountOnTrack(state: GameState, trackIndex: number): Map<number, number> {
  const counts = new Map<number, number>();
  for (const player of state.players) {
    if (player.forfeited) continue;
    let c = 0;
    for (const token of player.tokens) {
      const idx = progressToTrackIndex(player.color, token.progress);
      if (idx === trackIndex) c++;
    }
    if (c > 0) counts.set(player.seatIndex, c);
  }
  return counts;
}

export function isTrackSquareBlockedByOpponent(
  state: GameState,
  mover: PlayerState,
  trackIndex: number
): boolean {
  if (state.rules.stackingRule !== 'block') return false;
  const counts = getActiveSeatTokensCountOnTrack(state, trackIndex);
  for (const [seatIdx, count] of counts.entries()) {
    const occupant = state.players[seatIdx];
    if (!occupant || occupant.forfeited) continue;
    if (!areAllies(mover, occupant, state.rules) && count >= 2) {
      return true;
    }
  }
  return false;
}

function getMovableOwnerSeat(state: GameState, actingSeat: number): number | null {
  const actor = state.players[actingSeat];
  if (!actor || actor.forfeited) return null;
  if (actor.finishedRank === null) return actingSeat;
  // In Team LUDO, once a player finishes all their own tokens, they help move their partner's tokens
  if (state.rules.teamMode && actor.teamIndex !== null) {
    const partner = state.players.find(
      (p) =>
        p.seatIndex !== actingSeat &&
        p.teamIndex === actor.teamIndex &&
        !p.forfeited &&
        p.finishedRank === null
    );
    return partner ? partner.seatIndex : null;
  }
  return null;
}

export function computeLegalMoves(state: GameState, seatIndex: number, diceValue: number): LegalMove[] {
  if (diceValue < 1 || diceValue > 6) return [];
  const ownerSeat = getMovableOwnerSeat(state, seatIndex);
  if (ownerSeat === null) return [];

  const owner = state.players[ownerSeat];
  const moves: LegalMove[] = [];

  for (const token of owner.tokens) {
    if (token.progress >= HOME_FINISH_PROGRESS) continue; // Already finished home

    // Leaving yard requires rolling a 6
    if (token.progress === -1) {
      if (diceValue !== 6) continue;
      const startTrackIdx = progressToTrackIndex(owner.color, 0);
      if (startTrackIdx === null) continue;

      if (isTrackSquareBlockedByOpponent(state, owner, startTrackIdx)) continue;

      const capturedTargets = computeCaptureTargets(state, owner, startTrackIdx);
      moves.push({
        ownerSeat,
        tokenIndex: token.index,
        fromProgress: -1,
        toProgress: 0,
        isExitYard: true,
        isCapture: capturedTargets.length > 0,
        capturedTargets,
        isEnterHome: false,
        isEnterHomeColumn: false,
      });
      continue;
    }

    const toProgress = token.progress + diceValue;

    // Exact roll check to reach home finish
    if (toProgress > HOME_FINISH_PROGRESS) {
      if (state.rules.exactRollToFinish) {
        continue;
      }
      // If exact roll disabled, bounce is not standard; cap at finish only if allowed
    }
    const clampedTo = Math.min(toProgress, HOME_FINISH_PROGRESS);

    // Block check along intermediate outer track squares when stackingRule === 'block'
    if (state.rules.stackingRule === 'block') {
      let blocked = false;
      const maxCheckProgress = Math.min(clampedTo, LAST_TRACK_PROGRESS);
      for (let p = token.progress + 1; p <= maxCheckProgress; p++) {
        const idx = progressToTrackIndex(owner.color, p);
        if (idx !== null && isTrackSquareBlockedByOpponent(state, owner, idx)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
    }

    const destTrackIdx = progressToTrackIndex(owner.color, clampedTo);
    const capturedTargets =
      destTrackIdx !== null ? computeCaptureTargets(state, owner, destTrackIdx) : [];

    moves.push({
      ownerSeat,
      tokenIndex: token.index,
      fromProgress: token.progress,
      toProgress: clampedTo,
      isExitYard: false,
      isCapture: capturedTargets.length > 0,
      capturedTargets,
      isEnterHome: clampedTo === HOME_FINISH_PROGRESS,
      isEnterHomeColumn: token.progress <= LAST_TRACK_PROGRESS && clampedTo > LAST_TRACK_PROGRESS && clampedTo < HOME_FINISH_PROGRESS,
    });
  }

  return moves;
}

function computeCaptureTargets(
  state: GameState,
  mover: PlayerState,
  trackIndex: number
): Array<{ seatIndex: number; tokenIndex: number }> {
  if (isSquareSafe(trackIndex, state.rules)) return [];

  const targets: Array<{ seatIndex: number; tokenIndex: number }> = [];
  const counts = getActiveSeatTokensCountOnTrack(state, trackIndex);

  for (const [seatIdx, count] of counts.entries()) {
    const opponent = state.players[seatIdx];
    if (!opponent || opponent.forfeited) continue;
    if (areAllies(mover, opponent, state.rules)) continue;

    // Under 'same_color_shield' or 'block', 2+ stacked enemy tokens cannot be captured
    if (
      (state.rules.stackingRule === 'same_color_shield' || state.rules.stackingRule === 'block') &&
      count >= 2
    ) {
      continue;
    }

    for (const token of opponent.tokens) {
      if (progressToTrackIndex(opponent.color, token.progress) === trackIndex) {
        targets.push({ seatIndex: opponent.seatIndex, tokenIndex: token.index });
      }
    }
  }

  return targets;
}

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    rules: { ...state.rules },
    players: state.players.map((p) => ({
      ...p,
      tokens: p.tokens.map((t) => ({ ...t })),
    })),
    legalMoves: state.legalMoves.map((m) => ({
      ...m,
      capturedTargets: m.capturedTargets.map((c) => ({ ...c })),
    })),
    rankings: [...state.rankings],
    events: [...state.events],
    lastCaptureAt: state.lastCaptureAt ? { ...state.lastCaptureAt } : null,
    lastHomeAt: state.lastHomeAt ? { ...state.lastHomeAt } : null,
  };
}

function pushEvent(state: GameState, event: Omit<MatchEvent, 'seq'>): void {
  state.actionSeq += 1;
  state.events.push({ ...event, seq: state.actionSeq });
  if (state.events.length > 150) {
    state.events = state.events.slice(-150);
  }
}

export function getNextActiveSeat(state: GameState, fromSeat: number): number {
  const n = state.players.length;
  for (let offset = 1; offset <= n; offset++) {
    const candidate = (fromSeat + offset) % n;
    const player = state.players[candidate];
    if (!player || player.forfeited) continue;
    if (state.rules.teamMode) {
      // In Team LUDO, finished player still gets turns if their partner has unfinished tokens
      if (getMovableOwnerSeat(state, candidate) !== null) return candidate;
    } else if (player.finishedRank === null) {
      return candidate;
    }
  }
  return fromSeat;
}

function advanceTurn(state: GameState, nowMs: number, grantBonus: boolean): void {
  if (state.status === 'finished') {
    state.phase = 'finished';
    state.turnDeadlineMs = null;
    state.legalMoves = [];
    return;
  }

  state.diceValue = null;
  state.legalMoves = [];

  if (grantBonus) {
    const current = state.players[state.currentTurnSeat];
    if (current && !current.forfeited && getMovableOwnerSeat(state, current.seatIndex) !== null) {
      state.phase = 'await_roll';
      state.turnDeadlineMs = nowMs + state.rules.turnTimerSeconds * 1000;
      return;
    }
  }

  state.consecutiveSixes = 0;
  const nextSeat = getNextActiveSeat(state, state.currentTurnSeat);
  state.currentTurnSeat = nextSeat;
  state.turnCount += 1;
  state.phase = 'await_roll';
  state.turnDeadlineMs = nowMs + state.rules.turnTimerSeconds * 1000;
}

export function applyRollDice(
  prevState: GameState,
  seatIndex: number,
  diceValue: number,
  nowMs: number = Date.now()
): { state: GameState; error?: string } {
  if (prevState.status !== 'active') {
    return { state: prevState, error: 'Match is not active.' };
  }
  if (prevState.phase !== 'await_roll') {
    return { state: prevState, error: 'Not waiting for a dice roll.' };
  }
  if (prevState.currentTurnSeat !== seatIndex) {
    return { state: prevState, error: 'It is not your turn.' };
  }
  if (!Number.isInteger(diceValue) || diceValue < 1 || diceValue > 6) {
    return { state: prevState, error: 'Invalid dice value.' };
  }

  const state = cloneState(prevState);
  const player = state.players[seatIndex];
  player.rollsCount += 1;
  state.diceValue = diceValue;

  if (diceValue === 6) {
    player.sixesRolled += 1;
    state.consecutiveSixes += 1;
  } else {
    state.consecutiveSixes = 0;
  }

  pushEvent(state, {
    type: 'roll',
    seatIndex,
    playerName: player.displayName,
    color: player.color,
    diceValue,
    timestamp: nowMs,
  });

  // Three consecutive 6s penalty
  if (state.rules.allowThreeSixesPenalty && state.consecutiveSixes >= 3) {
    pushEvent(state, {
      type: 'three_sixes_penalty',
      seatIndex,
      playerName: player.displayName,
      color: player.color,
      diceValue,
      timestamp: nowMs,
    });
    advanceTurn(state, nowMs, false);
    return { state };
  }

  const legalMoves = computeLegalMoves(state, seatIndex, diceValue);
  if (legalMoves.length === 0) {
    pushEvent(state, {
      type: 'no_moves',
      seatIndex,
      playerName: player.displayName,
      color: player.color,
      diceValue,
      timestamp: nowMs,
    });
    // Rolling a 6 with no legal moves still grants a bonus roll unless penalized
    const grantBonus = diceValue === 6 && (!state.rules.allowThreeSixesPenalty || state.consecutiveSixes < 3);
    advanceTurn(state, nowMs, grantBonus);
    return { state };
  }

  state.legalMoves = legalMoves;
  state.phase = 'await_move';
  state.turnDeadlineMs = nowMs + state.rules.turnTimerSeconds * 1000;
  return { state };
}

function checkWinConditions(state: GameState, nowMs: number): void {
  // Check individual player finishes
  for (const player of state.players) {
    if (player.finishedRank !== null || player.forfeited) continue;
    const allHome = player.tokens.every((t) => t.progress >= HOME_FINISH_PROGRESS);
    if (allHome) {
      state.rankings.push(player.seatIndex);
      player.finishedRank = state.rankings.length;
    }
  }

  if (state.rules.teamMode) {
    for (const teamId of [0, 1]) {
      const members = state.players.filter((p) => p.teamIndex === teamId);
      if (members.length === 0) continue;
      const teamFinished = members.every((m) => m.finishedRank !== null || m.forfeited);
      const anyFinished = members.some((m) => m.finishedRank !== null);
      if (teamFinished && anyFinished) {
        state.status = 'finished';
        state.phase = 'finished';
        state.winnerTeam = teamId;
        state.winnerSeat = state.rankings[0] ?? members[0].seatIndex;
        state.endedAtMs = nowMs;
        // Fill remaining ranks
        for (const p of state.players) {
          if (!state.rankings.includes(p.seatIndex)) {
            state.rankings.push(p.seatIndex);
            p.finishedRank = state.rankings.length;
          }
        }
        const winner = state.players[state.winnerSeat];
        pushEvent(state, {
          type: 'match_finish',
          seatIndex: winner.seatIndex,
          playerName: winner.displayName,
          color: winner.color,
          timestamp: nowMs,
        });
        return;
      }
    }
    return;
  }

  const remaining = state.players.filter((p) => !p.forfeited && p.finishedRank === null);
  if (state.rankings.length >= 1 && (remaining.length <= 1 || state.players.length === 2)) {
    state.status = 'finished';
    state.phase = 'finished';
    state.winnerSeat = state.rankings[0];
    state.endedAtMs = nowMs;
    for (const p of state.players) {
      if (!state.rankings.includes(p.seatIndex)) {
        state.rankings.push(p.seatIndex);
        p.finishedRank = state.rankings.length;
      }
    }
    const winner = state.players[state.winnerSeat];
    pushEvent(state, {
      type: 'match_finish',
      seatIndex: winner.seatIndex,
      playerName: winner.displayName,
      color: winner.color,
      timestamp: nowMs,
    });
  } else if (remaining.length === 1 && state.rankings.length === 0) {
    // Won by everyone else forfeiting
    const sole = remaining[0];
    state.rankings.push(sole.seatIndex);
    sole.finishedRank = 1;
    state.status = 'finished';
    state.phase = 'finished';
    state.winnerSeat = sole.seatIndex;
    state.endedAtMs = nowMs;
    for (const p of state.players) {
      if (!state.rankings.includes(p.seatIndex)) {
        state.rankings.push(p.seatIndex);
        p.finishedRank = state.rankings.length;
      }
    }
    pushEvent(state, {
      type: 'match_finish',
      seatIndex: sole.seatIndex,
      playerName: sole.displayName,
      color: sole.color,
      timestamp: nowMs,
    });
  }
}

export function applyMoveToken(
  prevState: GameState,
  actingSeat: number,
  tokenIndex: number,
  ownerSeatOverride?: number,
  nowMs: number = Date.now()
): { state: GameState; error?: string; capturedCount: number; reachedHome: boolean } {
  if (prevState.status !== 'active') {
    return { state: prevState, error: 'Match is not active.', capturedCount: 0, reachedHome: false };
  }
  if (prevState.phase !== 'await_move' || prevState.diceValue === null) {
    return { state: prevState, error: 'Not waiting for a token move.', capturedCount: 0, reachedHome: false };
  }
  if (prevState.currentTurnSeat !== actingSeat) {
    return { state: prevState, error: 'It is not your turn.', capturedCount: 0, reachedHome: false };
  }

  const move = prevState.legalMoves.find(
    (m) =>
      m.tokenIndex === tokenIndex &&
      (ownerSeatOverride === undefined || m.ownerSeat === ownerSeatOverride)
  );
  if (!move) {
    return { state: prevState, error: 'Illegal move.', capturedCount: 0, reachedHome: false };
  }

  const state = cloneState(prevState);
  const actor = state.players[actingSeat];
  const owner = state.players[move.ownerSeat];
  const token = owner.tokens[move.tokenIndex];
  const diceValue = state.diceValue!;

  token.progress = move.toProgress;

  // Execute captures if any
  let capturedCount = 0;
  let capturedName: string | undefined;
  let capturedColor: PlayerColor | undefined;

  if (move.capturedTargets.length > 0) {
    const destTrackIdx = progressToTrackIndex(owner.color, move.toProgress);
    for (const target of move.capturedTargets) {
      const victim = state.players[target.seatIndex];
      const victimToken = victim.tokens[target.tokenIndex];
      if (victimToken.progress >= 0 && victimToken.progress <= LAST_TRACK_PROGRESS) {
        victimToken.progress = -1;
        victim.timesCaptured += 1;
        actor.capturesMade += 1;
        capturedCount += 1;
        capturedName = victim.displayName;
        capturedColor = victim.color;
      }
    }
    if (capturedCount > 0 && destTrackIdx !== null) {
      state.lastCaptureAt = { squareIndex: destTrackIdx, color: owner.color, seq: state.actionSeq + 1 };
    }
  }

  const bonusFromSix = diceValue === 6;
  const bonusFromCapture = capturedCount > 0 && state.rules.bonusRollOnCapture;
  const bonusFromHome = move.isEnterHome && state.rules.bonusRollOnHome;
  const grantBonus = bonusFromSix || bonusFromCapture || bonusFromHome;

  pushEvent(state, {
    type: move.isExitYard ? 'exit_yard' : move.isEnterHome ? 'token_home' : 'move',
    seatIndex: actingSeat,
    playerName: actor.displayName,
    color: owner.color,
    diceValue,
    tokenIndex: move.tokenIndex,
    fromProgress: move.fromProgress,
    toProgress: move.toProgress,
    bonusRoll: grantBonus,
    timestamp: nowMs,
  });

  if (capturedCount > 0) {
    pushEvent(state, {
      type: 'capture',
      seatIndex: actingSeat,
      playerName: actor.displayName,
      color: owner.color,
      capturedName,
      capturedColor,
      capturedCount,
      bonusRoll: bonusFromCapture,
      timestamp: nowMs,
    });
  }

  if (move.isEnterHome) {
    state.lastHomeAt = { color: owner.color, seq: state.actionSeq };
  }

  checkWinConditions(state, nowMs);
  advanceTurn(state, nowMs, grantBonus);

  return { state, capturedCount, reachedHome: move.isEnterHome };
}

export function applyForfeitPlayer(
  prevState: GameState,
  seatIndex: number,
  nowMs: number = Date.now()
): GameState {
  if (prevState.status !== 'active') return prevState;
  const state = cloneState(prevState);
  const player = state.players[seatIndex];
  if (!player || player.forfeited) return state;

  player.forfeited = true;
  player.isConnected = false;

  pushEvent(state, {
    type: 'player_forfeited',
    seatIndex,
    playerName: player.displayName,
    color: player.color,
    timestamp: nowMs,
  });

  checkWinConditions(state, nowMs);
  if (state.status === 'active' && state.currentTurnSeat === seatIndex) {
    advanceTurn(state, nowMs, false);
  }
  return state;
}

/**
 * Standard ELO update for completed online matches (K = 32).
 * Each human player's score is compared against the average rating of other human players:
 * Rank 1 => 1.0, Last => 0.0, linear interpolation for middle ranks.
 */
export function computeEloDeltas(
  players: Array<{ seatIndex: number; rating: number; rank: number; isBot: boolean; teamIndex: number | null }>,
  winnerTeam: number | null
): Map<number, number> {
  const deltas = new Map<number, number>();
  const K = 32;
  const n = players.length;

  for (const p of players) {
    if (p.isBot) {
      deltas.set(p.seatIndex, 0);
      continue;
    }
    const others = players.filter((o) => o.seatIndex !== p.seatIndex);
    if (others.length === 0) {
      deltas.set(p.seatIndex, 0);
      continue;
    }
    const avgOpp = others.reduce((acc, o) => acc + o.rating, 0) / others.length;
    const expected = 1 / (1 + Math.pow(10, (avgOpp - p.rating) / 400));

    let actual: number;
    if (winnerTeam !== null && p.teamIndex !== null) {
      actual = p.teamIndex === winnerTeam ? 1 : 0;
    } else {
      actual = n > 1 ? (n - p.rank) / (n - 1) : 1;
    }
    deltas.set(p.seatIndex, Math.round(K * (actual - expected)));
  }

  return deltas;
}
