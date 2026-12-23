// All tunable numbers for APEX CHAIN GP live here, so the feel of the game
// can be adjusted in one place without touching physics, AI or rendering code.

export const RACE = {
  laps: 3,
  totalKarts: 8,
  countdownSeconds: 3.2,
  finishSlowdown: 1.1,
};

export const TRACK = {
  halfWidth: 11.5,
  samples: 900,          // centre-line resolution used by physics and AI
  wallMargin: 2.4,       // distance past the road edge before the barrier stops a kart
  curbWidth: 1.6,
  railHeight: 1.25,
  offRoadSpeedFactor: 0.42,
  offRoadDrag: 1.8,
};

export const KART = {
  maxSpeed: 52,          // world units per second on tarmac
  reverseSpeed: 14,
  acceleration: 27,
  brakeForce: 46,
  coastDrag: 9,
  steerRate: 2.05,       // radians per second at low speed
  steerRateHighSpeed: 1.15,
  steerResponse: 9,
  driftMinSpeed: 17,
  driftTurnBonus: 1.38,  // extra turn rate while a drift is held
  driftChargeTiers: [0.55, 1.1, 1.75],   // seconds held to reach tier 1..3
  driftBoostTime: [0.65, 1.05, 1.55],
  driftBoostSpeed: [1.16, 1.24, 1.34],
  driftBoostIdle: [1.10, 1.14, 1.18],
  boostBaseTime: 2.1,
  boostBaseSpeed: 1.30,
  spinOutTime: 1.15,
  shieldTime: 6.0,
  gateBoostTime: 1.3,
  gateBoostSpeed: 1.16,
  chainMax: 5,
  chainHoldSeconds: 7.0,
  chainSpeedStep: 0.035,  // each chain step adds this much top speed while boosting
};

export const ITEMS = {
  nitro: {
    id: 'nitro',
    name: 'NITRO',
    color: '#ffbe0b',
    boostTime: 2.2,
    boostSpeed: 1.32,
  },
  shield: {
    id: 'shield',
    name: 'SHIELD',
    color: '#2ee59d',
    duration: 6.0,
  },
  missile: {
    id: 'missile',
    name: 'HOMING MISSILE',
    color: '#ff2e63',
    speed: 96,
    life: 5.0,
  },
  mine: {
    id: 'mine',
    name: 'MINE',
    color: '#ff7b2e',
    life: 40,
  },
  weights: {
    front:   { nitro: 18, shield: 38, missile: 12, mine: 32 },
    midfield:{ nitro: 34, shield: 24, missile: 22, mine: 20 },
    back:    { nitro: 42, shield: 12, missile: 32, mine: 14 },
  },
  boxRespawn: 4.0,
};

export const DRIVERS = [
  { name: 'ORBIT',     color: 0xff7b2e, accent: 0xffffff },
  { name: 'NOVA',      color: 0xff2e63, accent: 0xffd166 },
  { name: 'BLITZ',     color: 0xffbe0b, accent: 0x14192d },
  { name: 'VEX',       color: 0x9b5cff, accent: 0x2ee59d },
  { name: 'KIRA',      color: 0x2ee59d, accent: 0xff2e63 },
  { name: 'YOU',       color: 0x00e5ff, accent: 0xffffff },
  { name: 'SOL',       color: 0xff5e3a, accent: 0xffbe0b },
  { name: 'RIFTER',    color: 0x4f7dff, accent: 0x00e5ff },
];

export const COLORS = {
  skyTop: 0x1b1440,
  skyMid: 0xb04a7a,
  horizon: 0xffb36b,
  fog: 0x3a2350,
  ground: 0x1a1030,
  asphalt: 0x1d2338,
  curbA: 0xff3b6b,
  curbB: 0xf3f0ff,
  railLeft: 0xff2e9a,
  railRight: 0x00e5ff,
  gate: 0x00e5ff,
  sun: 0xffd08a,
  buildings: [0x241a4a, 0x2c1c5c, 0x1b2350, 0x3a1f5e],
  windows: ['#ffd166', '#ff8fab', '#7de8ff', '#c8b6ff', '#ffe8a3'],
};

export const TRACK_POINTS = [
  [0, 0, 0],
  [70, 0, -8],
  [132, 1, 6],
  [170, 3, 46],
  [162, 4, 100],
  [120, 5, 126],
  [68, 4, 108],
  [34, 3, 72],
  [-4, 2, 64],
  [-46, 1, 96],
  [-100, 2, 112],
  [-150, 4, 88],
  [-168, 3, 34],
  [-128, 1, -14],
  [-68, 0, -26],
];

export const ITEM_BOX_ROWS = [0.14, 0.43, 0.72];
export const GATE_FRACTIONS = [0.30, 0.585, 0.83];
