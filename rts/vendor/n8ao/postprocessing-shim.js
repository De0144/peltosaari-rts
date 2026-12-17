// Shim for the 'postprocessing' package: N8AO.js imports its Pass only for N8AOPostPass, which this game does not use
// (the game uses N8AOPass with its own render targets in src/jalki.js). Not part of N8AO.
export class Pass { constructor() { this.enabled = true; } }
