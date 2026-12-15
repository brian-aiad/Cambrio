import { useEffect, useState } from 'react';
import { GameTable } from './App.js';
import { HUMAN, PracticeMatch } from './practice-match.js';
import { GameRuleError } from '../shared/game.js';

export default function Practice() {
  const [match, setMatch] = useState(() => new PracticeMatch());
  const [room, setRoom] = useState(() => match.room());
  useEffect(() => {
    const next = match.next();
    if (!next) return;
    const timeout = window.setTimeout(() => {
      if (match.room().revision !== room.revision) return;
      match.play(next.command);
      setRoom(match.room());
    }, next.delay);
    return () => window.clearTimeout(timeout);
  }, [match, room]);

  return <GameTable key={room.game!.id} room={room} practice send={async action => {
    const clientActionId = 'practice';
    try {
      const { outcome, actorPlayerId, stackBlockReason } = match.play({ ...action, playerId: HUMAN });
      setRoom(match.room());
      return { ok: true, clientActionId, outcome, actorPlayerId, stackBlockReason };
    } catch (error) {
      if (!(error instanceof GameRuleError)) throw error;
      return { ok: false, clientActionId, message: error.message, code: error.code };
    }
  }} sendRoom={async () => {
    const fresh = new PracticeMatch();
    setMatch(fresh);
    setRoom(fresh.room());
    return { ok: true, clientActionId: 'practice-rematch' };
  }} />;
}
