import './styles.css';
import {
  MAX_PITCHES,
  applyUmpireCall,
  computeScorecardMetrics,
  createInitialState,
  getActiveCalibration
} from './game/state';
import { generateStatcastPitch } from './physics/statcast';
import { StadiumSoundEngine } from './audio/soundEngine';
import {
  GREAT_CALL_CHEERS,
  SINGLE_MISS_JEERS,
  pickDistinctHeckles,
  pickRandom
} from './audio/crowdInsults';
import { StadiumRenderer } from './render/stadiumRenderer';
import { HudController } from './ui/hudController';
import { SplashScreenController } from './ui/splashScreen';
import { fetchGlobalLeaderboard, submitGlobalScore } from './api/leaderboard';

const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
const renderer = new StadiumRenderer(canvas);
const sound = new StadiumSoundEngine();
const hud = new HudController();
const state = createInitialState();

const splash = new SplashScreenController(() => {
  // Start ambient ballpark crowd as soon as the player enters from the retro splash screen
  sound.unlock();
});

// Queued batter handedness switch (switches cleanly when the next pitch is thrown)
let pendingSceneSwitch = false;
let lastSubmittedEntryId: string | undefined;

async function openLeaderboard(showFinalSummary: boolean): Promise<void> {
  hud.openLeaderboardModal(state, showFinalSummary);
  hud.setLeaderboardLoading();
  const result = await fetchGlobalLeaderboard();
  hud.renderLeaderboardEntries(result.entries, result.source, lastSubmittedEntryId);
}

function startPitch(): void {
  if (state.gameComplete) {
    void openLeaderboard(true);
    return;
  }
  if (state.phase !== 'IDLE' && state.phase !== 'RESULT') return;
  sound.unlock();

  if (pendingSceneSwitch) {
    pendingSceneSwitch = false;
    state.sceneId = state.sceneId === 'rhb' ? 'lhb' : 'rhb';
    renderer.onSceneSwitch(getActiveCalibration(state));
  }

  const cal = getActiveCalibration(state);
  state.pitch = generateStatcastPitch(cal.pitcherHand, cal.batterHand);
  state.pitchT = 0;
  state.replayFreezeT = 0;
  state.replayPlateCrossed = false;
  state.phase = 'WINDUP';
  state.phaseTime = 0;

  renderer.clearPitchEffects();
  hud.hidePostPitchPanels();
  hud.sync(state);
}

function submitCall(calledStrike: boolean): void {
  const outcome = applyUmpireCall(state, calledStrike);
  if (!outcome || !state.pitch) return;

  if (outcome.batterChanged) {
    pendingSceneSwitch = true;
  }

  hud.showCallResult(state, outcome);

  // Play the recorded Ball / Strike umpire call immediately!
  sound.playUmpireCall(calledStrike);

  // Update ambient stadium tension based on count leverage
  const tension = (state.strikes === 2 ? 0.55 : 0) + (state.balls === 3 ? 0.45 : 0);
  sound.setCountTension(tension);

  if (outcome.triggeredHeckleSpotlight) {
    // 2 MISSED CALLS IN A ROW: Furious stadium booing + crowd insults right after your call!
    const heckles = pickDistinctHeckles(3);
    hud.showHeckleSpotlight(heckles);
    window.setTimeout(() => {
      sound.playCrowdBoo('hostile');
    }, 260);
    if (heckles[0]) {
      window.setTimeout(() => {
        sound.speak(heckles[0].voiceLine, 0.92, 1.12);
      }, 650);
    }
    hud.pushCrowdToast(`${heckles[0].section}: ${heckles[0].quote}`, 'boo');
  } else if (outcome.isCorrect) {
    // RIGHT CALL: Crowd cheers swell right after your Ball/Strike call!
    const intensity =
      (outcome.isStrikeout || outcome.gameComplete ? 0.95 : 0.48) +
      (state.pitch.isBorderline ? 0.22 : 0) +
      Math.min(0.22, outcome.streak * 0.04);
    window.setTimeout(() => {
      sound.playCrowdCheer(intensity, outcome.isStrikeout || outcome.gameComplete);
    }, 260);

    if (outcome.isStrikeout) {
      hud.pushCrowdToast('CROWD ROARS: "STRIKE THREE! SIT DOWN!"', 'cheer');
    } else if (state.pitch.isBorderline || outcome.streak >= 3) {
      hud.pushCrowdToast(pickRandom(GREAT_CALL_CHEERS), 'cheer');
    }
  } else {
    // SINGLE MISSED CALL: Immediate crowd boos + jeer toast right after your call!
    window.setTimeout(() => {
      sound.playCrowdBoo('single');
    }, 260);
    hud.pushCrowdToast(`CROWD BOOS: ${pickRandom(SINGLE_MISS_JEERS)}`, 'boo');
  }

  if (outcome.inningChanged && !outcome.triggeredHeckleSpotlight && !outcome.gameComplete) {
    window.setTimeout(() => sound.playOrganCharge(), 1100);
  }

  // On Pitch #30 (if not currently showing the 2-miss crowd meltdown), open the Final Report & Leaderboard!
  if (outcome.gameComplete && !outcome.triggeredHeckleSpotlight) {
    window.setTimeout(() => {
      sound.playOrganCharge();
      void openLeaderboard(true);
    }, 1050);
  }

  hud.sync(state);
}

