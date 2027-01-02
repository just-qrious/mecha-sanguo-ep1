/**
 * M5 Web Audio Chiptune Synthesizer & Background Music Scheduler.
 *
 * Pure procedural 8-bit sound effects and lookahead-scheduled pentatonic BGM.
 * Safely degrades to a no-op when Web Audio API is unavailable, blocked, or suspended.
 */

import type { WorldEvent } from '../game/worldTypes';

export const LOOKAHEAD_SEC = 0.1 as const;
export const SCHEDULER_INTERVAL_MS = 25 as const;
export const BGM_STEP_DURATION_SEC = 0.125 as const;

/**
 * 8-bar (64 eighth-note steps) heroic pentatonic Three Kingdoms melody in Hz.
 * Anchored in D pentatonic (D4-E4-G4-A4-B4-D5-E5-G5-A5).
 */
export const BGM_MELODY_HZ: readonly number[] = Object.freeze([
  // Bar 1
  293.66, 392.0, 440.0, 493.88, 587.33, 493.88, 440.0, 392.0,
  // Bar 2
  329.63, 392.0, 440.0, 587.33, 659.25, 587.33, 440.0, 392.0,
  // Bar 3
  440.0, 493.88, 587.33, 659.25, 783.99, 659.25, 587.33, 493.88,
  // Bar 4
  587.33, 493.88, 440.0, 392.0, 440.0, 493.88, 440.0, 329.63,
  // Bar 5
  392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0, 783.99,
  // Bar 6
  659.25, 587.33, 493.88, 440.0, 587.33, 659.25, 587.33, 440.0,
  // Bar 7
  329.63, 440.0, 493.88, 587.33, 783.99, 659.25, 587.33, 493.88,
  // Bar 8 (resolving cadence back to bar 1)
  440.0, 392.0, 329.63, 293.66, 392.0, 440.0, 329.63, 293.66,
]);

/** Triangle bass accompaniment (half the melody pitch, played on even steps). */
const BGM_BASS_HZ: readonly number[] = Object.freeze([
  // Bar 1 (D)
  146.83, 146.83, 196.0, 146.83,
  // Bar 2 (C/E)
  164.81, 164.81, 220.0, 164.81,
  // Bar 3 (G/A)
  196.0, 196.0, 220.0, 196.0,
  // Bar 4 (D -> A)
  146.83, 146.83, 110.0, 164.81,
  // Bar 5 (G)
  196.0, 196.0, 246.94, 196.0,
  // Bar 6 (D)
  146.83, 146.83, 196.0, 146.83,
  // Bar 7 (E -> G)
  164.81, 164.81, 196.0, 220.0,
  // Bar 8 (A -> D)
  110.0, 146.83, 164.81, 146.83,
]);

const MAX_STEPS_PER_TICK = 8;
const STALL_GUARD_SEC = BGM_STEP_DURATION_SEC * 4;

export type AudioContextStateLike = 'suspended' | 'running' | 'closed' | 'interrupted';

export interface AudioParamLike {
  setValueAtTime(value: number, startTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
  linearRampToValueAtTime(value: number, endTime: number): void;
}

export interface AudioNodeLike {
  connect(target: AudioNodeLike): AudioNodeLike | void;
}

export interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscillatorType;
  frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: AudioContextStateLike;
  readonly destination: AudioNodeLike;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  resume(): Promise<void>;
  suspend(): Promise<void>;
}

export interface ChiptuneEngineOptions {
  createContext?: () => AudioContextLike | null;
  muted?: boolean;
}

export interface ChiptuneEngine {
  unlockOnGesture(): void;
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  suspendOnHide(): void;
  resumeOnReturn(): void;
  playEvent(event: WorldEvent): void;
  playCutsceneDon(): void;
  startBgm(): void;
  stopBgm(): void;
  isBgmPlaying(): boolean;
  tickBgmScheduler(): number;
  dispose(): void;
}

