import type { PitchSpec } from '../types';

/** Official MLB Statcast geometry in feet (umpire POV: +x = 1st base / right, +y = up, +z = toward mound) */
export const MLB = {
  RELEASE_Z: 54.5,       // ft from back apex of home plate
  PLATE_Z: 1.417,        // front edge of home plate (17 in from apex)
  MITT_Z: -1.45,         // catcher's mitt pocket depth
  ZONE_HALF_W: 0.70833,  // 17 in / 2 = 8.5 in = 0.70833 ft
  ZONE_BOT: 1.55,        // average MLB bottom of strike zone (hollow of knee)
  ZONE_TOP: 3.45,        // average MLB top of strike zone (midpoint of torso)
  ZONE_CENTER_Y: 2.50,
  ZONE_HALF_H: 0.95,
  BALL_RADIUS: 0.12083,  // 1.45 in radius (official MLB edge-touch rule)
  SHADOW_MARGIN_IN: 2.5, // ±2.5 inches around effective zone edge = borderline shadow zone
  GRAVITY_FT_S2: 32.174,
  CAMERA_Z: -6.2         // umpire eye position behind plate
} as const;

/**
 * Pitch repertoire with TRUE Umpire-POV horizontal breaks for a Right-Handed Pitcher:
 * - Arm-side run (Sinker, Changeup) breaks toward 3B / viewer's LEFT (-x)
 * - Glove-side sweep (Sweeper, Cutter, Curve) breaks toward 1B / viewer's RIGHT (+x)
 * Left-Handed Pitchers automatically mirror hBreakRhp.
 */
export const PITCH_CATALOG: readonly PitchSpec[] = [
  {
    name: '4-Seam Fastball',
    short: '4-Seam',
    mph: [94, 101],
    rpm: [2250, 2600],
    hBreakRhp: [-0.65, -0.20],
    ivb: [1.15, 1.55]
  },
  {
    name: 'Sinker',
    short: 'Sinker',
    mph: [92, 97],
    rpm: [2000, 2320],
    hBreakRhp: [-1.40, -0.85],
    ivb: [0.35, 0.78]
  },
  {
    name: 'Sweeper',
    short: 'Sweeper',
    mph: [82, 87],
    rpm: [2550, 2980],
    hBreakRhp: [0.90, 1.55],
    ivb: [-0.20, 0.22]
  },
  {
    name: '12-6 Curveball',
    short: 'Curve',
    mph: [77, 83],
    rpm: [2650, 3100],
    hBreakRhp: [0.25, 0.70],
    ivb: [-1.25, -0.75]
  },
  {
    name: 'Circle Changeup',
    short: 'Change',
    mph: [84, 89],
    rpm: [1600, 1950],
    hBreakRhp: [-1.35, -0.85],
    ivb: [0.18, 0.58]
  },
  {
    name: 'Cutter',
    short: 'Cutter',
    mph: [89, 94],
    rpm: [2350, 2680],
    hBreakRhp: [0.25, 0.65],
    ivb: [0.60, 1.00]
  }
];
