// Turns two readings of the same transfer into megabytes per second. It returns
// undefined until half a second has passed, so a number only appears once it
// means something.
export const createSpeedMeter = () => {
  let last = null;
  return (sent) => {
    const now = performance.now();
    if (!last) {
      last = { at: now, sent };
      return undefined;
    }
    const elapsed = now - last.at;
    if (elapsed < 500) return undefined;
    const speed = ((sent - last.sent) * 1000) / elapsed / (1024 * 1024);
    last = { at: now, sent };
    return speed;
  };
};