interface ToneSpec {
  type: OscillatorType;
  freqStart: number;
  freqEnd?: number;
  delay?: number;
  duration: number;
  gainPeak?: number;
}

function defaultCreateContext(): AudioContextLike | null {
  try {
    if (typeof window === 'undefined') {
      return null;
    }
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) {
      return null;
    }
    return new AudioCtor() as unknown as AudioContextLike;
  } catch {
    return null;
  }
}

export function createChiptuneEngine(options: ChiptuneEngineOptions = {}): ChiptuneEngine {
  const createContext = options.createContext ?? defaultCreateContext;

  let ctx: AudioContextLike | null = null;
  let muted = options.muted ?? false;
  let hidden = false;
  let bgmWanted = false;
  let disposed = false;
  let schedulerTimer: ReturnType<typeof setInterval> | null = null;
  let nextNoteTime = 0;
  let stepIndex = 0;

  const safeCallResume = (): void => {
    if (!ctx) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      try {
        const result = ctx.resume();
        if (result && typeof result.then === 'function') {
          result
            .then(() => {
              if (
                !disposed &&
                bgmWanted &&
                !muted &&
                !hidden &&
                ctx &&
                ctx.state === 'running' &&
                schedulerTimer === null
              ) {
                nextNoteTime = ctx.currentTime;
                startSchedulerTimer();
              }
            })
            .catch(() => {});
        }
      } catch {
        // Safely ignore resume errors.
      }
    }
  };

  const safeCallSuspend = (): void => {
    if (!ctx) return;
    if (ctx.state === 'running' || ctx.state === 'interrupted') {
      try {
        const result = ctx.suspend();
        if (result && typeof result.catch === 'function') {
          result.catch(() => {});
        }
      } catch {
        // Safely ignore suspend errors.
      }
    }
  };

  const ensureContext = (): AudioContextLike | null => {
    if (disposed) return null;
    if (!ctx) {
      try {
        ctx = createContext() ?? null;
      } catch {
        ctx = null;
      }
    }
    return ctx;
  };

  const clearSchedulerTimer = (): void => {
    if (schedulerTimer !== null) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
  };

  const isBgmPlaying = (): boolean =>
    !disposed && bgmWanted && !muted && !hidden && ctx !== null && ctx.state === 'running';

  const scheduleTone = (tone: ToneSpec, baseTime: number): void => {
    if (!ctx) return;
    const startTime = baseTime + (tone.delay ?? 0);
    const stopTime = startTime + tone.duration;
    const gainPeak = tone.gainPeak ?? 0.06;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone.type;
      osc.frequency.setValueAtTime(Math.max(20, tone.freqStart), startTime);
      if (tone.freqEnd !== undefined && tone.freqEnd !== tone.freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, tone.freqEnd), stopTime);
      }

      gain.gain.setValueAtTime(gainPeak, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, stopTime);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(stopTime);
    } catch {
      // Safely ignore scheduling failures.
    }
  };

  const tickBgmScheduler = (): number => {
    if (!isBgmPlaying() || !ctx) {
      return 0;
    }

    const now = ctx.currentTime;
    if (nextNoteTime < now - STALL_GUARD_SEC) {
      nextNoteTime = now;
    }

    let scheduled = 0;
    while (nextNoteTime < now + LOOKAHEAD_SEC && scheduled < MAX_STEPS_PER_TICK) {
      const melodyHz = BGM_MELODY_HZ[stepIndex];
      scheduleTone(
        {
          type: 'square',
          freqStart: melodyHz,
          duration: BGM_STEP_DURATION_SEC * 0.85,
          gainPeak: 0.032,
        },
        nextNoteTime,
      );

      if (stepIndex % 2 === 0) {
        const bassHz = BGM_BASS_HZ[(stepIndex >> 1) % BGM_BASS_HZ.length];
        scheduleTone(
          {
            type: 'triangle',
            freqStart: bassHz,
            duration: BGM_STEP_DURATION_SEC * 1.65,
            gainPeak: 0.04,
          },
          nextNoteTime,
        );
      }

      nextNoteTime += BGM_STEP_DURATION_SEC;
      stepIndex = (stepIndex + 1) % BGM_MELODY_HZ.length;
      scheduled += 1;
    }

    return scheduled;
  };

  const startSchedulerTimer = (): void => {
    clearSchedulerTimer();
    if (isBgmPlaying()) {
      schedulerTimer = setInterval(() => {
        tickBgmScheduler();
      }, SCHEDULER_INTERVAL_MS);
    }
  };

  const playEvent = (event: WorldEvent): void => {
    if (disposed || muted || !ctx || ctx.state !== 'running') {
      return;
    }
    const now = ctx.currentTime;

    switch (event) {
      case 'jump':
        scheduleTone(
          { type: 'square', freqStart: 260, freqEnd: 540, duration: 0.09, gainPeak: 0.06 },
          now,
        );
        break;
      case 'stomp':
        scheduleTone(
          { type: 'triangle', freqStart: 190, freqEnd: 460, duration: 0.09, gainPeak: 0.08 },
          now,
        );
        break;
      case 'attack':
        scheduleTone(
          { type: 'sawtooth', freqStart: 520, freqEnd: 170, duration: 0.075, gainPeak: 0.055 },
          now,
        );
        break;
      case 'powerup':
        scheduleTone({ type: 'square', freqStart: 440, duration: 0.065, gainPeak: 0.065 }, now);
        scheduleTone(
          { type: 'square', freqStart: 554.37, delay: 0.065, duration: 0.065, gainPeak: 0.065 },
          now,
        );
        scheduleTone(
          { type: 'square', freqStart: 659.25, delay: 0.13, duration: 0.065, gainPeak: 0.07 },
          now,
        );
        scheduleTone(
          { type: 'square', freqStart: 880, delay: 0.195, duration: 0.11, gainPeak: 0.075 },
          now,
        );
        break;
      case 'hurt':
        scheduleTone(
          { type: 'sawtooth', freqStart: 240, freqEnd: 82, duration: 0.18, gainPeak: 0.08 },
          now,
        );
        break;
      case 'secret_found':
        scheduleTone({ type: 'triangle', freqStart: 587.33, duration: 0.08, gainPeak: 0.08 }, now);
        scheduleTone(
          { type: 'triangle', freqStart: 783.99, delay: 0.08, duration: 0.08, gainPeak: 0.085 },
          now,
        );
        scheduleTone(
          { type: 'square', freqStart: 1174.66, delay: 0.16, duration: 0.18, gainPeak: 0.07 },
          now,
        );
        break;
      case 'diaochan_meet':
        scheduleTone({ type: 'triangle', freqStart: 523.25, duration: 0.11, gainPeak: 0.075 }, now);
        scheduleTone(
          { type: 'triangle', freqStart: 659.25, delay: 0.11, duration: 0.11, gainPeak: 0.075 },
          now,
        );
        scheduleTone(
          { type: 'triangle', freqStart: 783.99, delay: 0.22, duration: 0.16, gainPeak: 0.08 },
          now,
        );
        break;
      case 'boss_hit':
        scheduleTone(
          { type: 'square', freqStart: 175, freqEnd: 92, duration: 0.11, gainPeak: 0.08 },
          now,
        );
        break;
      case 'boss_defeated':
        scheduleTone(
          { type: 'sawtooth', freqStart: 220, freqEnd: 55, duration: 0.25, gainPeak: 0.085 },
          now,
        );
        scheduleTone(
          { type: 'square', freqStart: 440, freqEnd: 880, delay: 0.18, duration: 0.22, gainPeak: 0.065 },
          now,
        );
        break;
      case 'bridge_cut':
        scheduleTone(
          { type: 'sawtooth', freqStart: 310, freqEnd: 60, duration: 0.32, gainPeak: 0.09 },
          now,
        );
        break;
      case 'stage_clear':
        scheduleTone({ type: 'square', freqStart: 523.25, duration: 0.09, gainPeak: 0.07 }, now);
        scheduleTone(
          { type: 'square', freqStart: 659.25, delay: 0.09, duration: 0.09, gainPeak: 0.07 },
          now,
        );
        scheduleTone(
          { type: 'square', freqStart: 783.99, delay: 0.18, duration: 0.09, gainPeak: 0.075 },
          now,
        );
        scheduleTone(
          { type: 'square', freqStart: 1046.5, delay: 0.27, duration: 0.22, gainPeak: 0.08 },
          now,
        );
        break;
      case 'game_over':
        scheduleTone(
          { type: 'triangle', freqStart: 329.63, freqEnd: 261.63, duration: 0.15, gainPeak: 0.08 },
          now,
        );
        scheduleTone(
          {
            type: 'triangle',
            freqStart: 261.63,
            freqEnd: 196.0,
            delay: 0.15,
            duration: 0.15,
            gainPeak: 0.08,
          },
          now,
        );
        scheduleTone(
          {
            type: 'sawtooth',
            freqStart: 196.0,
            freqEnd: 95.0,
            delay: 0.3,
            duration: 0.28,
            gainPeak: 0.065,
          },
          now,
        );
        break;
    }
  };

  return {
    unlockOnGesture(): void {
      if (disposed) return;
      ensureContext();
      safeCallResume();
    },

    isMuted(): boolean {
      return muted;
    },

    setMuted(nextMuted: boolean): void {
      muted = nextMuted;
      if (muted) {
        clearSchedulerTimer();
      } else if (bgmWanted && !hidden && ctx && ctx.state === 'running') {
        nextNoteTime = ctx.currentTime;
        startSchedulerTimer();
      }
    },

    suspendOnHide(): void {
      hidden = true;
      clearSchedulerTimer();
      safeCallSuspend();
    },

    resumeOnReturn(): void {
      hidden = false;
      if (disposed || muted || !ctx) {
        return;
      }
      safeCallResume();
      if (bgmWanted && ctx.state === 'running') {
        nextNoteTime = ctx.currentTime;
        startSchedulerTimer();
      }
    },

    playEvent,

    playCutsceneDon(): void {
      if (disposed || muted || !ctx || ctx.state !== 'running') {
        return;
      }
      const now = ctx.currentTime;
      // Deep taiko/bass slam ("DON!!")
      scheduleTone(
        { type: 'triangle', freqStart: 155, freqEnd: 46, duration: 0.34, gainPeak: 0.14 },
        now,
      );
      // Punchy mid square impact hit
      scheduleTone(
        { type: 'square', freqStart: 220, freqEnd: 78, duration: 0.18, gainPeak: 0.085 },
        now,
      );
      // Sawtooth brass bite
      scheduleTone(
        { type: 'sawtooth', freqStart: 310, freqEnd: 110, delay: 0.02, duration: 0.22, gainPeak: 0.065 },
        now,
      );
      // High accent ping
      scheduleTone(
        { type: 'square', freqStart: 880, freqEnd: 587.33, delay: 0.04, duration: 0.12, gainPeak: 0.045 },
        now,
      );
    },

    startBgm(): void {
      if (disposed) return;
      bgmWanted = true;
      if (muted || hidden || !ctx || ctx.state !== 'running') {
        return;
      }
      nextNoteTime = ctx.currentTime;
      stepIndex = 0;
      startSchedulerTimer();
    },

    stopBgm(): void {
      bgmWanted = false;
      clearSchedulerTimer();
    },

    isBgmPlaying,

    tickBgmScheduler,

    dispose(): void {
      if (disposed) return;
      disposed = true;
      bgmWanted = false;
      clearSchedulerTimer();
    },
  };
}
