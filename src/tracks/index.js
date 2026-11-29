import skylineLoop from './skyline-loop.js';

export const TRACKS = [skylineLoop];
export const trackById = (id) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
