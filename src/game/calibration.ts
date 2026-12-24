import type { SceneCalibration } from '../types';

/**
 * Pixel-exact measured calibration anchors for our generated hyper-realistic
 * umpire-cam photographs (1344x756).
 * Every strike zone boundary is mathematically locked to the physical white
 * 17-inch home plate on the ground and the pitcher's release hand on the mound.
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
    pitcherHand: 'L',
    plateFrontLeft: { nx: 0.5260, ny: 0.5463 },
    plateFrontRight: { nx: 0.6071, ny: 0.5463 },
    releasePoint: { nx: 0.511, ny: 0.088 },
    verticalScaleRatio: 0.85,
    mittRest: { nx: 0.635, ny: 0.66 }
  }
};
