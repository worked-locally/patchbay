import { useStore } from '../store';

let say: (t: string) => void = () => {};
/** The app's toast, registered once by App. */
export const setConnectSay = (fn: (t: string) => void) => { say = fn; };
/** Show a toast from anywhere. */
export const toast = (t: string) => say(t);

/** Run "connect many" on the selection (or onto `target` while picking) and report what happened. */
export function connect(target?: string) {
  const st = useStore.getState();
  const r = st.connectMany(target);
  if (r === 'none') return;
  if (r === 'pick') {
    const n = useStore.getState().connectPick?.length ?? 0;
    say(`Click the device to connect ${n === 1 ? 'it' : `these ${n}`} to. Esc cancels.`);
    return;
  }
  if (r === 'ambiguous') { say('Select one switch together with the end devices, or only the end devices.'); return; }
  const hub = useStore.getState().diagram.devices.find((x) => x.id === r.hub)?.hostname ?? 'it';
  if (!r.made) {
    say(r.full ? `${hub} is out of free ports.` : 'Nothing to connect. Those devices already have cables.');
    return;
  }
  const ports = r.ports.length > 1 ? `${r.ports[0]}–${r.ports[r.ports.length - 1]}` : r.ports[0] ?? '';
  const direct = r.made - r.chained;
  const extra = [r.chained ? `${r.chained} PC${r.chained > 1 ? 's' : ''} behind phones` : '', r.full ? `${r.full} didn't fit (out of ports)` : '', r.skipped ? `${r.skipped} already wired` : ''].filter(Boolean);
  say(`Connected ${direct} to ${hub}${ports ? ' · ' + ports : ''}${extra.length ? ' · ' + extra.join(' · ') : ''}`);
}
