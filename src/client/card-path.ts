type Box = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

// One continuous ease across the entire path. Reversing travel reverses the
// normal too, so two exchanging cards pass each other in separate lanes.
export function cardPath(from: Box, to: Box, paired: boolean, trailing: boolean) {
  const dx = to.left - from.left + (to.width - from.width) / 2;
  const dy = to.top - from.top + (to.height - from.height) / 2;
  const distance = Math.hypot(dx, dy);
  const arc = Math.min(paired ? 46 : 24, distance * .19) / (distance || 1);
  const times = Array.from({ length: 21 }, (_, i) => i / 20);
  const transform = times.map((time) => {
    const start = trailing ? .08 : 0;
    const t = Math.max(0, (time - start) / (1 - start));
    const progress = t * t * (3 - 2 * t);
    const lift = 4 * progress * (1 - progress);
    const x = dx * progress + dy * arc * lift;
    const y = dy * progress - dx * arc * lift;
    const angle = (dx >= 0 ? 1 : -1) * 6 * lift;
    const scale = (a: number, b: number) => (1 + (b / a - 1) * progress) * (1 + .04 * lift);
    return `translate3d(${x}px, ${y}px, 0) rotate(${angle}deg) scale(${scale(from.width, to.width)}, ${scale(from.height, to.height)})`;
  });
  return { times, transform, opacity: times.map((t) => t === 1 ? 0 : 1) };
}
