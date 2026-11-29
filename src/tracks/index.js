import savannaLoop from './savanna-loop.js';

export const TRACKS = [savannaLoop];
export const trackById = (id) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
