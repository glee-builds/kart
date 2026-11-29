import savannaLoop from './savanna-loop.js';
import jungleFalls from './jungle-falls.js';
import moonlitDunes from './moonlit-dunes.js';

export const TRACKS = [savannaLoop, jungleFalls, moonlitDunes];
export const trackById = (id) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
