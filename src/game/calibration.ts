import type { SceneCalibration } from '../types';

/**
 * Pixel-exact measured calibration anchors for our generated hyper-realistic
 * umpire-cam photographs (1344x756).
 * Both RHB and LHB share the EXACT same fixed camera angle, home plate position
 * (0.4628..0.5372, 0.6878), and pitcher release point (0.4985, 0.174) for a
 * seamless broadcast transition on desktop and mobile.
 */
export const SCENE_CALIBRATIONS: Record<'rhb' | 'lhb', SceneCalibration> = {
  rhb: {
    id: 'rhb',
    imageUrl: './assets/stadium-rhb.jpg',
    batterHand: 'R',
    pitcherHand: 'R',
    plateFrontLeft: { nx: 0.4628, ny: 0.6878 },
    plateFrontRight: { nx: 0.5372, ny: 0.6878 },
    releasePoint: { nx: 0.4985, ny: 0.174 },
    verticalScaleRatio: 0.98,
    mittRest: { nx: 0.585, ny: 0.76 }
  },
  lhb: {
    id: 'lhb',
    imageUrl: './assets/stadium-lhb.jpg',
    batterHand: 'L',
    pitcherHand: 'R',
    plateFrontLeft: { nx: 0.4628, ny: 0.6878 },
    plateFrontRight: { nx: 0.5372, ny: 0.6878 },
    releasePoint: { nx: 0.4985, ny: 0.174 },
    verticalScaleRatio: 0.98,
    mittRest: { nx: 0.585, ny: 0.76 }
  }
};
