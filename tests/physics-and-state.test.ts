import { describe, expect, it } from 'vitest';
import { MLB } from '../src/physics/constants';
import { computeCoverRect, imgToScreen, project3D } from '../src/physics/projection';
import { evaluateStrikeZone, generateStatcastPitch, samplePitch3D } from '../src/physics/statcast';
import { SCENE_CALIBRATIONS } from '../src/game/calibration';
import {
  ANGEL_HERNANDEZ_PCT,
  MAX_PITCHES,
  MLB_AVERAGE_PCT,
  applyUmpireCall,
  computeBenchmarkComparison,
  computeScorecardMetrics,
  createInitialState
} from '../src/game/state';
import { computeUniformZoneLayout } from '../src/render/zoneCharts';

describe('Statcast strike zone & physics', () => {
  it('enforces official MLB 1.45-inch ball-edge touch rule', () => {
    // Center of zone -> strike
    const middle = evaluateStrikeZone(0, MLB.ZONE_CENTER_Y);
    expect(middle.isStrike).toBe(true);
    expect(middle.edgeDistIn).toBeLessThan(0);

    // Ball center 1.0 in outside right edge -> still touches edge (radius 1.45 in) -> STRIKE
    const painted = evaluateStrikeZone(MLB.ZONE_HALF_W + 1.0 / 12, MLB.ZONE_CENTER_Y);
    expect(painted.isStrike).toBe(true);
    expect(painted.isBorderline).toBe(true);
    expect(painted.edgeDistIn).toBeCloseTo(-0.45, 1);

    // Ball center 1.6 in outside right edge -> misses by 0.15 in -> BALL
    const justOff = evaluateStrikeZone(MLB.ZONE_HALF_W + 1.6 / 12, MLB.ZONE_CENTER_Y);
    expect(justOff.isStrike).toBe(false);
    expect(justOff.isBorderline).toBe(true);
    expect(justOff.edgeDistIn).toBeCloseTo(0.15, 1);
  });

  it('locks 3D projection exactly to photographed home plate corners and release hand', () => {
    for (const cal of [SCENE_CALIBRATIONS.rhb, SCENE_CALIBRATIONS.lhb]) {
      const rect = computeCoverRect(1280, 720, 1344, 756);
      const relX = cal.pitcherHand === 'R' ? -0.85 : 0.85;
      const relY = 5.75;

      // Release point constraint (zero teleport between windup and pitch release)
      const relProj = project3D(relX, relY, MLB.RELEASE_Z, cal, rect, relX, relY);
      const relExpected = imgToScreen(cal.releasePoint, rect);
      expect(relProj.x).toBeCloseTo(relExpected.x, 4);
      expect(relProj.y).toBeCloseTo(relExpected.y, 4);

      // Plate front-left & front-right corner constraints (1:1 alignment with physical home plate)
      const leftProj = project3D(-MLB.ZONE_HALF_W, 0, MLB.PLATE_Z, cal, rect, relX, relY);
      const rightProj = project3D(MLB.ZONE_HALF_W, 0, MLB.PLATE_Z, cal, rect, relX, relY);
      const leftExpected = imgToScreen(cal.plateFrontLeft, rect);
      const rightExpected = imgToScreen(cal.plateFrontRight, rect);

      expect(leftProj.x).toBeCloseTo(leftExpected.x, 4);
      expect(leftProj.y).toBeCloseTo(leftExpected.y, 4);
      expect(rightProj.x).toBeCloseTo(rightExpected.x, 4);
      expect(rightProj.y).toBeCloseTo(rightExpected.y, 4);
    }
  });

  it('hits exact release and plate coordinates in samplePitch3D', () => {
    const pitch = generateStatcastPitch('R', 'R');
    const atRelease = samplePitch3D(pitch, 0);
    const atPlate = samplePitch3D(pitch, pitch.plateTime);

    expect(atRelease.x).toBeCloseTo(pitch.relX, 5);
    expect(atRelease.y).toBeCloseTo(pitch.relY, 5);
    expect(atRelease.z).toBeCloseTo(MLB.RELEASE_Z, 5);

    expect(atPlate.x).toBeCloseTo(pitch.plateX, 5);
    expect(atPlate.y).toBeCloseTo(pitch.plateY, 5);
    expect(atPlate.z).toBeCloseTo(MLB.PLATE_Z, 5);
  });

  it('uses uniform 1:1 scaling on non-square mini-zone canvases', () => {
    const layout = computeUniformZoneLayout(240, 148);
    const dx = layout.mapX(1) - layout.mapX(0);
    const dy = layout.mapY(MLB.ZONE_CENTER_Y) - layout.mapY(MLB.ZONE_CENTER_Y + 1);
    expect(dx).toBeCloseTo(layout.pxPerFt, 5);
    expect(dy).toBeCloseTo(layout.pxPerFt, 5);
  });
});

