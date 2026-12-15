# Cambrio interaction and visual system

Cambrio should feel like a focused native card game, not a themed casino page. The table is the product. Branding and settings stay compact so names, remembered positions, discard state, and the local hand receive most of the screen.

## Visual language

The implementation centralizes product tokens in `:root`: raised/subtle surfaces, panel/control/card radii, restrained elevation, mint focus rings, fast/state motion durations, and a shared ease-out curve. Components should consume those tokens instead of introducing a new radius, glow, or transition for each state.

- **Ink** `#24244e` anchors navigation and headings.
- **Table indigo** fades from `#4a4c9c` to `#30336e` behind the cards.
- **Action violet** `#6241d9` marks the primary action.
- **Card blue** `#2266e7` and two facets frame a single white spark.
- **Signal mint** `#68d7b2` / `#239172`: current turn, legal targets, connection, and successful actions.
- **Error red** `#c94b56`: wrong stacks, urgent timers, removal, and destructive feedback only.
- **Cool neutral** `#f3f5fa` / white: lobby, onboarding, prompts, and face-up cards. Beige is not part of the palette.

The Cambrio mark pairs offset mint and violet cards. The spark appears on the front card, the deck backs and Nova’s card. Rounded Nunito headings and buttons sit alongside Bricolage Grotesque supporting text. Both fonts are served locally.

Card faces also use code-native SVG suit marks rather than operating-system suit glyphs. This keeps Hearts, Diamonds, Clubs, and Spades crisp and correctly proportioned from a compressed eight-player rail through the full-size local hand. Ranks use a restrained card-face type treatment so Q, 10, and the other crowded corners remain immediately legible.

## Getting to the table

The white entry screen puts Nova beside a single create/join form, with solo practice below. On phones the form moves below Nova. A dice button suggests a name. An invitation opens the join form directly. Players can paste a full invitation link or just the code.

A private draw shows its points and any power available on discard. Portrait layouts reserve a separate decision area when space permits and hide the inactive piles when it does not. During a mandatory gift, only the giver gets targets. Other seats see a waiting message and cannot draw or select a power until the transfer ends.

## Spatial memory

- Starting slots are always TL, TR, BL, BR. Removing or replacing a card never moves the other identities.
- Fifth and sixth local cards occupy stable +1/+2 positions without reordering TL/TR/BL/BR.
- Seven opponents use a 4+3 portrait grid at every portrait height, including 320×568. That narrowest layout reduces only remote-card scale so every identity remains visible at once while the local four-card hand keeps full, direct targets. Landscape and desktop retain one row. Seat order and each opponent's TL/TR/BL/BR geometry never change.
- In seven- and eight-player portrait games, opponent targeting uses a focus-plus-overview model. The stable 4+3 seat grid never reflows: the player first chooses an opponent, then a compact focus panel promotes only that opponent's TL/TR/BL/BR/+1/+2 slots to 47–50px direct targets. Roomier and landscape layouts retain one-tap in-place card targeting.
- The local viewer may occupy any authoritative seat. Their hand is always promoted to the bottom interaction zone while opponents retain authoritative relative order; disconnect, turn, and ready state never reorder the ring.
- Empty slots remain outlined and labeled. The absence of a card is meaningful game information.

## Direct interaction

- A globally available **How to play** guide teaches the round as Remember → Take a turn → Race to stack, then explains powers, Cambrio, and card values. It is a contained, scrollable dialog on short screens, supports Escape, restores keyboard focus, and never changes or pauses authoritative state.
- Tap the deck to draw.
- After a draw, tap **Discard** or tap one highlighted owned slot to replace it.
- Other players never borrow the viewer's private draw panel. Their hidden draw travels from the deck to a named, face-down decision card physically attached to their seat. That card remains staged through **DRAWING → CHOOSING**, then becomes the exact source for **DISCARDING** or **SWAPPING**.
- A local draw keeps its decision surface hidden through the card's landing frames, then reveals the card and controls together. A white empty panel must never flash underneath a card in flight.
- During an open stack race, tap any remembered table card directly. There is no stack-mode button and no player-selection modal.
- Power cards immediately mark only legal targets. A compact numbered action strip shows the completed and current step; the selected source stays visibly numbered on the physical card, so Jack/Queen and Black King never depend on a sentence to explain what happens next. Dense portrait mode quiets unrelated seats, labels the chosen opponent, and uses peek/swap marks on the focused cards rather than repeating numbered badges across every remote hand.
- Choose a target, then hold the peek control with a pointer, Space or Enter. Release, cancel, blur or hide the page to conceal locally before the acknowledgement. The server turn deadline still applies.
- Black King reveals the selected cards together while held. With a card in each hand, release to choose **Swap** or **Keep**.
- The Black King decision is a distinct concealed server state: both ranks are removed from the browser projection before **Swap** or **Keep** appears.
- Action hit areas never translate while awaiting input. The deck signals readiness with light and shadow only, so a fast touch, keyboard activation, and browser automation all acquire the same stable target.
- The mobile lobby lists occupied seats in two columns and shows the current count out of eight. Keep the deal or ready control visible at 320×568.
- Keep the invite link and the room code together. Hide the lobby illustration where space is tight.
- Clipboard failure stays inline beside the room heading, names the shareable room code, remains visible in the shortest mobile layout, and does not rely on a transient toast.
- Discard and replacement acknowledgements use explicit **Discarding…** and **Swapping cards…** copy plus a restrained spinner; legal targets lock immediately so slow networks cannot look like a missed tap or accept a second decision.
- One browser serializes conflicting authoritative intents while a request is pending. This prevents draw/power/Cambrio/stack races from the same expected version without weakening simultaneous stack attempts from different players.
- Turn ownership uses coordinated copy, shape, and motion: the header names the player, their fixed hand receives a mint outline, the local label changes to **YOUR TURN**, the deck label changes from **DECK** to **DRAW**, and the 45-second clock uses a numeric progress ring. No single cue carries the meaning alone.

