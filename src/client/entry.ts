export function readStoredName(): string {
  try {
    return localStorage.getItem('cambrio:name') ?? '';
  } catch {
    return '';
  }
}

export function parseInvite(value: string): string {
  const match = value.trim().match(/(?:^|\/)room\/([A-HJ-NP-Z2-9]{8})(?:[?#/]|$)/i);
  return (match?.[1] ?? value).toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, '').slice(0, 8);
}
