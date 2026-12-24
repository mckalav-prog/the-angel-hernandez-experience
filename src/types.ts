export type Handedness = 'R' | 'L';

export type GamePhase =
  | 'IDLE'
  | 'WINDUP'
  | 'FLIGHT'
  | 'AWAITING_CALL'
  | 'RESULT'
  | 'REPLAY'
  | 'HECKLE_SPOTLIGHT'
  | 'EJECTING'
  | 'GAME_OVER';

export type CrowdMood = 'ELECTRIC' | 'CHEERING' | 'CALM' | 'RESTLESS' | 'HOSTILE';

export interface PitchSpec {
  name: string;
  short: string;
  mph: [number, number];
  rpm: [number, number];
  /** Arm-side/glove-side horizontal break in feet for a RHP from umpire POV (+x = 1B/right, -x = 3B/left). Mirrored for LHP. */
  hBreakRhp: [number, number];
  /** Induced vertical break (Magnus lift) in feet (+ = ride/backspin, - = topspin drop). */
  ivb: [number, number];
}

export interface StatcastPitch {
  spec: PitchSpec;
  pitcherHand: Handedness;
  batterHand: Handedness;
  mph: number;
  rpm: number;
  /** Effective horizontal break in feet (+ = toward 1B/right, - = toward 3B/left) */
  hBreakFt: number;
  /** Effective induced vertical break in feet */
  ivbFt: number;
  /** Total gravity drop over plateTime in feet */
  gravityDropFt: number;
  /** Flight time from release to front of home plate (seconds) */
  plateTime: number;
  /** Flight time from release to catcher's mitt (seconds) */
  totalTime: number;
  relX: number;
  relY: number;
  plateX: number;
  plateY: number;
  isStrike: boolean;
  isBorderline: boolean;
  /** Signed distance from effective ball-edge strike zone boundary in inches (negative = inside, positive = outside) */
  edgeDistIn: number;
}

export interface PitchRecord {
  plateX: number;
  plateY: number;
  isStrike: boolean;
  calledStrike: boolean;
  isCorrect: boolean;
  isBorderline: boolean;
  mph: number;
  pitchShort: string;
  edgeDistIn: number;
}

export interface NormalizedPoint {
  nx: number;
  ny: number;
}

export interface SceneCalibration {
  id: 'rhb' | 'lhb';
  imageUrl: string;
  batterHand: Handedness;
  pitcherHand: Handedness;
  plateFrontLeft: NormalizedPoint;
  plateFrontRight: NormalizedPoint;
  releasePoint: NormalizedPoint;
  verticalScaleRatio: number;
  mittRest: NormalizedPoint;
}

export interface CoverRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  r: number;
  pDepth: number;
  pxPerFtX: number;
  pxPerFtY: number;
}

export interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
}

export interface CallOutcome {
  isCorrect: boolean;
  calledStrike: boolean;
  trueStrike: boolean;
  isStrikeout: boolean;
  isWalk: boolean;
  inningChanged: boolean;
  batterChanged: boolean;
  triggeredHeckleSpotlight: boolean;
  gameComplete: boolean;
  missedInRow: number;
  streak: number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  correctCalls: number;
  totalCalls: number;
  accuracyPct: number;
  borderlinePct: number | null;
  bestStreak: number;
  ejections: number;
  createdAt: string;
}
