import { describe, expect, it } from 'vitest';
import { HUMAN, PracticeMatch } from './practice-match.js';
import { parseInvite } from './entry.js';
import { cardScore } from '../shared/game.js';

describe('room entry', () => {
  it('extracts the code from links and formatted text', () => {
    expect(parseInvite('https://cambrio.vercel.app/room/abcd2345?from=invite')).toBe('ABCD2345');
    expect(parseInvite('a-b c d 2 3 4 5')).toBe('ABCD2345');
    expect(parseInvite('a-b c d')).toBe('ABCD');
  });
});

describe('solo practice', () => {
  it('shows only the human bottom pair during the opening hold', () => {
    const match = new PracticeMatch();
    match.play({ type: 'INITIAL_PEEK_START', playerId: HUMAN });
    const players = match.room().game!.players;
    expect(players.find(p => p.id !== HUMAN)!.cards.every(card => !card.rank)).toBe(true);
    expect(players.find(p => p.id === HUMAN)!.cards.filter(card => card.rank).map(c => c.slot)).toEqual([2, 3]);
    match.play({ type: 'INITIAL_PEEK_END', playerId: HUMAN });
    expect(match.room().game!.players.flatMap(p => p.cards).every(c => !c.rank)).toBe(true);
  });

  it('finishes 100 rounds against a slow player, including unattended turns', () => {
    let seed = 4123;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const observed = new Set<string>();
    for (let round = 0; round < 100; round++) {
      let now = 0;
      const match = new PracticeMatch(now, random);
      for (let n = 0; n < 150; n++) {
        const next = match.next(now);
        if (!next) break;
        observed.add(next.command.type);
        now += next.delay;
        match.play(next.command, now);
      }
      const game = match.room().game!;
      expect(game.phase).toBe('results');
      for (const player of game.players) {
        const score = player.cards.reduce((sum, c) => sum + cardScore({ id: c.id, rank: c.rank!, suit: c.suit! }), 0);
        expect(game.results!.find(r => r.playerId === player.id)?.score).toBe(score);
      }
    }
    expect([...observed]).toEqual(expect.arrayContaining(['DRAW', 'SWAP_DRAWN', 'STACK_ATTEMPT', 'POWER_SELECT', 'CALL_CAMBIO', 'TIMEOUT']));
  });
});
