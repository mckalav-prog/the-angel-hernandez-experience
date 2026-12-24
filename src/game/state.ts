import type {
  CallOutcome,
  CrowdMood,
  GamePhase,
  PitchRecord,
  SceneCalibration,
  StatcastPitch
} from '../types';
import { SCENE_CALIBRATIONS } from './calibration';

export const MAX_PITCHES = 30;
export const MLB_AVERAGE_PCT = 94.0;
export const ANGEL_HERNANDEZ_PCT = 91.0;

export interface GameState {
  phase: GamePhase;
  phaseTime: number;
  speedScale: number;
  showMask: boolean;
  showZoneHint: boolean;

  sceneId: 'rhb' | 'lhb';

  inning: number;
  topHalf: boolean;
  balls: number;
  strikes: number;
  outs: number;

  totalCalls: number;
  correctCalls: number;
  borderTotal: number;
  borderCorrect: number;
  streak: number;
  bestStreak: number;
  missedInRow: number;
  meltdowns: number;
  ejections: number;
  gameComplete: boolean;
  scoreSubmitted: boolean;
  history: PitchRecord[];

  pitch: StatcastPitch | null;
  pitchT: number;
  replayFreezeT: number;
  replayPlateCrossed: boolean;
  ejectT: number;
}

export function createInitialState(): GameState {
  return {
    phase: 'IDLE',
    phaseTime: 0,
    speedScale: 1.0,
    showMask: true,
    showZoneHint: false,
    sceneId: 'rhb',

    inning: 1,
    topHalf: true,
    balls: 0,
    strikes: 0,
    outs: 0,

    totalCalls: 0,
    correctCalls: 0,
    borderTotal: 0,
    borderCorrect: 0,
    streak: 0,
    bestStreak: 0,
    missedInRow: 0,
    meltdowns: 0,
    ejections: 0,
    gameComplete: false,
    scoreSubmitted: false,
    history: [],

    pitch: null,
    pitchT: 0,
    replayFreezeT: 0,
    replayPlateCrossed: false,
    ejectT: 0
  };
}

export function getActiveCalibration(state: GameState): SceneCalibration {
  return SCENE_CALIBRATIONS[state.sceneId];
}

export function computeCrowdMood(state: GameState): CrowdMood {
  if (state.missedInRow >= 2) return 'HOSTILE';
  if (state.missedInRow === 1) return 'RESTLESS';
  if (state.streak >= 5) return 'ELECTRIC';
  if (state.streak >= 2) return 'CHEERING';
  return 'CALM';
}

export interface BenchmarkComparison {
  accuracyPct: number;
  deltaVsMlb: number;
  deltaVsAngel: number;
  beatMlb: boolean;
  beatAngel: boolean;
  verdictTitle: string;
  verdictCopy: string;
}

export function computeBenchmarkComparison(accuracyPct: number): BenchmarkComparison {
  const deltaVsMlb = Number((accuracyPct - MLB_AVERAGE_PCT).toFixed(1));
  const deltaVsAngel = Number((accuracyPct - ANGEL_HERNANDEZ_PCT).toFixed(1));
  const beatMlb = accuracyPct >= MLB_AVERAGE_PCT;
  const beatAngel = accuracyPct >= ANGEL_HERNANDEZ_PCT;

  let verdictTitle: string;
  let verdictCopy: string;

  if (accuracyPct >= 96.7) {
    verdictTitle = 'WORLD SERIES CREW CHIEF!';
    verdictCopy = `You crushed the MLB average (${MLB_AVERAGE_PCT.toFixed(1)}%) and left Angel Hernandez (${ANGEL_HERNANDEZ_PCT.toFixed(1)}%) in the dust.`;
  } else if (beatMlb) {
    verdictTitle = 'BIG-LEAGUE CALIBER BLUE!';
    verdictCopy = `You beat the ${MLB_AVERAGE_PCT.toFixed(1)}% MLB umpire average and topped Angel Hernandez (${ANGEL_HERNANDEZ_PCT.toFixed(1)}%).`;
  } else if (beatAngel) {
    verdictTitle = 'BETTER THAN ANGEL HERNANDEZ!';
    verdictCopy = `You beat Angel Hernandez's ${ANGEL_HERNANDEZ_PCT.toFixed(1)}% average, coming up just short of the ${MLB_AVERAGE_PCT.toFixed(1)}% MLB average.`;
  } else {
    verdictTitle = 'CERTIFIED ANGEL HERNANDEZ MOMENT!';
    verdictCopy = `Below both the ${MLB_AVERAGE_PCT.toFixed(1)}% MLB average and Angel Hernandez's ${ANGEL_HERNANDEZ_PCT.toFixed(1)}% mark — Section 104 wants your badge!`;
  }

  return {
    accuracyPct,
    deltaVsMlb,
    deltaVsAngel,
    beatMlb,
    beatAngel,
    verdictTitle,
    verdictCopy
  };
}

