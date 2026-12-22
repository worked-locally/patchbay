/** One list drives both the key handling and the hints shown next to buttons. */
export const KEYS = {
  select: 'V', pan: 'X', device: 'D', link: 'C', trace: 'F', table: 'R', lens: 'P', zoomReset: '0',
  undo: 'Ctrl+Z', redo: 'Ctrl+Y', save: 'Ctrl+S', saveAs: 'Ctrl+Shift+S', open: 'Ctrl+O',
  duplicate: 'Ctrl+D', copy: 'Ctrl+C', cut: 'Ctrl+X', paste: 'Ctrl+V', selectAll: 'Ctrl+A', group: 'Ctrl+G', ungroup: 'Ctrl+Shift+G', lock: 'Ctrl+L',
  bundle: 'Ctrl+B', delete: 'Delete', escape: 'Esc', prevPage: 'Alt+PgUp', nextPage: 'Alt+PgDn',
  help: '?', search: 'Ctrl+K', print: 'Ctrl+P', connect: 'C', tidy: 'Alt+Shift+F', fit: 'Shift+1',
  zone: 'Z', shape: 'S', note: 'T', edit: 'Enter', faceplate: 'Enter', tunnel: 'U',
  // Browsers keep Ctrl+N and Ctrl+T for themselves.
  newPage: 'Alt+N', newProject: 'Alt+Shift+N',
  present: 'F5', presentAlt: 'Ctrl+Enter',
  forward: 'Ctrl+]', backward: 'Ctrl+[', front: 'Ctrl+Shift+]', back: 'Ctrl+Shift+[',
} as const;
export type Action = keyof typeof KEYS;

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

/** "Ctrl+Shift+G" on Windows and Linux, "⌘⇧G" on a Mac. */
export function fmt(k: string): string {
  if (!isMac) return k;
  return k.replace(/Ctrl\+/g, '⌘').replace(/Shift\+/g, '⇧').replace(/Alt\+/g, '⌥');
}

const NAMES: Record<string, string> = { delete: 'Delete', esc: 'Escape', pgup: 'PageUp', pgdn: 'PageDown', enter: 'Enter', f5: 'F5' };
const BRACKETS: Record<string, string> = { BracketLeft: '[', BracketRight: ']' };

/** Does this key event match a shortcut like "Ctrl+Shift+G"? Ctrl also matches Cmd. */
export function matches(e: KeyboardEvent, k: string): boolean {
  const parts = k.toLowerCase().split('+');
  const key = parts.pop()!;
  const want = { ctrl: parts.includes('ctrl'), shift: parts.includes('shift'), alt: parts.includes('alt') };
  if ((e.ctrlKey || e.metaKey) !== want.ctrl || e.altKey !== want.alt) return false;
  const name = NAMES[key] ?? key;
  // Option on a Mac turns letters into symbols, so fall back to the physical key.
  // Shift turns digits into symbols ("!" for 1), so digits also go by the physical key.
  // Brackets too: Shift turns them into braces.
  const ek = BRACKETS[e.code] ?? (e.altKey && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase()
    : /^[0-9]$/.test(name) && /^Digit[0-9]$/.test(e.code) ? e.code.slice(5)
    : e.key.length === 1 ? e.key.toLowerCase() : e.key);
  if (name.length === 1) return ek === name && (/[a-z0-9[\]]/.test(key) ? e.shiftKey === want.shift : true);
  return ek === name && e.shiftKey === want.shift;
}

export function Kbd({ k }: { k: string }) {
  return <span className="kbd">{fmt(k)}</span>;
}

/** Props for an icon-only button: a custom tooltip with the label and its shortcut. */
export const tip = (label: string, k?: string, pos: 'bottom' | 'right' | 'top' = 'bottom') => ({
  'data-tip': label,
  ...(k ? { 'data-key': fmt(k) } : {}),
  'data-tip-pos': pos,
  'aria-label': label,
});

/** What each shortcut does, for the help page and the on-screen key indicator. */
export const ACTION_LABELS: Record<Action, string> = {
  select: 'Select tool', pan: 'Pan tool', device: 'Device library', link: 'Draw link', trace: 'Trace a cable (Logical)', table: 'Records', lens: 'Switch Logical / Physical',
  zoomReset: 'Zoom to 100%', undo: 'Undo', redo: 'Redo', save: 'Save project', print: 'Print / PDF', saveAs: 'Save project as', open: 'Open project',
  duplicate: 'Duplicate', copy: 'Copy', cut: 'Cut', paste: 'Paste', selectAll: 'Select all', group: 'Group', ungroup: 'Ungroup', lock: 'Lock / unlock', bundle: 'Bundle / unbundle',
  delete: 'Delete', escape: 'Cancel / deselect', prevPage: 'Previous page', nextPage: 'Next page', help: 'Help', search: 'Search the canvas',
  connect: 'Connect selected to one device', tidy: 'Tidy layout', fit: 'Fit to screen',
  zone: 'Zone tool', shape: 'Shape tool', note: 'Text note', edit: 'Edit text', faceplate: 'Open the faceplate', tunnel: 'Create tunnels between selected',
  newPage: 'New page', newProject: 'New project',
  present: 'Present', presentAlt: 'Present (alternative)',
  forward: 'Bring forward', backward: 'Send backward', front: 'Bring to front', back: 'Send to back',
};

/** Show a shortcut on screen (if the preference is on). */
export function flashKey(action: Action, label?: string) {
  window.dispatchEvent(new CustomEvent('pb-key', { detail: { keys: fmt(KEYS[action]), label: label ?? ACTION_LABELS[action] } }));
}
