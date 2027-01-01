// A gentle warning that today's play time is nearly used up: during the last two minutes of racing a small sun
// sinks behind a horizon at the top of the screen, so the all-done screen is expected and not a surprise.
// It is a picture only: no numbers, no sound, and it takes no taps.
export const SUNDOWN = 120; // seconds of play time left when the sun appears

// How far the sun has sunk, 0 (just appeared) to 1 (gone), or null when it should not show:
// no limit set, or more than SUNDOWN seconds left.
export function sunLevel(remaining) {
  if (!Number.isFinite(remaining) || remaining > SUNDOWN) return null;
  return Math.min(1, Math.max(0, 1 - remaining / SUNDOWN));
}

export function createSundown(root = document.body) {
  const el = document.createElement('div');
  el.className = 'sundown';
  el.hidden = true;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Play time is nearly over for today');
  el.innerHTML = '<i class="sun"></i><i class="ground"></i>';
  root.append(el);
  const sun = el.firstChild;
  let shown = null;
  return {
    // remaining: seconds of play time left; racing: only shown during a race
    update(remaining, racing) {
      const level = racing ? sunLevel(remaining) : null;
      const step = level === null ? null : Math.round(level * 100); // whole steps, so the page is not restyled every frame
      if (step === shown) return;
      shown = step;
      el.hidden = step === null;
      if (step !== null) sun.style.transform = `translateY(${step}%)`;
    },
  };
}
