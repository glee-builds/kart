// The size to draw a canvas at: its size on screen, in CSS pixels, or null while it is hidden.
//
// A hidden canvas reports a width and height of 0. Its own width and height must never stand in for those: they
// count drawing pixels, which on a phone are two or three times the on-screen size, so using them made the
// drawing surface double on every frame until the phone ran out of memory and closed the page.
export function shownSize(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  return w > 0 && h > 0 ? [w, h] : null;
}
