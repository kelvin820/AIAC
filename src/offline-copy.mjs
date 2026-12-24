// The hosted version keeps its data on the server. This keeps just enough on the phone to train without a connection:
// the strength record and today's list, plus sets that still have to be uploaded. No activities, HRV, chat or credentials.
import {strengthAction, strengthView} from './strength-coach.mjs';

const COPY = 'aiac-offline-copy', QUEUE = 'aiac-offline-logs';
const dateIn = (timezone, at) => new Intl.DateTimeFormat('en-CA', {timeZone:timezone}).format(at);

export function createOfflineCopy({storage, now = () => new Date()}) {
  const read = (key, empty) => { try { return JSON.parse(storage.getItem(key)) ?? empty; } catch { return empty; } };
  const queued = () => read(QUEUE, []);
  const viewFor = (strength, view, today) => view?.today === today ? view : strengthView({strength}, today);
  function add({strength, strengthView:view}, log) {
    const logs = [...strength.logs.filter(l => !(l.date === log.date && l.move === log.move)), log], days = [...new Set([...view.days ?? [], log.date])].sort().reverse();
    const picks = view.picks.map(p => p.move === log.move && log.date === view.today ? {...p, log, progress:null} : p), start = new Date(`${view.today}T12:00:00Z`); start.setUTCDate(start.getUTCDate() - 7);
    return {strength:{...strength, logs}, strengthView:{...view, picks, days, done:picks.filter(p => p.log).length, week:days.filter(d => d > start.toISOString().slice(0, 10) && d <= view.today).length}};
  }
  return {
    queued,
    remember(state) { try { storage.setItem(COPY, JSON.stringify({timezone:state.context.timezone, strength:state.strength, view:state.strengthView})); } catch { /* no room: the app still works online */ } },
    forget() { storage.removeItem(COPY); },
    open() {
      const copy = read(COPY, null); if (!copy?.strength || !copy.view?.ready) return null;
      const view = viewFor(copy.strength, copy.view, dateIn(copy.timezone, now()));
      return queued().reduce(add, {strength:copy.strength, strengthView:view});
    },
    // Checks the sets with the same rules as the server, then keeps them until they can be uploaded.
    record(state, body) {
      const timezone = state.context?.timezone ?? read(COPY, null)?.timezone ?? 'Asia/Taipei', at = now(), date = dateIn(timezone, at), trial = structuredClone({strength:state.strength});
      strengthAction(trial, body, date, at.toISOString());
      const log = trial.strength.logs.find(l => l.date === date && l.move === body.move);
      try { storage.setItem(QUEUE, JSON.stringify([...queued().filter(l => !(l.date === date && l.move === log.move)), log])); } catch { throw Error('這台裝置存不下紀錄，請連上網路再試。'); }
      return add({strength:state.strength, strengthView:viewFor(state.strength, state.strengthView, date)}, log);
    },
    uploaded(log) { storage.setItem(QUEUE, JSON.stringify(queued().filter(l => !(l.date === log.date && l.move === log.move && l.at === log.at)))); }
  };
}