function triggerSlowMoReplay(): void {
  if (!state.pitch || (state.phase !== 'RESULT' && state.phase !== 'IDLE' && state.phase !== 'GAME_OVER')) {
    return;
  }
  state.phase = 'REPLAY';
  state.pitchT = 0;
  state.replayFreezeT = 0;
  state.replayPlateCrossed = false;
  renderer.clearPitchEffects();
  hud.sync(state);
}

function dismissHeckleSpotlight(): void {
  if (state.phase !== 'HECKLE_SPOTLIGHT') return;
  state.missedInRow = 0;
  if (state.gameComplete) {
    state.phase = 'GAME_OVER';
    hud.sync(state);
    void openLeaderboard(true);
    return;
  }
  state.phase = 'RESULT';
  hud.sync(state);
}

function ejectHeckler(): void {
  if (state.phase !== 'HECKLE_SPOTLIGHT') return;
  state.ejections++;
  state.ejectT = 0;
  state.phase = 'EJECTING';
  sound.playEjectionRoar();
  hud.sync(state);
}

function resetGame(): void {
  const fresh = createInitialState();
  Object.assign(state, fresh);
  pendingSceneSwitch = false;
  lastSubmittedEntryId = undefined;
  renderer.onSceneSwitch(getActiveCalibration(state));
  hud.hidePostPitchPanels();
  hud.closeLeaderboardModal();
  hud.closeScorecard();
  sound.setCountTension(0);
  hud.sync(state);
}

// ============================================================================
// MAIN 60FPS SIMULATION & RENDER LOOP
// ============================================================================
let lastTs = 0;
function tick(ts: number): void {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  state.phaseTime += dt;

  const cal = getActiveCalibration(state);
  let drawFinalBallFrame = false;

  if (state.phase === 'WINDUP') {
    if (state.phaseTime >= 0.62) {
      state.phase = 'FLIGHT';
      state.phaseTime = 0;
      state.pitchT = 0;
      hud.sync(state);
    }
  } else if (state.phase === 'FLIGHT' && state.pitch) {
    state.pitchT += dt * state.speedScale;
    renderer.pushTrailSample(state.pitch, state.pitchT, cal, 8);

    if (state.pitchT >= state.pitch.totalTime) {
      drawFinalBallFrame = true;
      sound.playMittPop(state.pitch.mph);
      renderer.triggerMittImpact(state.pitch, cal);
      state.phase = 'AWAITING_CALL';
      state.phaseTime = 0;
      hud.sync(state);
    }
  } else if (state.phase === 'REPLAY' && state.pitch) {
    if (state.replayFreezeT > 0) {
      state.replayFreezeT = Math.max(0, state.replayFreezeT - dt);
    } else {
      const prevT = state.pitchT;
      state.pitchT += dt * 0.25;

      if (!state.replayPlateCrossed && prevT < state.pitch.plateTime && state.pitchT >= state.pitch.plateTime) {
        state.pitchT = state.pitch.plateTime;
        state.replayPlateCrossed = true;
        state.replayFreezeT = 0.55;
      }

      renderer.pushTrailSample(state.pitch, state.pitchT, cal, 16);

      if (state.pitchT >= state.pitch.totalTime) {
        drawFinalBallFrame = true;
        sound.playMittPop(state.pitch.mph);
        renderer.triggerMittImpact(state.pitch, cal);
        state.phase = state.gameComplete ? 'GAME_OVER' : 'RESULT';
        hud.sync(state);
      }
    }
  } else if (state.phase === 'EJECTING') {
    state.ejectT += dt;
    if (state.ejectT >= 1.45) {
      state.missedInRow = 0;
      if (state.gameComplete) {
        state.phase = 'GAME_OVER';
        hud.sync(state);
        void openLeaderboard(true);
      } else {
        state.phase = 'RESULT';
        hud.sync(state);
      }
    }
  }

  renderer.render(state, dt, ts, drawFinalBallFrame);
  requestAnimationFrame(tick);
}

// ============================================================================
// UI & KEYBOARD BINDINGS
// ============================================================================
hud.btnThrow.addEventListener('click', startPitch);
hud.btnBall.addEventListener('click', () => submitCall(false));
hud.btnStrike.addEventListener('click', () => submitCall(true));
hud.btnReplay.addEventListener('click', triggerSlowMoReplay);
hud.btnIgnoreCrowd.addEventListener('click', dismissHeckleSpotlight);
hud.btnEjectFan.addEventListener('click', ejectHeckler);
hud.btnReset.addEventListener('click', resetGame);
hud.btnPlayAgain.addEventListener('click', resetGame);

hud.btnSpeed.addEventListener('click', () => {
  state.speedScale = state.speedScale === 1.0 ? 0.8 : 1.0;
  hud.btnSpeed.textContent = state.speedScale === 1.0 ? '100% MLB' : '80% Sim';
});

