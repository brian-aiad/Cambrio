import { nanoid } from 'nanoid';
import { applyGameCommand, cardScore, createGame, projectGame, type Card, type CardView, type GameCommand, type GameView } from '../shared/game.js';
import type { RoomView } from '../shared/protocol.js';

export const HUMAN = 'practice-human';
const BOT = 'practice-bot';

function face(card: CardView): Card | undefined {
  return card.rank && card.suit ? { id: card.id, rank: card.rank, suit: card.suit } : undefined;
}

// The opponent receives the same projection as a seated player. It can follow
// a previously seen card by its public identity, including across a blind swap.
export class PracticeOpponent {
  private seen = new Map<string, Card>();
  private draws = 0;

  observe(view: GameView) {
    for (const card of view.players.flatMap(player => player.cards).concat(view.drawnCard ?? [])) {
      const visible = face(card);
      if (visible) this.seen.set(card.id, visible);
    }
  }

  move(view: GameView): GameCommand | undefined {
    const playerId = view.viewerId;
    const own = view.players.find(player => player.id === playerId)!.cards;
    const other = view.players.find(player => player.id !== playerId)!.cards;
    const value = (card: CardView) => {
      const known = this.seen.get(card.id);
      return known ? cardScore(known) : 6;
    };
    const worst = [...own].sort((a, b) => value(b) - value(a))[0];
    const bestOther = [...other].sort((a, b) => value(a) - value(b))[0];
    if (view.phase === 'results' || view.phase === 'initial_peek') return;
    if (view.transfer) return { type: 'TRANSFER_CARD', playerId, cardId: worst.id };
    if (view.transferPending) return;
    if (view.stackOpen && !view.stackLocked && own.length && view.discard?.rank) {
      const match = [...own, ...other].find(card => this.seen.get(card.id)?.rank === view.discard!.rank);
      if (match) return { type: 'STACK_ATTEMPT', playerId, targetCardId: match.id, discardGeneration: view.discardGeneration };
    }
    if (view.activePlayerId !== playerId) return;
    if (view.turnStage === 'awaiting_draw') {
      if (!view.ending && (this.draws >= 7 || (this.draws >= 3 && own.reduce((sum, c) => sum + value(c), 0) <= 11))) {
        return { type: 'CALL_CAMBIO', playerId };
      }
      return { type: 'DRAW', playerId };
    }
    if (view.drawnCard) {
      return worst && value(view.drawnCard) < value(worst)
        ? { type: 'SWAP_DRAWN', targetCardId: worst.id, playerId }
        : { type: 'DISCARD_DRAWN', playerId };
    }
    const power = view.power;
    if (!power) return;
    if (power.status === 'revealing') return { type: power.kind === 'black_king' ? 'POWER_CONCEAL' : 'POWER_COMPLETE', playerId };
    if (power.status === 'choosing') {
      const [first, second] = power.targets.map(id => this.seen.get(id));
      return { type: 'POWER_COMPLETE', playerId, swap: Boolean(first && second && cardScore(first) > cardScore(second)) };
    }
    const target = power.kind === 'own_peek' ? own.find(c => !this.seen.has(c.id))
      : power.kind === 'opponent_peek' ? other.find(c => !this.seen.has(c.id))
      : power.targets.length || !own.length ? bestOther : worst;
    if (!target || (power.kind === 'blind_swap' && worst && bestOther && value(worst) < value(bestOther))) {
      return { type: 'POWER_DECLINE', playerId };
    }
    return { type: 'POWER_SELECT', playerId, targetCardId: target.id };
  }

  record(command: GameCommand) {
    if (command.type === 'DRAW' && command.playerId === BOT) this.draws++;
  }
}

// This match never receives a network membership or writes account statistics.
export class PracticeMatch {
  private state;
  private opponent = new PracticeOpponent();
  private peekDeadline;

  constructor(now = Date.now(), random = Math.random) {
    this.state = createGame(nanoid(), [
      { id: HUMAN, userId: HUMAN, name: 'You' },
      { id: BOT, userId: BOT, name: 'Nova · CPU' },
    ], now, random);
    this.peekDeadline = now + 45_000;
    this.play({ type: 'INITIAL_PEEK_START', playerId: BOT }, now);
    this.play({ type: 'INITIAL_PEEK_END', playerId: BOT }, now);
  }

  play(command: GameCommand, now = Date.now()) {
    const result = applyGameCommand(this.state, command, now);
    this.state = result.state;
    this.opponent.record(command);
    this.opponent.observe(projectGame(this.state, BOT));
    return result;
  }

  room(): RoomView {
    const game = projectGame(this.state, HUMAN);
    if (game.phase === 'initial_peek') game.deadlineAt = this.peekDeadline;
    return {
      code: 'PRACTICE', revision: game.version, game, phase: game.results ? 'results' : 'game',
      selfPlayerId: HUMAN, hostPlayerId: HUMAN, waiting: [],
      players: game.players.map(({ id, name }) => ({ id, name, ready: true, connected: true, isHost: id === HUMAN, joinedAt: this.state.createdAt })),
    };
  }

  next(now = Date.now()) {
    const view = projectGame(this.state, BOT);
    if (view.phase === 'results') return;
    const deadline = view.deadlineAt ?? this.peekDeadline;
    const move = this.opponent.move(view);
    const delay = move?.type === 'STACK_ATTEMPT' ? 1200 : move?.type === 'DRAW' ? 2200 : 1450;
    if (move && now + delay < deadline) return { command: move, delay };
    const playerId = this.state.transfer?.fromPlayerId ?? view.activePlayerId ?? HUMAN;
    return { command: { type: 'TIMEOUT', playerId } as const, delay: Math.max(0, deadline - now) };
  }
}
