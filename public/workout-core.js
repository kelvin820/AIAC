// Guided workout: which set comes next, the rest countdown and the hold timer. Pure state, no DOM; time is passed in
// so a tab in the background still shows the right number when it comes back.
export const REST_CHOICES = [30, 60, 90, 120], DEFAULT_REST = 60, PREPARE = 3, EXTRA_REST = 15;
export const restSeconds = value => REST_CHOICES.includes(Number(value)) ? Number(value) : DEFAULT_REST;

// phase: ready -> (prepare -> hold ->) rest -> ready … -> finished
export function createSets({total, done = 0, rest = DEFAULT_REST, hold = null}) {
  let phase = done >= total ? 'finished' : 'ready', start = 0, end = 0;
  const left = now => Math.max(0, Math.ceil((end - now) / 1000));
  const begin = (next, now, seconds) => { phase = next; start = now; end = now + seconds * 1000; };
  const finishSet = now => { done++; if (done >= total) phase = 'finished'; else begin('rest', now, rest); };
  return {
    get phase() { return phase; }, get done() { return done; }, get total() { return total; },
    // Finish a counted set. Starts the rest, unless it was the last one.
    complete(now) { if (phase !== 'ready') return false; finishSet(now); return true; },
    startHold(now) { if (phase !== 'ready' || !hold) return false; begin('prepare', now, PREPARE); return true; },
    // Stop a hold early. Returns the seconds held, or 0 when there is nothing worth recording.
    stopHold(now) {
      if (phase === 'prepare') { phase = 'ready'; return 0; }
      if (phase !== 'hold') return 0;
      const held = Math.floor((now - start) / 1000); if (held < 1) { phase = 'ready'; return 0; }
      finishSet(now); return held;
    },
    skipRest() { if (phase === 'rest') phase = 'ready'; },
    addRest() { if (phase === 'rest') end += EXTRA_REST * 1000; },
    setRest(seconds) { rest = restSeconds(seconds); },
    // The number of planned sets follows the rows on screen; sets already done stay done.
    setTotal(next) { total = Math.max(next, done, 1); if (done >= total) phase = 'finished'; else if (phase === 'finished') phase = 'ready'; },
    // A row was removed. Removing a finished set also removes it from the count.
    remove(index) { if (index < done) done--; total = Math.max(1, total - 1); if (done >= total) phase = 'finished'; else if (phase === 'finished') phase = 'ready'; },
    // What changed since the last call, and the number to show.
    tick(now) {
      let event = null, held = 0;
      if (phase === 'prepare' && now >= end) { begin('hold', end, hold[1]); event = 'hold-start'; }
      if (phase === 'hold' && now >= end) { held = hold[1]; finishSet(end); event = 'hold-done'; }
      if (phase === 'rest' && now >= end) { phase = 'ready'; event = event ?? 'rest-over'; }
      return {event, held, phase, done, total, seconds:phase === 'hold' ? Math.floor((now - start) / 1000) : phase === 'prepare' || phase === 'rest' ? left(now) : 0};
    },
  };
}

// The next move of today that has no record yet, starting after the current one and wrapping round.
export function nextMove(picks, current = null) {
  const at = current ? picks.findIndex(p => p.move === current) : -1, order = [...picks.slice(at + 1), ...picks.slice(0, at + 1)];
  return order.find(p => p.move && !p.log && p.move !== current)?.move ?? null;
}
