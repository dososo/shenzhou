const MINUS = '−';
const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
const pad = (n: number) => String(n).padStart(2, '0');

/** Loading progress 0..1 → countdown integer `from`..0 (T−10 … T−0). */
export function countdownValue(progress: number, from = 10): number {
  return Math.ceil(from * (1 - clamp01(progress)));
}

/** Milliseconds relative to T0 → "T−HH:MM:SS" / "T+HH:MM:SS". */
export function formatMissionClock(msFromT0: number): string {
  const sign = msFromT0 < 0 ? MINUS : '+';
  const total = Math.floor(Math.abs(msFromT0) / 1000);
  return `T${sign}${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

export interface Anchor {
  frame: number;
  t: number;
}

/** Piecewise-linear story clock: sequence frame → seconds relative to T0. */
export function clockAt(frame: number, anchors: Anchor[]): number {
  if (anchors.length === 0) return 0;
  const a = [...anchors].sort((x, y) => x.frame - y.frame);
  if (frame <= a[0].frame) return a[0].t;
  for (let i = 1; i < a.length; i++) {
    if (frame <= a[i].frame) {
      const span = a[i].frame - a[i - 1].frame;
      const k = span === 0 ? 1 : (frame - a[i - 1].frame) / span;
      return a[i - 1].t + k * (a[i].t - a[i - 1].t);
    }
  }
  return a[a.length - 1].t;
}

function ymd(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** "今天" / "昨天" / "N 天前", judged by calendar dates in the visitor's time zone. */
export function relativeDayLabel(launch: Date, now: Date, timeZone: string): string {
  const days = Math.round(
    (Date.parse(`${ymd(now, timeZone)}T00:00:00Z`) - Date.parse(`${ymd(launch, timeZone)}T00:00:00Z`)) / 86_400_000,
  );
  if (days <= 0) return '今天';
  if (days === 1) return '昨天';
  return `${days} 天前`;
}

export function elapsedParts(from: Date, now: Date) {
  const s = Math.floor(Math.max(0, now.getTime() - from.getTime()) / 1000);
  return {
    days: Math.floor(s / 86_400),
    hours: Math.floor((s % 86_400) / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
  };
}

const STORED = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;

function parseStored(s: string) {
  const m = STORED.exec(s);
  if (!m) throw new Error(`expected "YYYY-MM-DD HH:MM", got "${s}"`);
  return { y: m[1], mo: Number(m[2]), d: Number(m[3]), hh: m[4], mm: m[5] };
}

/** "1999-11-20 06:30" → "1999 年 11 月 20 日" (values are already Beijing time). */
export function formatBjtDate(s: string): string {
  const p = parseStored(s);
  return `${p.y} 年 ${p.mo} 月 ${p.d} 日`;
}

/** "2003-10-15 09:00" → "2003 年 10 月 15 日 09:00". */
export function formatBjtDateTime(s: string): string {
  const p = parseStored(s);
  return `${p.y} 年 ${p.mo} 月 ${p.d} 日 ${p.hh}:${p.mm}`;
}

const DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** 1–99 → Chinese numerals (二十四, 十四, 三十). */
export function chineseNumber(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new Error(`chineseNumber supports 1-99, got ${n}`);
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  if (tens === 0) return DIGITS[ones];
  return `${tens === 1 ? '' : DIGITS[tens]}十${ones ? DIGITS[ones] : ''}`;
}
