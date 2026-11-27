import * as THREE from 'three';
import { initMotion, prefersReducedMotion, ScrollTrigger, gsap } from './motion';
import { createCountdown } from './loader';
import { createSound } from './audio';
import { Stage } from '../three/stage';
import { Twin } from '../three/twin';
import { initTwinHud } from './twin-hud';

const reduce = prefersReducedMotion();
const lenis = initMotion();
const sound = createSound();

// S0 — the countdown reports real loading (fonts, scene build, Earth textures), then opens the gate.
const cdRoot = document.getElementById('countdown');
const countdown = cdRoot
  ? createCountdown(cdRoot, {
      instant: reduce,
      onChoose: (withSound) => {
        if (withSound) void sound.enable().then(() => sound.cue('ignite'));
      },
    })
  : null;
let fontP = 0;
let sceneP = 0;
let texP = 0;
const report = () => countdown?.set(0.15 * fontP + 0.15 * sceneP + 0.7 * texP);
void document.fonts.ready.then(() => {
  fontP = 1;
  report();
});
lenis?.stop();

const canvas = document.getElementById('gl') as HTMLCanvasElement | null;
const section = document.getElementById('twin');

// sound toggle in the top bar
const sndBtn = section?.querySelector<HTMLButtonElement>('[data-sound]');
const sndLabel = section?.querySelector<HTMLElement>('[data-sound-label]');
const paintSound = (on: boolean) => {
  sndBtn?.setAttribute('aria-pressed', String(on));
  if (sndLabel) sndLabel.textContent = on ? '声音 · 开' : '声音 · 关';
};
sound.onChange(paintSound);
sndBtn?.addEventListener('click', () => {
  if (sound.on) sound.disable();
  else void sound.enable();
});

const webgl2 = () => {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
};

const reveal = (onReady?: () => void) =>
  void (countdown?.done ?? Promise.resolve(false)).then(() => {
    lenis?.start();
    // Lenis measured the page while the gate covered it; measure again or the first scrollTo clamps to 0
    lenis?.resize();
    ScrollTrigger.refresh();
    section?.classList.add('is-ready');
    window.setTimeout(() => section?.classList.add('is-settled'), reduce ? 0 : 5200);
    onReady?.();
  });

if (canvas && section && webgl2()) {
  const coarse = matchMedia('(pointer: coarse)').matches || matchMedia('(max-width: 760px)').matches;
  const stage = new Stage(canvas, { high: !coarse });
  const missions = [...section.querySelectorAll<HTMLElement>('[data-mission]')].map((el) => ({ crewed: el.dataset.crewed === '1' }));
  const twin = new Twin(stage.renderer, missions);
  twin.reduced = reduce;
  sceneP = 1;
  report();

  const loader = new THREE.TextureLoader();
  const load = (url: string) => new Promise<THREE.Texture>((res, rej) => loader.load(url, res, undefined, rej));
  let loaded = 0;
  const tick = <T,>(t: T) => {
    loaded += 1;
    texP = loaded / 2;
    report();
    return t;
  };
  void Promise.all([load('/tex/earth-day.webp').then(tick), load('/tex/earth-clouds.webp').then(tick)])
    .then(([day, clouds]) => {
      twin.setEarthTextures(day, clouds);
      stage.renderer.initTexture(day);
      stage.renderer.initTexture(clouds);
    })
    .catch((err: unknown) => {
      console.error('[earth]', err);
      texP = 1;
      report();
    });

  const hud = initTwinHud(section, twin, lenis, sound);
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    stage.resize(w, h);
    twin.resize(w, h, stage.renderer.getPixelRatio(), parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
  };
  resize();
  window.addEventListener('resize', resize);
  twin.snap();

  // render only while the story is on screen and the tab is visible
  let last = performance.now();
  let tabVisible = !document.hidden;
  let onScreen = true;
  document.addEventListener('visibilitychange', () => {
    tabVisible = !document.hidden;
    last = performance.now();
  });
  new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    last = performance.now();
  }).observe(section);
  // inspection only: holds the scene and the HUD on the current frame (the layout probe measures a still)
  let held = false;
  stage.renderer.setAnimationLoop((now: number) => {
    if (!tabVisible || !onScreen || held) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const time = now / 1000;
    const frame = twin.update(hud.f, time, dt);
    stage.render(frame, time);
    hud.frame(stage.size.w, stage.size.h);
  });
  stage.renderer.compile(twin.scene, twin.camera);
  canvas.classList.add('is-live');

  reveal(() => {
    hud.ready();
    gsap.to(twin, { intro: 1, duration: reduce ? 0 : 4.2, ease: 'power2.out' });
  });
  // debugging/inspection handle (read-only use in the browser console)
  const hold = (on: boolean) => {
    // the callouts' fades step in the loop this stops: they end first, so the still is the settled one
    if (on && !held) hud.finish(stage.size.w, stage.size.h);
    held = on;
    last = performance.now();
  };
  (window as unknown as { __sz: unknown }).__sz = { twin, stage, hud, sound, lenis, hold };
} else {
  document.documentElement.classList.add('no-webgl');
  sceneP = 1;
  texP = 1;
  report();
  reveal();
}