## Motion and feedback

- A card identity keeps a shared layout identity while moving between slots and piles; the animation communicates the state change instead of decorating it.
- Blind swaps and Black King exchanges animate two numbered, face-down cards between their exact player and slot endpoints on a sub-second path. A draw takes 280 ms, a discard 320 ms, a stack 380 ms, a penalty 440 ms, a transfer 500 ms and a two-card exchange 580 ms. The player who discards a visible draw sees that same face throughout its path. Observers see the back turn over once the server confirms the discard. A short public movement cue names player/slot endpoints while the destination remains empty until arrival, so there is no ambiguous duplicate state.
- A replacement or stack travels from the exact source to the discard. Highlight the departure slot during flight. The header names the endpoints for up to 2.1 seconds, including in reduced motion. Assistive technology receives the full spatial names.
- Replacements use two numbered paths with staggered starts: the old slot lifts first toward discard, then the staged hidden draw follows into that exact vacancy. Wrong-stack penalties likewise travel from the deck into the recipient's stable +1/+2 slot instead of appearing instantly.
- Cambrio and zero-card endings occupy the permanent turn-status column with the current player and remaining-turn count; they never cover an opponent card.
- Notices belong to the screen that created them. Spatial swaps, deal instructions, ending calls, and rematch confirmation use their native table/lobby state instead of duplicate toasts over the hand.
- Correct stack: selected card lifts/scales, travels to discard, success cue remains long enough to read.
- Wrong stack: selected card shakes in place, penalty occupies the next stable slot, and an explicit penalty cue remains visible for 1.5 seconds.
- Drawn cards enter from the deck side; prompt surfaces use short spring transitions without bounce-heavy staging.
- Long card travel uses one compositor-friendly `translate3d / rotate / scale` transform rather than separately animated transform properties. Persistent readiness cues animate a non-interactive ring or pseudo-element, never the button or card hit target itself.
- Reduced-motion users receive near-instant state changes with the same textual and color feedback.
- Native vibration, when available, is brief and consistent: selection, success, and wrong-stack patterns are distinct. Visual feedback never depends on haptics.
- When effects are enabled, local turn ownership adds a restrained two-note cue and short haptic pattern exactly once as control changes hands. Stage updates within the same turn stay silent.

## Accessibility and input safety

- Primary controls meet the 44px iPhone convention; game cards remain large direct targets in normal portrait play. The compact home screen exposes a first-viewport action that moves directly to the entry form. The narrowest portrait and landscape compactions preserve readable card labels and full card height.
- The mobile table respects iPhone notch and home-indicator safe areas and suppresses page overscroll, keeping rapid stack taps inside the game surface.
- Every hidden card has an accessible spatial name (for example, “bottom left card”). Interactive labels state the authorized action, such as **tap to attempt stack**, **peek target**, or **swap target**, without exposing the face.
- Focus uses the same mint target language as touch highlighting. Color is always paired with copy, shape, or motion.
- Rules, account, and pause dialogs trap focus, support Escape when dismissal is legal, and restore focus to the invoking control. Mandatory states remain non-dismissible.
- Sound settings live in both the desktop utility bar and the player panel, keeping effects and ambience available when compact mobile chrome hides secondary utility icons.
- Duplicate client decisions are locked while awaiting acknowledgement. The server additionally coalesces identical in-flight action IDs, rate-limits guess spam, and remains authoritative for every result.
- Initial hold-to-peek handles pointer up, pointer leave, pointer cancellation, blur, and page hiding. It conceals locally before sending completion, including when cancellation arrives before the start acknowledgement.
- Browser storage is an enhancement rather than a prerequisite: blocked `localStorage` keeps a stable in-memory guest identity for the active tab, and blocked `sessionStorage` does not invalidate hosted action responses.
- Create/join intent entered before the realtime connection finishes is held as a visible **Connecting…** state and submitted exactly once after transport recovery, instead of becoming a dead Enter key or ambiguous tap.
- A temporary transport failure keeps the table visible in a **Reconnecting** state. Recovery restores the same server-owned seat; only session initialization failures use the fatal screen.
- Full or active tables use a dedicated queue screen with a stable position, seated-player count, explicit departure, and automatic promotion when a seat becomes available.
- A host removal invalidates that socket’s membership and returns the removed player home with a short explanation; no client remains on a stale table.
- Turn and power decisions carry the authoritative game version. Delayed packets are rejected, while stack attempts remain tied to their discard generation so the realtime race stays fair.

## Reference principles

The implementation follows direct-manipulation, contextual-control, feedback, accessibility, and haptic guidance from [Apple's game controls](https://developer.apple.com/design/human-interface-guidelines/game-controls), [Apple's games guidance](https://developer.apple.com/design/human-interface-guidelines/designing-for-games), [Apple accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), and [Apple haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics). Target sizing follows [WCAG 2.2 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html). Card movement uses [Motion shared layout transitions](https://motion.dev/docs/react-layout-animations).
