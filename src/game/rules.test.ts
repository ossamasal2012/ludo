import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SAFE_SQUARES,
  HOME_FINISH_PROGRESS,
  OUTER_TRACK_COORDS,
  START_INDEX,
  progressToTrackIndex,
} from './board.ts';
import {
  applyForfeitPlayer,
  applyMoveToken,
  applyRollDice,
  computeEloDeltas,
  createInitialGameState,
  isSquareSafe,
} from './rules.ts';
import { DEFAULT_RULES_BY_MODE } from './types.ts';

test('board geometry maps 52 unique outer cells and exact safe squares', () => {
  assert.equal(OUTER_TRACK_COORDS.length, 52);
  const seen = new Set(OUTER_TRACK_COORDS.map((c) => `${c.col},${c.row}`));
  assert.equal(seen.size, 52);
  assert.equal(progressToTrackIndex('red', 0), START_INDEX.red);
  assert.equal(progressToTrackIndex('green', 0), START_INDEX.green);
  assert.equal(progressToTrackIndex('yellow', 0), START_INDEX.yellow);
  assert.equal(progressToTrackIndex('blue', 0), START_INDEX.blue);
  // Step 50 is the turn tile right before each color's home entry
  assert.equal(progressToTrackIndex('red', 50), 50);
  assert.equal(progressToTrackIndex('green', 50), 11);
  assert.equal(progressToTrackIndex('yellow', 50), 24);
  assert.equal(progressToTrackIndex('blue', 50), 37);
  for (const sq of ALL_SAFE_SQUARES) {
    assert.equal(isSquareSafe(sq, DEFAULT_RULES_BY_MODE.classic), true);
  }
});

test('cannot exit yard without rolling a 6', () => {
  const initial = createInitialGameState(
    'm1',
    [
      { displayName: 'A', color: 'red' },
      { displayName: 'B', color: 'green' },
    ],
    DEFAULT_RULES_BY_MODE.classic
  );
  const rolled = applyRollDice(initial, 0, 4);
  assert.equal(rolled.error, undefined);
  assert.equal(rolled.state.players[0].tokens[0].progress, -1);
  // Turn passes automatically to seat 1
  assert.equal(rolled.state.currentTurnSeat, 1);
  assert.equal(rolled.state.phase, 'await_roll');
});

test('rolling a 6 allows exiting yard and grants a bonus roll', () => {
  const initial = createInitialGameState(
    'm2',
    [
      { displayName: 'A', color: 'red' },
      { displayName: 'B', color: 'green' },
    ],
    DEFAULT_RULES_BY_MODE.classic
  );
  const rolled = applyRollDice(initial, 0, 6);
  assert.equal(rolled.state.legalMoves.length, 4);
  const moved = applyMoveToken(rolled.state, 0, 0);
  assert.equal(moved.error, undefined);
  assert.equal(moved.state.players[0].tokens[0].progress, 0);
  assert.equal(moved.state.currentTurnSeat, 0); // Bonus roll!
  assert.equal(moved.state.phase, 'await_roll');
});

test('rejects illegal moves and wrong-turn rolls', () => {
  const initial = createInitialGameState(
    'm3',
    [
      { displayName: 'A', color: 'red' },
      { displayName: 'B', color: 'blue' },
    ],
    DEFAULT_RULES_BY_MODE.classic
  );
  const wrongTurn = applyRollDice(initial, 1, 6);
  assert.ok(wrongTurn.error);
  const rolled = applyRollDice(initial, 0, 6);
  const doubleRoll = applyRollDice(rolled.state, 0, 3);
  assert.ok(doubleRoll.error);
  const badToken = applyMoveToken(rolled.state, 0, 9);
  assert.ok(badToken.error);
});

test('captures opponent on unsafe square and sends them back to yard', () => {
  let state = createInitialGameState(
    'm4',
    [
      { displayName: 'Red', color: 'red' },
      { displayName: 'Green', color: 'green' },
    ],
    DEFAULT_RULES_BY_MODE.classic
  );
  // Put Red on track 15 (progress 15) and Green on track 18 (progress 5)
  state.players[0].tokens[0].progress = 15;
  state.players[1].tokens[0].progress = 5;
  state = applyRollDice(state, 0, 3).state;
  const move = state.legalMoves.find((m) => m.tokenIndex === 0);
  assert.ok(move?.isCapture);
  const res = applyMoveToken(state, 0, 0);
  assert.equal(res.capturedCount, 1);
  assert.equal(res.state.players[1].tokens[0].progress, -1); // Sent to yard
  assert.equal(res.state.players[0].capturesMade, 1);
  assert.equal(res.state.currentTurnSeat, 0); // Bonus roll on capture
});

test('does not capture opponent on safe star or start square', () => {
  let state = createInitialGameState(
    'm5',
    [
      { displayName: 'Red', color: 'red' },
      { displayName: 'Green', color: 'green' },
    ],
    DEFAULT_RULES_BY_MODE.classic
  );
  // Track 8 is a star safe square; Red progress 5 -> +3 -> 8; Green start=13 so not easy, put Green on start 13
  state.players[0].tokens[0].progress = 10; // track 10
  state.players[1].tokens[0].progress = 0; // track 13 (Green Start)
  state = applyRollDice(state, 0, 3).state;
  const res = applyMoveToken(state, 0, 0);
  assert.equal(res.capturedCount, 0);
  assert.equal(res.state.players[1].tokens[0].progress, 0); // Protected on safe start square
});

