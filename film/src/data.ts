/**
 * Node-side entry for film/build.mjs: everything the build needs from the film's sources, in one
 * bundle (the repo's TypeScript uses extensionless imports, which Node cannot load directly).
 */
export { ALLOWED, factText, flights, own, steps } from './copy';
export { DURATION, FLEET_END, FLEET_START, FPS, MIX, PAUSE, PAUSE_AT, T, beats, missionAt, scoreEvents, shotAt } from './timeline';
export { store } from '../../src/lib/store';