hud.btnZoneHint.addEventListener('click', () => {
  state.showZoneHint = !state.showZoneHint;
  hud.btnZoneHint.textContent = state.showZoneHint ? 'Zone: TICKS' : 'Zone: PRO';
});

hud.btnMask.addEventListener('click', () => {
  state.showMask = !state.showMask;
  hud.btnMask.textContent = state.showMask ? 'Mask: ON' : 'Mask: OFF';
});

hud.btnVoice.addEventListener('click', () => {
  const enabled = sound.toggleVoice();
  hud.setVoiceLabel(enabled);
});

hud.btnMute.addEventListener('click', () => {
  const muted = sound.toggleMute();
  hud.setMutedIcon(muted);
});

hud.btnScorecard.addEventListener('click', () => hud.openScorecard(state));
hud.btnCloseScorecard.addEventListener('click', () => hud.closeScorecard());

hud.btnLeaderboard.addEventListener('click', () => {
  void openLeaderboard(state.gameComplete);
});
hud.btnCloseLeaderboard.addEventListener('click', () => hud.closeLeaderboardModal());
hud.btnLbScorecard.addEventListener('click', () => {
  hud.closeLeaderboardModal();
  hud.openScorecard(state);
});

hud.lbSubmitForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.gameComplete || state.scoreSubmitted) return;

  const name = hud.lbNameInput.value.trim();
  if (!name) {
    hud.setSubmitStatus('Please enter your name first.', true);
    hud.lbNameInput.focus();
    return;
  }

  hud.btnLbSubmit.disabled = true;
  hud.btnLbSubmit.textContent = 'SAVING...';

  const metrics = computeScorecardMetrics(state);
  const res = await submitGlobalScore({
    name,
    correctCalls: state.correctCalls,
    totalCalls: MAX_PITCHES,
    borderlinePct: metrics.borderPct,
    bestStreak: state.bestStreak,
    ejections: state.ejections
  });

  state.scoreSubmitted = true;
  lastSubmittedEntryId = res.entry.id;
  hud.btnLbSubmit.textContent = 'SAVED ✓';
  hud.setSubmitStatus(
    res.source === 'cloud'
      ? `Saved permanently! ${res.entry.name} is ranked #${res.rank} globally (${res.entry.accuracyPct.toFixed(1)}%).`
      : `Saved locally (#${res.rank}) — cloud leaderboard was unreachable.`
  );
  hud.renderLeaderboardEntries(res.entries, res.source, res.entry.id);
});

document.addEventListener('keydown', (e) => {
  if (splash.isActive()) return;

  // Never intercept typing inside the leaderboard name input!
  if (hud.isTextInputFocused()) {
    if (e.key === 'Escape') {
      hud.closeLeaderboardModal();
    }
    return;
  }

  if (hud.isLeaderboardOpen()) {
    if (e.key === 'Escape' || e.key === 'l' || e.key === 'L') {
      hud.closeLeaderboardModal();
    }
    return;
  }

  if (hud.isScorecardOpen()) {
    if (e.key === 'Escape' || e.key === 'c' || e.key === 'C') {
      hud.closeScorecard();
    }
    return;
  }

  if (state.phase === 'HECKLE_SPOTLIGHT') {
    if (e.code === 'Space' || e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      dismissHeckleSpotlight();
    } else if (e.key === 'e' || e.key === 'E') {
      ejectHeckler();
    }
    return;
  }

  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'IDLE' || state.phase === 'RESULT') startPitch();
    else if (state.phase === 'GAME_OVER') void openLeaderboard(true);
  } else if (e.key === 'b' || e.key === 'B') {
    if (state.phase === 'AWAITING_CALL') submitCall(false);
  } else if (e.key === 's' || e.key === 'S') {
    if (state.phase === 'AWAITING_CALL') submitCall(true);
  } else if (e.key === 'r' || e.key === 'R') {
    triggerSlowMoReplay();
  } else if (e.key === 'z' || e.key === 'Z') {
    state.showZoneHint = !state.showZoneHint;
    hud.btnZoneHint.textContent = state.showZoneHint ? 'Zone: TICKS' : 'Zone: PRO';
  } else if (e.key === 'm' || e.key === 'M') {
    state.showMask = !state.showMask;
    hud.btnMask.textContent = state.showMask ? 'Mask: ON' : 'Mask: OFF';
  } else if (e.key === 'v' || e.key === 'V') {
    hud.setVoiceLabel(sound.toggleVoice());
  } else if (e.key === 'c' || e.key === 'C') {
    hud.openScorecard(state);
  } else if (e.key === 'l' || e.key === 'L') {
    void openLeaderboard(state.gameComplete);
  }
});

// Start ambient ballpark crowd on first pointer interaction once inside the stadium
window.addEventListener('pointerdown', () => {
  if (!splash.isActive()) {
    sound.unlock();
  }
});

window.addEventListener('resize', () => {
  renderer.resize(state);
  hud.redrawAuxCanvases(state);
});

renderer.resize(state);
hud.sync(state);
requestAnimationFrame(tick);