describe('Umpire game state machine', () => {
  it('triggers crowd insult spotlight after exactly two consecutive missed calls', () => {
    const state = createInitialState();

    // Miss #1
    state.pitch = generateStatcastPitch('R', 'R');
    state.phase = 'AWAITING_CALL';
    const first = applyUmpireCall(state, !state.pitch.isStrike);
    expect(first?.isCorrect).toBe(false);
    expect(first?.triggeredHeckleSpotlight).toBe(false);
    expect(state.phase).toBe('RESULT');
    expect(state.missedInRow).toBe(1);

    // Miss #2 -> crowd insult spotlight!
    state.pitch = generateStatcastPitch('R', 'R');
    state.phase = 'AWAITING_CALL';
    const second = applyUmpireCall(state, !state.pitch.isStrike);
    expect(second?.isCorrect).toBe(false);
    expect(second?.triggeredHeckleSpotlight).toBe(true);
    expect(state.phase).toBe('HECKLE_SPOTLIGHT');
    expect(state.meltdowns).toBe(1);
  });

  it('advances count, strikeouts, walks, and innings accurately', () => {
    const state = createInitialState();

    // 3 called strikes -> 1 out & batter change
    for (let i = 0; i < 3; i++) {
      state.pitch = generateStatcastPitch('R', 'R');
      state.pitch.isStrike = true;
      state.phase = 'AWAITING_CALL';
      const res = applyUmpireCall(state, true);
      if (i === 2) {
        expect(res?.isStrikeout).toBe(true);
        expect(res?.batterChanged).toBe(true);
      }
    }
    expect(state.outs).toBe(1);
    expect(state.strikes).toBe(0);
    expect(state.balls).toBe(0);

    // 4 called balls -> walk & reset count
    for (let i = 0; i < 4; i++) {
      state.pitch = generateStatcastPitch('R', 'R');
      state.pitch.isStrike = false;
      state.phase = 'AWAITING_CALL';
      const res = applyUmpireCall(state, false);
      if (i === 3) {
        expect(res?.isWalk).toBe(true);
        expect(res?.batterChanged).toBe(true);
      }
    }
    expect(state.balls).toBe(0);
    expect(state.strikes).toBe(0);

    const metrics = computeScorecardMetrics(state);
    expect(metrics.total).toBe(7);
    expect(metrics.overallPct).toBe(100);
    expect(metrics.grade).toBe('A+');
  });

  it('ends the game at 20 pitches and compares accurately against MLB (94.0%) and Angel (91.0%)', () => {
    const state = createInitialState();

    // Call 19 correct, 1 wrong => 95.0% (beats MLB 94.0% and Angel 91.0%)
    for (let i = 0; i < MAX_PITCHES; i++) {
      state.pitch = generateStatcastPitch('R', 'R');
      state.phase = 'AWAITING_CALL';
      const shouldMiss = i === 7;
      const call = shouldMiss ? !state.pitch.isStrike : state.pitch.isStrike;
      const res = applyUmpireCall(state, call);
      expect(res?.gameComplete).toBe(i === MAX_PITCHES - 1);
    }

    expect(MAX_PITCHES).toBe(20);
    expect(state.totalCalls).toBe(20);
    expect(state.correctCalls).toBe(19);
    expect(state.gameComplete).toBe(true);
    expect(state.phase).toBe('GAME_OVER');

    // Pitch #21 cannot be called once game is complete
    state.pitch = generateStatcastPitch('R', 'R');
    state.phase = 'AWAITING_CALL';
    expect(applyUmpireCall(state, true)).toBeNull();

    const metrics = computeScorecardMetrics(state);
    expect(metrics.overallPct).toBe(95.0);

    const cmp = computeBenchmarkComparison(metrics.overallPct!);
    expect(MLB_AVERAGE_PCT).toBe(94.0);
    expect(ANGEL_HERNANDEZ_PCT).toBe(91.0);
    expect(cmp.beatMlb).toBe(true);
    expect(cmp.beatAngel).toBe(true);
    expect(cmp.deltaVsMlb).toBe(1.0);
    expect(cmp.deltaVsAngel).toBe(4.0);

    // 18/20 = 90.0% => below Angel Hernandez (91.0%)
    const angelCmp = computeBenchmarkComparison(90.0);
    expect(angelCmp.beatMlb).toBe(false);
    expect(angelCmp.beatAngel).toBe(false);
    expect(angelCmp.deltaVsAngel).toBe(-1.0);
  });
});
