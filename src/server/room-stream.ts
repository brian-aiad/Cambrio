import { parseSignalFrame, roomSignalChannel } from '../shared/signal.js';
import type { Persistence } from './persistence.js';
import { RoomManager, type Membership } from './rooms.js';

// Private SSE output is built only from the latest saved room, never from an
// incoming message body. Preserve revision-only compatibility on read failure.
export function projectRoomStream(
  upstream: ReadableStream<Uint8Array>, membership: Membership, userId: string, persistence: Persistence,
): ReadableStream<Uint8Array> {
  const channel = roomSignalChannel(membership.roomCode);
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffered = '';
  let delivered = -1;
  return upstream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    async transform(chunk, controller) {
      buffered += decoder.decode(chunk, { stream: true });
      const lines = buffered.split(/\r?\n/);
      buffered = lines.pop() ?? '';
      let requested = delivered;
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const frame = parseSignalFrame(line.slice(5).trim());
        if (!frame || frame[1] !== channel) continue;
        if (frame[0] === 'subscribe') {
          controller.enqueue(encoder.encode(`data: subscribe,${channel},1\n\n`));
          continue;
        }
        if (frame[0] !== 'message') continue;
        try {
          const event = typeof frame[2] === 'string' ? JSON.parse(frame[2]) : frame[2];
          if (event?.actorPlayerId === membership.playerId || !Number.isSafeInteger(event?.revision)) continue;
          requested = Math.max(requested, event.revision);
        } catch { /* Ignore malformed wake-ups. */ }
      }
      if (requested <= delivered) return;
      try {
        // A manager caches its own room. Reusing it across commits would
        // continue to authorize a departed seat against an old roster.
        const manager = new RoomManager(persistence);
        const room = await manager.get(membership.roomCode);
        const owner = room && [...room.players, ...room.waiting].find(player => player.id === membership.playerId);
        if (!room || room.code !== membership.roomCode || owner?.userId !== userId) {
          controller.terminate();
          return;
        }
        const state = manager.view(room, membership.playerId);
        if (state.revision >= requested) {
          delivered = state.revision;
          controller.enqueue(encoder.encode(`data: view,${channel},${JSON.stringify(state)}\n\n`));
          return;
        }
      } catch { /* The client can still synchronize through the regular API. */ }
      controller.enqueue(encoder.encode(`data: message,${channel},${JSON.stringify({ revision: requested })}\n\n`));
    },
  }));
}
