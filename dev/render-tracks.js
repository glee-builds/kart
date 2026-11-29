// Temporary test tracks for dev/render.html: the savanna points with ramps, secret paths and the new looks.
export function SAVANNA_EXTRA(base) {
  const common = { ramps: [{ at: 0.2 }, { at: 0.9 }], shortcuts: [{ from: 0.64, to: 0.76, side: 1 }, { from: 0.47, to: 0.59, side: -1 }] };
  return {
    savanna: { ...base, ...common },
    jungle: {
      ...base, ...common, id: 'jungle-test', name: 'Jungle Falls',
      theme: { ...base.theme, skyTop: '#2f8fd8', skyBottom: '#d4f0d2', ground: '#2f6f3a', road: '#8f6f4c', verge: '#3f8a3e', wood: '#8a5a30', fog: '#c2e6c4', fogNear: 90, fogFar: 700, glow: '#ffd23f' },
      scenery: [{ type: 'jungle', density: 1 }, { type: 'waterfall', at: 0.36 }, { type: 'sun' }, { type: 'arch', at: 0 }],
    },
    dunes: {
      ...base, ...common, id: 'dunes-test', name: 'Moonlit Dunes',
      theme: { skyTop: '#0b1540', skyBottom: '#2b3a78', ground: '#cdbf9e', road: '#76687a', line: '#ffeccc', kerbA: '#e0553d', kerbB: '#f6ecd2', glow: '#ffb347', mood: 'night', barrier: 'wood', wood: '#a06a3a', fog: '#2b3a78', fogNear: 90, fogFar: 900, skyLight: '#b8c4ff', groundLight: '#8a86a8' },
      scenery: [{ type: 'dunes', density: 1 }, { type: 'cactus', density: 1 }, { type: 'moon' }, { type: 'arch', at: 0 }],
    },
  };
}
