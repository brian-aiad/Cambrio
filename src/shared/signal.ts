export function roomSignalChannel(roomCode: string): string {
  return `cambrio:signal:${roomCode.toUpperCase()}`;
}

// Upstash can emit either an array or a comma-delimited envelope.
// Only split the two header fields. The payload itself may contain commas.
export function parseSignalFrame(rawFrame: string): unknown[] | undefined {
  try {
    const parsed = JSON.parse(rawFrame) as unknown;
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    const firstComma = rawFrame.indexOf(',');
    const secondComma = rawFrame.indexOf(',', firstComma + 1);
    if (firstComma <= 0 || secondComma <= firstComma) return undefined;
    return [rawFrame.slice(0, firstComma), rawFrame.slice(firstComma + 1, secondComma), rawFrame.slice(secondComma + 1)];
  }
}
