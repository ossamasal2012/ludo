import {
  HOME_COLUMN_START,
  HOME_FINISH_PROGRESS,
  LAST_TRACK_PROGRESS,
  TRACK_LENGTH,
  progressToTrackIndex,
} from './board.ts';
import { areAllies, isSquareSafe } from './rules.ts';
import type { BotDifficulty, GameState, LegalMove, PlayerState } from './types.ts';

/**
 * Computes how many opponents could capture a token sitting on `targetTrackIdx`
 * on a single die roll (1..6) in the next turn.
 */
export function countImmediateThreats(
  state: GameState,
  owner: PlayerState,
  targetTrackIdx: number
): number {
  if (isSquareSafe(targetTrackIdx, state.rules)) return 0;

  let threats = 0;
  for (const opp of state.players) {
    if (opp.forfeited || areAllies(owner, opp, state.rules)) continue;
    for (const token of opp.tokens) {
      if (token.progress < 0 || token.progress > LAST_TRACK_PROGRESS) continue;
      const oppTrack = progressToTrackIndex(opp.color, token.progress);
      if (oppTrack === null) continue;
      const dist = (targetTrackIdx - oppTrack + TRACK_LENGTH) % TRACK_LENGTH;
      if (dist >= 1 && dist <= 6 && token.progress + dist <= LAST_TRACK_PROGRESS) {
        threats += 1;
      }
    }
  }
  return threats;
}

function getOwnTokensOnSquare(state: GameState, owner: PlayerState, targetTrackIdx: number): number {
  let c = 0;
  for (const t of owner.tokens) {
    if (progressToTrackIndex(owner.color, t.progress) === targetTrackIdx) c++;
  }
  return c;
}

function distanceToNearestOpponentAhead(state: GameState, owner: PlayerState, targetTrackIdx: number): number {
  let minDist = 99;
  for (const opp of state.players) {
    if (opp.forfeited || areAllies(owner, opp, state.rules)) continue;
    for (const token of opp.tokens) {
      if (token.progress < 0 || token.progress > LAST_TRACK_PROGRESS) continue;
      const oppTrack = progressToTrackIndex(opp.color, token.progress);
      if (oppTrack === null) continue;
      if (isSquareSafe(oppTrack, state.rules)) continue;
      const dist = (oppTrack - targetTrackIdx + TRACK_LENGTH) % TRACK_LENGTH;
      if (dist >= 1 && dist <= 12 && dist < minDist) {
        minDist = dist;
      }
    }
  }
  return minDist;
}

function computeLeaderProgress(state: GameState, owner: PlayerState): number {
  let best = 0;
  for (const opp of state.players) {
    if (opp.forfeited || areAllies(owner, opp, state.rules)) continue;
    for (const t of opp.tokens) {
      if (t.progress > best) best = t.progress;
    }
  }
  return best;
}

