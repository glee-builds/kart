import savannaLoop from './savanna-loop.js';
import jungleFalls from './jungle-falls.js';
import moonlitDunes from './moonlit-dunes.js';
import coralCoast from './coral-coast.js';
import frostyPeaks from './frosty-peaks.js';
import sunsetCanyon from './sunset-canyon.js';
import { skyById } from '../config.js';

export const TRACKS = [savannaLoop, jungleFalls, moonlitDunes, coralCoast, frostyPeaks, sunsetCanyon];
export const trackById = (id) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];

// The track as it looks under a sky from SKIES: its own theme with the sky's laid over it.
// The sim ignores the theme, so a sky never changes the race. 'usual' returns the track itself.
export function withSky(def, skyId) {
  const sky = skyById(skyId);
  if (!sky.theme || !Object.keys(sky.theme).length || sky.theme.mood === def.theme?.mood && sky.id === 'night') return def;
  return { ...def, theme: { ...def.theme, ...sky.theme }, sky: sky.id };
}