export function computeScorecardMetrics(state: GameState): {
  total: number;
  overallPct: number | null;
  grade: string;
  trueStrikePct: number | null;
  trueBallPct: number | null;
  calledStrikePct: number | null;
  borderPct: number | null;
} {
  const total = state.history.length;
  const overallPct = total > 0 ? Number(((state.correctCalls / total) * 100).toFixed(1)) : null;

  const trueStrikes = state.history.filter((h) => h.isStrike);
  const trueBalls = state.history.filter((h) => !h.isStrike);
  const calledStrikes = state.history.filter((h) => h.calledStrike);

  const trueStrikePct = trueStrikes.length
    ? Math.round((trueStrikes.filter((h) => h.isCorrect).length / trueStrikes.length) * 100)
    : null;
  const trueBallPct = trueBalls.length
    ? Math.round((trueBalls.filter((h) => h.isCorrect).length / trueBalls.length) * 100)
    : null;
  const calledStrikePct = calledStrikes.length
    ? Math.round((calledStrikes.filter((h) => h.isCorrect).length / calledStrikes.length) * 100)
    : null;
  const borderPct = state.borderTotal
    ? Math.round((state.borderCorrect / state.borderTotal) * 100)
    : null;

  let grade = '—';
  if (overallPct !== null) {
    if (overallPct >= 96) grade = 'A+';
    else if (overallPct >= 94) grade = 'A';
    else if (overallPct >= 91) grade = 'B+';
    else if (overallPct >= 85) grade = 'B';
    else if (overallPct >= 75) grade = 'C';
    else grade = 'D';
  }

  return {
    total,
    overallPct,
    grade,
    trueStrikePct,
    trueBallPct,
    calledStrikePct,
    borderPct
  };
}

/**
 * Pure game-logic reducer for submitting a Ball or Strike call.
 * Runs to MAX_PITCHES (30), advances MLB count/innings, rotates batters,
 * and triggers the 2-misses-in-a-row crowd insult spotlight.
 */
export function applyUmpireCall(state: GameState, calledStrike: boolean): CallOutcome | null {
  if (state.phase !== 'AWAITING_CALL' || !state.pitch || state.gameComplete) return null;

  const p = state.pitch;
  const isCorrect = calledStrike === p.isStrike;

  state.totalCalls++;
  if (isCorrect) {
    state.correctCalls++;
    state.streak++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.missedInRow = 0;
  } else {
    state.streak = 0;
    state.missedInRow++;
  }

  if (p.isBorderline) {
    state.borderTotal++;
    if (isCorrect) state.borderCorrect++;
  }

  let isStrikeout = false;
  let isWalk = false;
  let inningChanged = false;
  let batterChanged = false;

  if (calledStrike) {
    state.strikes++;
    if (state.strikes >= 3) {
      isStrikeout = true;
      batterChanged = true;
      state.outs++;
      state.balls = 0;
      state.strikes = 0;
      if (state.outs >= 3) {
        state.outs = 0;
        inningChanged = true;
        if (state.topHalf) {
          state.topHalf = false;
        } else {
          state.topHalf = true;
          state.inning++;
        }
      }
    }
  } else {
    state.balls++;
    if (state.balls >= 4) {
      isWalk = true;
      batterChanged = true;
      state.balls = 0;
      state.strikes = 0;
    }
  }

  state.history.push({
    plateX: p.plateX,
    plateY: p.plateY,
    isStrike: p.isStrike,
    calledStrike,
    isCorrect,
    isBorderline: p.isBorderline,
    mph: p.mph,
    pitchShort: p.spec.short,
    edgeDistIn: p.edgeDistIn
  });

  const gameComplete = state.totalCalls >= MAX_PITCHES;
  state.gameComplete = gameComplete;

  const triggeredHeckleSpotlight = state.missedInRow >= 2;
  if (triggeredHeckleSpotlight) {
    state.meltdowns++;
    state.phase = 'HECKLE_SPOTLIGHT';
  } else if (gameComplete) {
    state.phase = 'GAME_OVER';
  } else {
    state.phase = 'RESULT';
  }
  state.phaseTime = 0;

  return {
    isCorrect,
    calledStrike,
    trueStrike: p.isStrike,
    isStrikeout,
    isWalk,
    inningChanged,
    batterChanged,
    triggeredHeckleSpotlight,
    gameComplete,
    missedInRow: state.missedInRow,
    streak: state.streak
  };
}