export function scoreMove(
  state: GameState,
  move: LegalMove,
  difficulty: BotDifficulty,
  rng: () => number = Math.random
): number {
  const owner = state.players[move.ownerSeat];
  const fromTrack = progressToTrackIndex(owner.color, move.fromProgress);
  const toTrack = progressToTrackIndex(owner.color, move.toProgress);
  const currentThreats = fromTrack !== null ? countImmediateThreats(state, owner, fromTrack) : 0;
  const destThreats = toTrack !== null ? countImmediateThreats(state, owner, toTrack) : 0;
  const destSafe = toTrack !== null ? isSquareSafe(toTrack, state.rules) : true;
  const ownOnDest = toTrack !== null ? getOwnTokensOnSquare(state, owner, toTrack) : 0;

  if (difficulty === 'easy') {
    // Simple: slight preference for leaving yard and occasional random legal choice
    let s = rng() * 100;
    if (move.isExitYard) s += 18;
    if (move.isEnterHome) s += 20;
    return s;
  }

  if (difficulty === 'medium') {
    // Tactical basics: exit yard, capture, enter home, advance tokens
    let s = move.toProgress * 1.1;
    if (move.isExitYard) s += 55;
    if (move.isCapture) s += 70 * move.capturedTargets.length;
    if (move.isEnterHome) s += 95;
    if (move.isEnterHomeColumn) s += 35;
    if (destSafe) s += 15;
    return s + rng() * 6;
  }

  if (difficulty === 'hard') {
    // Strategic: danger evasion, blocking formations, bonus roll exploitation, home safety
    let s = 0;

    if (move.isEnterHome) s += 140;
    if (move.isEnterHomeColumn) s += 75;
    if (move.isCapture) {
      let captureValue = 95;
      // Prefer capturing opponents that are further along the race
      for (const target of move.capturedTargets) {
        const oppToken = state.players[target.seatIndex]?.tokens[target.tokenIndex];
        if (oppToken) captureValue += oppToken.progress * 1.25;
      }
      s += captureValue;
      if (state.rules.bonusRollOnCapture) s += 28;
    }

    if (move.isExitYard) {
      const tokensOut = owner.tokens.filter((t) => t.progress >= 0 && t.progress < HOME_FINISH_PROGRESS).length;
      s += tokensOut === 0 ? 110 : tokensOut < 2 ? 78 : 48;
    }

    // Escape danger Bonus
    if (currentThreats > 0 && destThreats === 0) {
      s += 45 + move.fromProgress * 1.1;
    }

    // Safe destination & stacking defense
    if (destSafe && toTrack !== null) {
      s += 32;
    } else if (toTrack !== null && destThreats > 0) {
      const shields = state.rules.stackingRule !== 'allow' && ownOnDest >= 1;
      if (shields) {
        s += 42; // Creates a protective block/shield!
      } else {
        // Penalty proportional to token progress (losing an advanced token hurts far more)
        s -= destThreats * (18 + move.toProgress * 0.85);
      }
    }

    // Advance progress slightly weighted so furthest safe pieces keep pushing home
    s += move.toProgress * 0.65;

    // Ambush positioning behind enemies
    if (toTrack !== null && destThreats === 0) {
      const chaseDist = distanceToNearestOpponentAhead(state, owner, toTrack);
      if (chaseDist <= 6) s += 18 - chaseDist * 1.8;
    }

    // Bonus roll on 6
    if (state.diceValue === 6 && !move.isExitYard) {
      s += 10;
    }

    return s + rng() * 1.5;
  }

  // EXPERT: Expected-value multi-factor board evaluation with probabilistic risk & race balance
  let s = 0;

  if (move.isEnterHome) s += 190 + (state.rules.bonusRollOnHome ? 35 : 0);
  if (move.isEnterHomeColumn) s += 105;

  // Capture EV weighted by opponent's progress & loss of tempo
  if (move.isCapture) {
    let ev = 115;
    for (const target of move.capturedTargets) {
      const oppToken = state.players[target.seatIndex]?.tokens[target.tokenIndex];
      if (oppToken) {
        ev += oppToken.progress * 1.9;
        if (oppToken.progress >= 38) ev += 35; // Denied imminent home entry!
      }
    }
    if (state.rules.bonusRollOnCapture) {
      ev += 32;
    }
    s += ev;
  }

  // Smart yard release based on race state
  if (move.isExitYard) {
    const yardCount = owner.tokens.filter((t) => t.progress === -1).length;
    const activeCount = owner.tokens.filter((t) => t.progress >= 0 && t.progress < HOME_FINISH_PROGRESS).length;
    const oppLeader = computeLeaderProgress(state, owner);
    s += activeCount === 0 ? 145 : activeCount === 1 ? 92 : yardCount >= 2 ? 64 : 38;
    if (oppLeader >= 42 && activeCount >= 2) {
      // Behind in race: focus on advancing frontrunners unless start captures
      s -= 16;
    }
  }

  // Exact threat probability: P(captured on next opponent roll) = 1 - (5/6)^threats
  const escapeProb = 1 - Math.pow(5 / 6, currentThreats);
  const landProb = 1 - Math.pow(5 / 6, destThreats);
  const tokenValue = 28 + move.toProgress * 1.7;

  if (currentThreats > 0 && destThreats === 0) {
    s += escapeProb * (25 + move.fromProgress * 1.7);
  }

  if (toTrack !== null) {
    if (destSafe) {
      s += 44 + (move.fromProgress > 25 ? 18 : 0);
    } else if (state.rules.stackingRule !== 'allow' && ownOnDest >= 1) {
      // Form an uncapturable block/shield, especially valuable along opponents' routes
      s += state.rules.stackingRule === 'block' ? 68 : 50;
    } else {
      s -= landProb * tokenValue * 1.35;
    }
  }

  // Breaking an existing shield carries opportunity cost
  if (fromTrack !== null && state.rules.stackingRule !== 'allow') {
    const ownOnFrom = getOwnTokensOnSquare(state, owner, fromTrack);
    if (ownOnFrom === 2 && !move.isCapture && !move.isEnterHome && !move.isEnterHomeColumn) {
      s -= 26;
    }
  }

  // Hunting probability: being 1..6 tiles behind an exposed opponent
  if (toTrack !== null && move.toProgress < HOME_COLUMN_START) {
    const chaseDist = distanceToNearestOpponentAhead(state, owner, toTrack);
    if (chaseDist <= 6) {
      s += (1 / 6) * (65 - chaseDist * 4);
    }
  }

  // Tempo & finish proximity bonus (home column sprint)
  if (move.toProgress >= HOME_COLUMN_START) {
    s += 25 + (move.toProgress - HOME_COLUMN_START) * 8;
  } else {
    s += move.toProgress * 0.72;
  }

  // Slight preference for avoiding wasting a 6 on a nearly blocked move
  if (state.diceValue === 6 && move.fromProgress >= 45 && !move.isEnterHome && !move.isEnterHomeColumn) {
    s += 14;
  }

  return s + rng() * 0.25;
}

export function chooseBotMove(
  state: GameState,
  difficulty: BotDifficulty,
  rng: () => number = Math.random
): LegalMove | null {
  if (state.legalMoves.length === 0) return null;
  if (state.legalMoves.length === 1) return state.legalMoves[0];

  let bestMove = state.legalMoves[0];
  let bestScore = -Infinity;

  for (const move of state.legalMoves) {
    const score = scoreMove(state, move, difficulty, rng);
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}
