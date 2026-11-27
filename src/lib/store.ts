import missions from '../data/missions.json';
import sources from '../data/sources.json';
import { createFactStore, type MissionsFile, type SourcesFile } from './facts';

/** Build-time fact store: any read of a fact that is not verified with a known source fails the build. */
export const store = createFactStore(missions as unknown as MissionsFile, sources as unknown as SourcesFile);
