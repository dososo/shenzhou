import { countdownValue } from './lib/time';

/**
 * S0: the countdown follows real loading progress. The shown value eases toward the real one and
 * moves at most one count per ~90 ms, so every number from 10 to 0 is visible; it never waits
 * longer than `timeoutMs`. With `instant` (reduced motion) the shown value jumps to the real one.
 *
 * At zero the gate opens: the visitor enters with sound (the click is the user gesture the
 * browser requires before audio may start) or muted. `done` resolves after that choice.
 */
export function createCountdown(
  root: HTMLElement,
  { timeoutMs = 8000, instant = false, onChoose = (_withSound: boolean) => undefined as void } = {},
) {
  const num = root.querySelector<HTMLElement>('[data-count]');
  const bar = root.querySelector<HTMLElement>('[data-bar]');
  const status = root.querySelector<HTMLElement>('[data-status]');
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-choose]')];
  const MAX_STEP = 1 / 54; // per frame: a full 10→0 count takes at least ~0.9 s at 60 fps
  let target = 0;
  let shown = 0;
  let loaded = false;
  let chosen = false;
  let raf = 0;
  let lastText = '';
  let resolveDone: (withSound: boolean) => void = () => undefined;
  const done = new Promise<boolean>((r) => (resolveDone = r));

  const paint = () => {
    const text = String(countdownValue(shown)).padStart(2, '0');
    if (num && text !== lastText) {
      num.textContent = text;
      lastText = text;
    }
    if (bar) bar.style.transform = `scaleX(${shown})`;
  };

  const choose = (withSound: boolean) => {
    if (chosen || !loaded) return;
    chosen = true;
    // must run inside the click handler: audio may only start from a user gesture
    onChoose(withSound);
    root.classList.add(withSound ? 'is-ignite' : 'is-quiet');
    window.setTimeout(() => root.classList.add('is-done'), withSound && !instant ? 420 : 0);
    window.setTimeout(() => root.remove(), instant ? 50 : 1500);
    resolveDone(withSound);
  };
  buttons.forEach((b) => b.addEventListener('click', () => choose(b.dataset.choose === 'sound')));

  /** loading finished (or timed out): open the gate */
  const finish = () => {
    if (loaded) return;
    loaded = true;
    window.cancelAnimationFrame(raf);
    window.clearTimeout(timer);
    shown = target = 1;
    paint();
    root.classList.add('is-loaded');
    root.setAttribute('aria-busy', 'false');
    if (status) status.textContent = '准备就绪 · READY';
    buttons.forEach((b) => (b.disabled = false));
    window.setTimeout(() => buttons[0]?.focus({ preventScroll: true }), instant ? 0 : 500);
  };

  const step = () => {
    raf = 0;
    if (loaded) return;
    const gap = target - shown;
    shown = instant ? target : Math.min(target, shown + Math.max(0.004, Math.min(MAX_STEP, gap * 0.12)));
    paint();
    if (shown >= 1) {
      window.setTimeout(finish, instant ? 0 : 250);
      return;
    }
    if (shown < target) raf = window.requestAnimationFrame(step);
  };

  const timer = window.setTimeout(finish, timeoutMs);
  paint();

  return {
    set(p: number) {
      if (loaded) return;
      target = Math.max(target, Math.min(1, Number.isFinite(p) ? p : 0));
      if (!raf && shown < target) raf = window.requestAnimationFrame(step);
    },
    finish,
    /** resolves with true when the visitor entered with sound */
    done,
  };
}
