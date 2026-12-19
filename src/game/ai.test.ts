import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseBotMove } from './ai.ts';
import { applyMoveToken, applyRollDice, createInitialGameState } from './rules.ts';
import { DEFAULT_RULES_BY_MODE, type BotDifficulty } from './types.ts';

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('hard & expert bots prioritize tactical capture over minor advance', () => {
  let state = createInitialGameState(
    'ai-cap',
    [
      { displayName: 'Bot', color: 'red', isBot: true, botDifficulty: 'expert' },
      { displayName: 'Opp', color: 'green', isBot: true, botDifficulty: 'easy' },
    ],
    DEFAULT_RULES_BY_MODE.classic
  );
  // Token 0 can capture Green at progress 20 (track 20); Token 1 is just moving from 2 to 5
  state.players[0].tokens[0].progress = 17;
  state.players[0].tokens[1].progress = 2;
  state.players[1].tokens[0].progress = 7; // track (13+7)=20 (unsafe)
  state = applyRollDice(state, 0, 3).state;

  const hardPick = chooseBotMove(state, 'hard', () => 0.5);
  const expertPick = chooseBotMove(state, 'expert', () => 0.5);
  assert.equal(hardPick?.tokenIndex, 0);
  assert.equal(expertPick?.tokenIndex, 0);
  assert.equal(expertPick?.isCapture, true);
});

test('all bot difficulties complete full quick games without illegal moves', () => {
  const diffs: BotDifficulty[] = ['easy', 'medium', 'hard', 'expert'];
  for (const diff of diffs) {
    const rng = mulberry32(1234 + diffs.indexOf(diff));
    let state = createInitialGameState(
      `ai-sim-${diff}`,
      [
        { displayName: `Bot1-${diff}`, color: 'red', isBot: true, botDifficulty: diff },
        { displayName: `Bot2-${diff}`, color: 'yellow', isBot: true, botDifficulty: 'easy' },
      ],
      DEFAULT_RULES_BY_MODE.quick
    );
    let steps = 0;
    while (state.status === 'active' && steps < 1500) {
      const die = Math.floor(rng() * 6) + 1;
      const rolled = applyRollDice(state, state.currentTurnSeat, die);
      assert.equal(rolled.error, undefined);
      state = rolled.state;
      if (state.phase === 'await_move') {
        const chosen = chooseBotMove(state, diff, rng);
        assert.ok(chosen, 'Bot must pick a legal move when moves exist');
        const moved = applyMoveToken(state, state.currentTurnSeat, chosen.tokenIndex, chosen.ownerSeat);
        assert.equal(moved.error, undefined);
        state = moved.state;
      }
      steps++;
    }
    assert.equal(state.status, 'finished', `Bot ${diff} should finish match cleanly`);
  }
});

test('expert bot reliably outperforms easy bot over deterministic series', () => {
  const games = 40;
  let expertWins = 0;
  for (let g = 0; g < games; g++) {
    const rng = mulberry32(9000 + g);
    let state = createInitialGameState(
      `series-${g}`,
      [
        { displayName: 'Expert', color: 'red', isBot: true, botDifficulty: 'expert' },
        { displayName: 'Easy', color: 'blue', isBot: true, botDifficulty: 'easy' },
      ],
      DEFAULT_RULES_BY_MODE.classic,
      { startingSeat: g % 2 }
    );
    let steps = 0;
    while (state.status === 'active' && steps < 2500) {
      const die = Math.floor(rng() * 6) + 1;
      state = applyRollDice(state, state.currentTurnSeat, die).state;
      if (state.phase === 'await_move') {
        const diff = state.players[state.currentTurnSeat].botDifficulty ?? 'easy';
        const chosen = chooseBotMove(state, diff, rng)!;
        state = applyMoveToken(state, state.currentTurnSeat, chosen.tokenIndex, chosen.ownerSeat).state;
      }
      steps++;
    }
    if (state.winnerSeat === 0) expertWins++;
  }
  assert.ok(
    expertWins >= 24,
    `Expected Expert bot to win clearly more than Easy bot, got ${expertWins}/${games}`
  );
});