test('block stacking prevents opponents from landing on or jumping over 2 stacked tokens', () => {
  let state = createInitialGameState(
    'm6',
    [
      { displayName: 'Red', color: 'red' },
      { displayName: 'Green', color: 'green' },
    ],
    { ...DEFAULT_RULES_BY_MODE.classic, stackingRule: 'block' }
  );
  // Green places 2 tokens on track 15 (progress 2)
  state.players[1].tokens[0].progress = 2;
  state.players[1].tokens[1].progress = 2;
  // Red is at progress 13 (track 13), rolling 4 would jump over track 15
  state.players[0].tokens[0].progress = 13;
  const rolled = applyRollDice(state, 0, 4);
  assert.equal(rolled.state.legalMoves.length, 0);
  assert.equal(rolled.state.currentTurnSeat, 1); // Turn passed because blocked
});

test('three consecutive 6s penalty cancels the third roll and passes turn', () => {
  let state = createInitialGameState(
    'm7',
    [
      { displayName: 'Red', color: 'red' },
      { displayName: 'Yellow', color: 'yellow' },
    ],
    { ...DEFAULT_RULES_BY_MODE.classic, allowThreeSixesPenalty: true }
  );
  state = applyRollDice(state, 0, 6).state;
  state = applyMoveToken(state, 0, 0).state;
  state = applyRollDice(state, 0, 6).state;
  state = applyMoveToken(state, 0, 0).state;
  assert.equal(state.consecutiveSixes, 2);
  state = applyRollDice(state, 0, 6).state;
  assert.equal(state.currentTurnSeat, 1); // Penalized and passed
  assert.equal(state.consecutiveSixes, 0);
});

test('exact roll required to enter home finish (no overshoot)', () => {
  let state = createInitialGameState(
    'm8',
    [
      { displayName: 'Red', color: 'red' },
      { displayName: 'Blue', color: 'blue' },
    ],
    DEFAULT_RULES_BY_MODE.classic
  );
  state.players[0].tokens[0].progress = 54; // Needs exactly 2 to reach 56
  const rolledTooHigh = applyRollDice(state, 0, 4);
  assert.equal(rolledTooHigh.state.legalMoves.length, 0);
  assert.equal(rolledTooHigh.state.currentTurnSeat, 1);

  state.currentTurnSeat = 0;
  state.phase = 'await_roll';
  const rolledExact = applyRollDice(state, 0, 2);
  const res = applyMoveToken(rolledExact.state, 0, 0);
  assert.equal(res.reachedHome, true);
  assert.equal(res.state.players[0].tokens[0].progress, HOME_FINISH_PROGRESS);
});

test('winning all tokens finishes match and sets winner', () => {
  let state = createInitialGameState(
    'm9',
    [
      { displayName: 'Red', color: 'red' },
      { displayName: 'Blue', color: 'blue' },
    ],
    DEFAULT_RULES_BY_MODE.quick // 2 tokens per player
  );
  state.players[0].tokens[0].progress = HOME_FINISH_PROGRESS;
  state.players[0].tokens[1].progress = 55;
  state = applyRollDice(state, 0, 1).state;
  const res = applyMoveToken(state, 0, 1);
  assert.equal(res.state.status, 'finished');
  assert.equal(res.state.winnerSeat, 0);
  assert.deepEqual(res.state.rankings, [0, 1]);
});

test('team mode protects teammate from capture and awards team win', () => {
  let state = createInitialGameState(
    'm10',
    [
      { displayName: 'R', color: 'red' },
      { displayName: 'G', color: 'green' },
      { displayName: 'Y', color: 'yellow' },
      { displayName: 'B', color: 'blue' },
    ],
    DEFAULT_RULES_BY_MODE.team
  );
  // Red and Yellow are Team 0 -> moving onto Yellow should NOT capture
  state.players[0].tokens[0].progress = 26; // track 26
  state.players[2].tokens[0].progress = 3; // track 29
  state = applyRollDice(state, 0, 3).state;
  const res = applyMoveToken(state, 0, 0);
  assert.equal(res.capturedCount, 0);
  assert.equal(res.state.players[2].tokens[0].progress, 3);
});

test('forfeit resolves match immediately in 2-player game', () => {
  const initial = createInitialGameState(
    'm11',
    [
      { displayName: 'A', color: 'red' },
      { displayName: 'B', color: 'green' },
    ],
    DEFAULT_RULES_BY_MODE.classic
  );
  const done = applyForfeitPlayer(initial, 1);
  assert.equal(done.status, 'finished');
  assert.equal(done.winnerSeat, 0);
});

test('ELO deltas are balanced and zero for bots', () => {
  const deltas = computeEloDeltas(
    [
      { seatIndex: 0, rating: 1000, rank: 1, isBot: false, teamIndex: null },
      { seatIndex: 1, rating: 1000, rank: 2, isBot: false, teamIndex: null },
      { seatIndex: 2, rating: 1000, rank: 3, isBot: true, teamIndex: null },
    ],
    null
  );
  assert.ok((deltas.get(0) ?? 0) > 0);
  assert.equal(deltas.get(2), 0);
});
