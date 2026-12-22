import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { LESSONS, useTour, type Start } from '../ui/tutorial';
import { Kbd } from '../ui/shortcuts';
import { BrandMark } from './BrandMark';

type Box = { x: number; y: number; w: number; h: number; clear?: number };

/** One box around everything the selectors find on screen. */
function boxOf(selectors: string[]): Box | null {
  const rects = selectors.flatMap((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && r.width + r.height ? [r] : []; });
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.left)) - 6, y = Math.min(...rects.map((r) => r.top)) - 6;
  const box: Box = { x, y, w: Math.max(...rects.map((r) => r.right)) + 6 - x, h: Math.max(...rects.map((r) => r.bottom)) + 6 - y };
  // Inside the device drawer the card stands clear of the whole drawer, not on top of its neighbours.
  const drawer = document.querySelector(selectors[0])?.closest('.library')?.getBoundingClientRect();
  if (drawer) box.clear = drawer.right;
  return box;
}

const CARD_W = 320, CARD_H = 210;
/** Beside the lit box, on whichever side has room; without one, bottom right. */
function place(b: Box | null): React.CSSProperties {
  if (!b) return { right: 24, bottom: 90 };
  const W = window.innerWidth, H = window.innerHeight;
  const clamp = (v: number, max: number) => Math.max(12, Math.min(v, max));
  const top = clamp(b.y + b.h / 2 - CARD_H / 2, H - CARD_H - 12), left = clamp(b.x + b.w / 2 - CARD_W / 2, W - CARD_W - 12);
  if (b.y < 90) return { left, top: b.y + b.h + 16 };
  const right = b.clear ?? b.x + b.w;
  if (right + 16 + CARD_W < W) return { left: right + 16, top };
  if (b.x - 16 - CARD_W > 0) return { left: b.x - 16 - CARD_W, top };
  return { left, top: b.y > H / 2 ? b.y - CARD_H - 16 : b.y + b.h + 16 };
}

function Welcome() {
  const theme = useStore((s) => s.theme);
  const { menu, close } = useTour();
  return (
    <div className="tour-scrim">
      <div className="tour-modal panel welcome" role="dialog" aria-modal="true" aria-label="Welcome to Patchbay">
        <span className="tour-logo"><BrandMark dark={theme === 'dark'} /></span>
        <h2>Welcome to Patchbay</h2>
        <p className="muted">Network diagrams that look as good as they read.</p>
        <button className="btn solid tour-go" autoFocus onClick={menu}>Start tutorial</button>
        <span className="muted small">Recommended for first-time users</span>
        <button className="tour-link" onClick={close}>Skip and let me explore</button>
      </div>
    </div>
  );
}

function LessonList() {
  const theme = useStore((s) => s.theme);
  const { done, start, close } = useTour();
  const next = LESSONS.findIndex((l) => !done.includes(l.id));
  return (
    <div className="tour-scrim">
      <div className="tour-modal panel" role="dialog" aria-modal="true" aria-label="Tutorials">
        <header className="tour-head">
          <span className="tour-logo small"><BrandMark dark={theme === 'dark'} /></span>
          <div><h2>Tutorials</h2><span className="muted small">{done.length} of {LESSONS.length} done. Pick any, in any order. Your own work stays as it is.</span></div>
        </header>
        {LESSONS.map((l, i) => (
          <button key={l.id} className={'tour-row' + (i === next ? ' next' : '')} onClick={() => start(i)}>
            <span className={'tour-num' + (done.includes(l.id) ? ' done' : '')}>{done.includes(l.id) ? '✓' : i + 1}</span>
            <span className="tour-what"><b>{l.title}</b><span className="muted small">{l.summary}</span></span>
            <span className="tour-cta">{i === next ? 'Start' : done.includes(l.id) ? 'Again' : ''}</span>
          </button>
        ))}
        <button className="tour-link" onClick={close}>Close and explore</button>
      </div>
    </div>
  );
}

function LessonCard() {
  const { lesson, step, advance, start, menu, close } = useTour();
  const l = LESSONS[lesson];
  const st = l.steps[step];
  const [box, setBox] = useState<Box | null>(null);
  const was = useRef<Start>(useStore.getState());

  useEffect(() => {
    was.current = useStore.getState();
    setBox(null);
    if (!st) return;
    // Watch the app rather than hook into it: a step is over once what it asked for has happened.
    let over = 0;
    const tick = () => {
      const s = useStore.getState();
      setBox((b) => { const n = st.target ? boxOf(st.target(s)) : null; return JSON.stringify(n) === JSON.stringify(b) ? b : n; });
      if (st.done?.(s, was.current) && !over) over = window.setTimeout(advance, 350);
    };
    tick();
    const id = window.setInterval(tick, 120);
    return () => { window.clearInterval(id); window.clearTimeout(over); };
  }, [lesson, step, st, advance]);

  if (!st) {
    const next = lesson + 1 < LESSONS.length ? lesson + 1 : null;
    return (
      <div className="tour-scrim">
        <div className="tour-modal panel welcome" role="dialog" aria-label="Lesson complete">
          <span className="tour-num done big">✓</span>
          <h2>{l.title}: done</h2>
          {next !== null && <button className="btn solid tour-go" autoFocus onClick={() => start(next)}>Next: {LESSONS[next].title}</button>}
          <button className="tour-link" onClick={menu}>All tutorials</button>
          <button className="tour-link" onClick={close}>Back to my work</button>
        </div>
      </div>
    );
  }
  return (
    <>
      {box && <div className={'tour-ring' + (st.clear ? '' : ' dim')} style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
      <div className="tour-card panel" role="status" style={st.clear ? { right: 24, bottom: 90 } : place(box)}>
        <div className="tour-kicker"><span>Lesson {lesson + 1} of {LESSONS.length} · step {step + 1} of {l.steps.length}</span><button onClick={close}>Exit</button></div>
        <b className="tour-title">{st.title}</b>
        <p>{st.text}</p>
        <div className="tour-foot">
          {st.key ? <Kbd k={st.key} /> : <span />}
          {st.done ? <button className="tour-skip" onClick={advance}>Skip step</button> : <button className="btn solid" onClick={advance}>Next</button>}
        </div>
      </div>
    </>
  );
}

export function Tutorial() {
  const view = useTour((s) => s.view);
  if (view === 'off') return null;
  return <div className="tour">{view === 'welcome' ? <Welcome /> : view === 'list' ? <LessonList /> : <LessonCard />}</div>;
}
