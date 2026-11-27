import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

gsap.registerPlugin(ScrollTrigger);

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Smooth scrolling (Lenis) driving ScrollTrigger; skipped entirely under reduced motion. */
export function initMotion(): Lenis | null {
  if (prefersReducedMotion()) {
    document.documentElement.classList.add('reduced-motion');
    return null;
  }
  const lenis = new Lenis({ lerp: 0.12, smoothWheel: true, autoRaf: false });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  return lenis;
}

export { gsap, ScrollTrigger };
