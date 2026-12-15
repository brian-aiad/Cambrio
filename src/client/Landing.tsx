import { motion } from 'framer-motion';
import { ArrowRight, Check, Play } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActionAck } from '../shared/protocol.js';
import { parseInvite, readStoredName } from './entry.js';

type RoomActionInput = { type: 'ROOM_CREATE'; name: string } | { type: 'ROOM_JOIN'; name: string; code: string };
type EntryIntent = { mode: 'create' | 'join'; name: string; code?: string };

export function Landing({ connected, send, initialCode, onPractice }: { onPractice: () => void; connected: boolean; send: (action: RoomActionInput) => Promise<ActionAck>; initialCode?: string }) {
  const [name, setName] = useState(readStoredName);
  const [code, setCode] = useState(initialCode ?? '');
  const [busy, setBusy] = useState<'create' | 'join'>();
  const [queuedIntent, setQueuedIntent] = useState<EntryIntent>();
  const [error, setError] = useState('');
  const missingInvite = Boolean(initialCode && /does not exist|expired/i.test(error));
  const nameReady = name.trim().length >= 2;
  const autoJoinAttempted = useRef(false);
  const autoJoinEligible = useRef(nameReady);
  const buildIntent = useCallback((mode: 'create' | 'join'): EntryIntent => ({
    mode,
    name: name.trim(),
    ...(mode === 'join' ? { code: (initialCode ?? code).toUpperCase() } : {}),
  }), [code, initialCode, name]);
  const submit = useCallback(async (intent: EntryIntent) => {
    setBusy(intent.mode); setError('');
    rememberName(intent.name);
    const result = await send(intent.mode === 'create'
      ? { type: 'ROOM_CREATE', name: intent.name }
      : { type: 'ROOM_JOIN', name: intent.name, code: intent.code ?? '' });
    if (!result.ok) setError(result.message ?? 'Unable to continue.');
    setBusy(undefined);
  }, [send]);
  const requestSubmit = useCallback((mode: 'create' | 'join') => {
    if (busy || queuedIntent || !nameReady) return;
    const intent = buildIntent(mode);
    // A deliberate invite submission owns this attempt. Without this marker,
    // a rejected manual join was immediately repeated by the saved-name
    // auto-join effect as soon as its busy state cleared.
    if (mode === 'join' && initialCode) autoJoinAttempted.current = true;
    if (!connected) return setQueuedIntent(intent);
    void submit(intent);
  }, [buildIntent, busy, connected, initialCode, nameReady, queuedIntent, submit]);
  useEffect(() => {
    if (!connected || !queuedIntent || busy) return;
    const intent = queuedIntent;
    setQueuedIntent(undefined);
    void submit(intent);
  }, [busy, connected, queuedIntent, submit]);
  useEffect(() => {
    if (!autoJoinEligible.current || !connected || !initialCode || name.trim().length < 2 || busy || queuedIntent || autoJoinAttempted.current) return;
    autoJoinAttempted.current = true;
    void submit(buildIntent('join'));
  }, [buildIntent, busy, connected, initialCode, name, queuedIntent, submit]);
  const nameField = useRef<HTMLInputElement>(null);
  const submitEntry = () => {
    if (missingInvite) return;
    if (code && code.length !== 8) {
      setError('Enter all 8 characters of the room code.');
      return;
    }
    requestSubmit(initialCode || code ? 'join' : 'create');
  };
  const pendingMode = busy ?? queuedIntent?.mode;
  return (
    <motion.main className={initialCode ? "landing invited" : "landing"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="hero-copy">
        <img className="entry-fan" alt="" src="/entry-fan.svg" width="300" height="174" />
        <p className="eyebrow">A private table for 2–8 friends</p>
        <h1>Know your cards.<br /><em>Trust your read.</em></h1>
        <p className="lede">Remember your hand, trade high cards and stack matching ranks. Lowest score wins.</p>
        {!initialCode && <div className="entry-options">
          <a className="hero-cta" href="#join-table" onClick={() => nameField.current?.focus()}>Create or join a table <ArrowRight size={16} /></a>
          <button className="practice-button" type="button" disabled={Boolean(pendingMode)} onClick={onPractice}>
            <Play size={15} aria-hidden="true" /> Solo practice
          </button>
        </div>}
      </div>
      <form id="join-table" className="join-panel glass" aria-busy={Boolean(pendingMode)} onSubmit={(event) => { event.preventDefault(); submitEntry(); }}>
        {initialCode ? <div className="invite-heading"><span>Private invite</span><h2>Join this table</h2><strong aria-label={`Room code ${initialCode}`}>{initialCode}</strong></div> : <div className="entry-heading"><h2>Take a seat</h2><p>Create a table or paste a friend’s code or invite link.</p></div>}
        <label>Your display name<input ref={nameField} name="displayName" autoComplete="name" value={name} maxLength={20} disabled={Boolean(pendingMode)} aria-describedby={`display-name-hint${error ? ' entry-error' : ''}`} aria-invalid={Boolean(error)} onChange={(event) => { autoJoinEligible.current = false; setName(event.target.value); if (error) setError(''); }} onKeyDown={(event) => { if (event.key !== 'Enter') return; event.preventDefault(); submitEntry(); }} placeholder="What should friends call you?" /><span id="display-name-hint" className={`input-hint ${nameReady ? 'ready' : ''}`}>{nameReady ? <><Check size={12} />Ready as {name.trim()}</> : 'Use 2–20 characters so friends recognize you.'}</span></label>
        {initialCode ? (
          !missingInvite && <button type="submit" className="primary wide" aria-busy={pendingMode === 'join'} disabled={Boolean(pendingMode) || !nameReady}>{pendingMode === 'join' ? <><span className="button-spinner" />{connected ? 'Joining table…' : 'Connecting…'}</> : <>Join room <ArrowRight size={17} /></>}</button>
        ) : (
          <>
            <button type="button" className="primary wide" aria-busy={pendingMode === 'create'} disabled={Boolean(pendingMode) || !nameReady} onClick={() => requestSubmit('create')}>{pendingMode === 'create' ? <><span className="button-spinner" />{connected ? 'Opening table…' : 'Connecting…'}</> : <>Create private room <ArrowRight size={17} /></>}</button>
            <div className="or"><span>or join with a code</span></div>
            <div className="code-row"><input name="roomCode" autoCapitalize="characters" spellCheck={false} onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              if (code.length !== 8) setError('Enter all 8 characters of the room code.');
              else requestSubmit('join');
            }} aria-label="Room code" aria-describedby={error ? 'entry-error' : undefined} aria-invalid={Boolean(error)} className="code-input" value={code} disabled={Boolean(pendingMode)} onChange={(event) => { setCode(parseInvite(event.target.value)); if (error) setError(''); }} placeholder="ABCD2345" /><button type="submit" aria-busy={pendingMode === 'join'} disabled={Boolean(pendingMode) || code.length !== 8 || !nameReady}>{pendingMode === 'join' ? <span className="button-spinner" /> : null}{pendingMode === 'join' ? connected ? 'Joining…' : 'Connecting…' : 'Join'}</button></div>
          </>
        )}
        {queuedIntent && <div className="queued-entry" role="status"><span>Waiting for a table connection. Your details are held for this request.</span><button type="button" onClick={() => setQueuedIntent(undefined)}>Cancel</button></div>}
        {missingInvite ? <div className="expired-invite" role="alert"><strong>This table is no longer active.</strong><span>Room {initialCode} may have expired. Ask the host for a fresh link, or open a new table now.</span><div><button type="button" className="secondary" onClick={() => window.location.assign('/')}>Back home</button><button type="button" className="primary" disabled={Boolean(pendingMode) || !nameReady} onClick={() => requestSubmit('create')}>{pendingMode === 'create' ? <span className="button-spinner" /> : null}{pendingMode === 'create' ? connected ? 'Opening…' : 'Connecting…' : 'Start new table'}</button></div></div> : error && <p id="entry-error" className="form-error" role="alert">{friendlyEntryMessage(error)}</p>}
        <small>Play as a guest. No account needed.</small>
      </form>
    </motion.main>
  );
}

function friendlyEntryMessage(message: string): string {
  if (/does not exist|expired/i.test(message)) return 'That room is no longer active. Check the code or ask the host for a fresh invite.';
  if (/full/i.test(message)) return 'That table is full. Join the queue to keep your place.';
  if (/reconnect|network|respond/i.test(message)) return 'The table could not be reached yet. Check your connection and try again.';
  return message;
}

function rememberName(name: string): void {
  try {
    localStorage.setItem('cambrio:name', name);
  } catch {
    // Remembering a convenience value must never block room entry.
  }
}
