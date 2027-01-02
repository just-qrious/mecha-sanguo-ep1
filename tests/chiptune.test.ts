import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BGM_MELODY_HZ,
  BGM_STEP_DURATION_SEC,
  LOOKAHEAD_SEC,
  SCHEDULER_INTERVAL_MS,
  createChiptuneEngine,
  type AudioContextLike,
  type AudioContextStateLike,
  type AudioNodeLike,
  type AudioParamLike,
  type ChiptuneEngine,
  type GainNodeLike,
  type OscillatorNodeLike,
} from '../src/audio/chiptune';
import { WORLD_EVENTS, type WorldEvent } from '../src/game/worldTypes';

interface RecordedOscillator {
  type: OscillatorType;
  frequencyEvents: Array<{ kind: 'set' | 'exp' | 'linear'; value: number; time: number }>;
  startTime: number | null;
  stopTime: number | null;
  connectedToDestination: boolean;
}

interface MockAudioContextHandle {
  ctx: AudioContextLike;
  oscillators: RecordedOscillator[];
  setCurrentTime: (t: number) => void;
  advanceTime: (dt: number) => void;
  setState: (state: AudioContextStateLike) => void;
  resumeSpy: ReturnType<typeof vi.fn>;
  suspendSpy: ReturnType<typeof vi.fn>;
  resetOscillators: () => void;
}

function createMockAudioContext(
  initialState: AudioContextStateLike = 'suspended',
): MockAudioContextHandle {
  let currentTime = 0;
  let state: AudioContextStateLike = initialState;
  const oscillators: RecordedOscillator[] = [];

  const destination: AudioNodeLike = {
    connect: vi.fn(),
  };

  const resumeSpy = vi.fn(() => {
    if (state !== 'closed') {
      state = 'running';
    }
    return Promise.resolve();
  });

  const suspendSpy = vi.fn(() => {
    if (state !== 'closed') {
      state = 'suspended';
    }
    return Promise.resolve();
  });

  const ctx: AudioContextLike = {
    get currentTime() {
      return currentTime;
    },
    get state() {
      return state;
    },
    destination,
    createGain(): GainNodeLike {
      let reachesDestination = false;
      const gainParam: AudioParamLike = {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      };
      const gainNode: GainNodeLike & { __reachesDestination?: () => boolean } = {
        gain: gainParam,
        connect(target: AudioNodeLike) {
          if (target === destination) {
            reachesDestination = true;
          }
          return target;
        },
        __reachesDestination: () => reachesDestination,
      };
      return gainNode;
    },
    createOscillator(): OscillatorNodeLike {
      const record: RecordedOscillator = {
        type: 'sine',
        frequencyEvents: [],
        startTime: null,
        stopTime: null,
        connectedToDestination: false,
      };
      oscillators.push(record);

      let connectedTarget: (AudioNodeLike & { __reachesDestination?: () => boolean }) | null = null;

      const freqParam: AudioParamLike = {
        setValueAtTime: vi.fn((value: number, time: number) => {
          record.frequencyEvents.push({ kind: 'set', value, time });
        }),
        exponentialRampToValueAtTime: vi.fn((value: number, time: number) => {
          record.frequencyEvents.push({ kind: 'exp', value, time });
        }),
        linearRampToValueAtTime: vi.fn((value: number, time: number) => {
          record.frequencyEvents.push({ kind: 'linear', value, time });
        }),
      };

      const osc: OscillatorNodeLike = {
        get type() {
          return record.type;
        },
        set type(next: OscillatorType) {
          record.type = next;
        },
        frequency: freqParam,
        connect(target: AudioNodeLike) {
          connectedTarget = target as AudioNodeLike & { __reachesDestination?: () => boolean };
          if (target === destination || connectedTarget.__reachesDestination?.()) {
            record.connectedToDestination = true;
          }
          return target;
        },
        start(when = currentTime) {
          if (connectedTarget?.__reachesDestination?.()) {
            record.connectedToDestination = true;
          }
          record.startTime = when;
        },
        stop(when = currentTime) {
          record.stopTime = when;
        },
      };
      return osc;
    },
    resume: resumeSpy,
    suspend: suspendSpy,
  };

  return {
    ctx,
    oscillators,
    setCurrentTime(t: number) {
      currentTime = t;
    },
    advanceTime(dt: number) {
      currentTime = Number((currentTime + dt).toFixed(6));
    },
    setState(next: AudioContextStateLike) {
      state = next;
    },
    resumeSpy,
    suspendSpy,
    resetOscillators() {
      oscillators.length = 0;
    },
  };
}

describe('ChiptuneEngine (M5 Web Audio Chiptune Synthesizer)', () => {
  const activeEngines: ChiptuneEngine[] = [];

  const track = (engine: ChiptuneEngine): ChiptuneEngine => {
    activeEngines.push(engine);
    return engine;
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    for (const engine of activeEngines) {
      engine.dispose();
    }
    activeEngines.length = 0;
    vi.useRealTimers();
  });

  it('1. operates as a safe no-op when AudioContext is unavailable or throws', () => {
    const nullEngine = track(createChiptuneEngine({ createContext: () => null }));
    const throwingEngine = track(
      createChiptuneEngine({
        createContext: () => {
          throw new Error('AudioContext blocked');
        },
      }),
    );

    for (const engine of [nullEngine, throwingEngine]) {
      expect(() => {
        engine.unlockOnGesture();
        engine.startBgm();
        expect(engine.isBgmPlaying()).toBe(false);
        expect(engine.tickBgmScheduler()).toBe(0);
        engine.playEvent('jump');
        engine.suspendOnHide();
        engine.resumeOnReturn();
        engine.setMuted(true);
        engine.setMuted(false);
        engine.stopBgm();
        engine.dispose();
      }).not.toThrow();
    }
  });

  it('2. unlockOnGesture lazily creates context and resumes suspended or interrupted states', () => {
    const mock = createMockAudioContext('suspended');
    const createContext = vi.fn(() => mock.ctx);
    const engine = track(createChiptuneEngine({ createContext }));

    // Context must not be created eagerly before first user gesture.
    expect(createContext).not.toHaveBeenCalled();

    engine.unlockOnGesture();
    expect(createContext).toHaveBeenCalledTimes(1);
    expect(mock.resumeSpy).toHaveBeenCalledTimes(1);
    expect(mock.ctx.state).toBe('running');

    // Already running: should not recreate context or redundantly resume.
    engine.unlockOnGesture();
    expect(createContext).toHaveBeenCalledTimes(1);
    expect(mock.resumeSpy).toHaveBeenCalledTimes(1);

    // iOS Safari interrupted state must also trigger resume().
    mock.setState('interrupted');
    engine.unlockOnGesture();
    expect(mock.resumeSpy).toHaveBeenCalledTimes(2);
    expect(mock.ctx.state).toBe('running');
  });

  it('3. playEvent schedules 8-bit retro oscillator notes for all 12 WorldEvent values when unmuted', () => {
    const mock = createMockAudioContext('suspended');
    const engine = track(createChiptuneEngine({ createContext: () => mock.ctx }));
    engine.unlockOnGesture();

    expect(WORLD_EVENTS).toHaveLength(12);
    const retroWaveforms = new Set<OscillatorType>(['square', 'triangle', 'sawtooth']);
    const signatures = new Set<string>();

    for (const event of WORLD_EVENTS) {
      mock.resetOscillators();
      engine.playEvent(event);

      expect(mock.oscillators.length, `event "${event}" should schedule >= 1 oscillator`).toBeGreaterThanOrEqual(1);
      for (const osc of mock.oscillators) {
        expect(retroWaveforms.has(osc.type), `event "${event}" used non-retro waveform "${osc.type}"`).toBe(true);
        expect(osc.connectedToDestination).toBe(true);
        expect(osc.startTime).not.toBeNull();
        expect(osc.stopTime).not.toBeNull();
        expect(osc.startTime!).toBeGreaterThanOrEqual(mock.ctx.currentTime);
        expect(osc.stopTime!).toBeGreaterThan(osc.startTime!);
        expect(osc.frequencyEvents.length).toBeGreaterThanOrEqual(1);
      }

      const first = mock.oscillators[0];
      const firstFreq = first.frequencyEvents[0]?.value ?? 0;
      signatures.add(`${first.type}:${firstFreq}:${mock.oscillators.length}`);
    }

    // Ensure SFX are genuinely distinct rather than a single generic beep.
    expect(signatures.size).toBeGreaterThanOrEqual(8);
  });

  it('4. playEvent emits 0 oscillators when initialized muted', () => {
    const mock = createMockAudioContext('suspended');
    const engine = track(createChiptuneEngine({ createContext: () => mock.ctx, muted: true }));
    engine.unlockOnGesture();

    expect(engine.isMuted()).toBe(true);
    for (const event of WORLD_EVENTS) {
      engine.playEvent(event as WorldEvent);
    }
    expect(mock.oscillators).toHaveLength(0);
  });

  it('5. setMuted(true) stops active BGM and silences SFX; setMuted(false) re-enables SFX and restores BGM', () => {
    const mock = createMockAudioContext('suspended');
    const engine = track(createChiptuneEngine({ createContext: () => mock.ctx }));
    engine.unlockOnGesture();
    engine.startBgm();

    expect(engine.isBgmPlaying()).toBe(true);

    engine.setMuted(true);
    expect(engine.isMuted()).toBe(true);
    expect(engine.isBgmPlaying()).toBe(false);
    expect(engine.tickBgmScheduler()).toBe(0);

    mock.resetOscillators();
    engine.playEvent('powerup');
    expect(mock.oscillators).toHaveLength(0);

    engine.setMuted(false);
    expect(engine.isMuted()).toBe(false);
    expect(engine.isBgmPlaying()).toBe(true);

    engine.playEvent('powerup');
    expect(mock.oscillators.length).toBeGreaterThanOrEqual(1);

    mock.resetOscillators();
    expect(engine.tickBgmScheduler()).toBeGreaterThanOrEqual(1);
    expect(mock.oscillators.length).toBeGreaterThanOrEqual(1);
  });

  it('6. suspendOnHide suspends context and pauses BGM; resumeOnReturn resumes context and BGM when unmuted', () => {
    const mock = createMockAudioContext('suspended');
    const engine = track(createChiptuneEngine({ createContext: () => mock.ctx }));
    engine.unlockOnGesture();
    engine.startBgm();
    mock.resumeSpy.mockClear();

    engine.suspendOnHide();
    expect(mock.suspendSpy).toHaveBeenCalledTimes(1);
    expect(mock.ctx.state).toBe('suspended');
    expect(engine.isBgmPlaying()).toBe(false);
    expect(engine.tickBgmScheduler()).toBe(0);

    engine.resumeOnReturn();
    expect(mock.resumeSpy).toHaveBeenCalledTimes(1);
    expect(mock.ctx.state).toBe('running');
    expect(engine.isBgmPlaying()).toBe(true);
    expect(engine.tickBgmScheduler()).toBeGreaterThanOrEqual(1);
  });

  it('7. resumeOnReturn does NOT resume context or restart BGM when muted', () => {
    const mock = createMockAudioContext('suspended');
    const engine = track(createChiptuneEngine({ createContext: () => mock.ctx }));
    engine.unlockOnGesture();
    engine.startBgm();

    engine.setMuted(true);
    engine.suspendOnHide();
    mock.resumeSpy.mockClear();

    engine.resumeOnReturn();
    expect(mock.resumeSpy).not.toHaveBeenCalled();
    expect(mock.ctx.state).toBe('suspended');
    expect(engine.isBgmPlaying()).toBe(false);
    expect(engine.tickBgmScheduler()).toBe(0);
  });

  it('8. startBgm + tickBgmScheduler schedules lookahead notes strictly anchored to ctx.currentTime without double-scheduling', () => {
    const mock = createMockAudioContext('suspended');
    const engine = track(createChiptuneEngine({ createContext: () => mock.ctx }));
    engine.unlockOnGesture();

    expect(LOOKAHEAD_SEC).toBeCloseTo(0.1, 6);
    expect(SCHEDULER_INTERVAL_MS).toBe(25);
    expect(BGM_STEP_DURATION_SEC).toBeGreaterThan(0);

    mock.setCurrentTime(0);
    engine.startBgm();

    const firstScheduled = engine.tickBgmScheduler();
    expect(firstScheduled).toBeGreaterThanOrEqual(1);
    const countAfterFirst = mock.oscillators.length;
    expect(countAfterFirst).toBeGreaterThanOrEqual(firstScheduled);
    expect(mock.oscillators[0].startTime).toBeCloseTo(0, 6);
    expect(mock.oscillators[0].stopTime!).toBeGreaterThan(0);

    // Repeating tick at identical currentTime must not double-schedule.
    expect(engine.tickBgmScheduler()).toBe(0);
    expect(mock.oscillators.length).toBe(countAfterFirst);

    // Advancing currentTime by one step schedules new lookahead note(s) anchored after previous step.
    mock.advanceTime(BGM_STEP_DURATION_SEC);
    const secondScheduled = engine.tickBgmScheduler();
    expect(secondScheduled).toBeGreaterThanOrEqual(1);
    expect(mock.oscillators.length).toBeGreaterThan(countAfterFirst);

    const nextOsc = mock.oscillators[countAfterFirst];
    expect(nextOsc.startTime).toBeCloseTo(firstScheduled * BGM_STEP_DURATION_SEC, 6);
    expect(nextOsc.stopTime!).toBeGreaterThan(nextOsc.startTime!);
  });

  it('9. BGM scheduler loops seamlessly across the full 8-bar pentatonic melody length', () => {
    const mock = createMockAudioContext('suspended');
    const engine = track(createChiptuneEngine({ createContext: () => mock.ctx }));
    engine.unlockOnGesture();

    // 8 bars of 8th notes = 64 steps; all frequencies valid positive Hz.
    expect(BGM_MELODY_HZ.length).toBe(64);
    for (const hz of BGM_MELODY_HZ) {
      expect(Number.isFinite(hz) && hz > 0).toBe(true);
    }

    mock.setCurrentTime(0);
    engine.startBgm();

    const melodyStartTimes: number[] = [];
    const melodyFrequencies: number[] = [];
    let totalNotes = 0;
    const totalStepsToRun = BGM_MELODY_HZ.length + 2;

    for (let step = 0; step < totalStepsToRun; step++) {
      mock.setCurrentTime(Number((step * BGM_STEP_DURATION_SEC).toFixed(6)));
      const before = mock.oscillators.length;
      const scheduled = engine.tickBgmScheduler();
      totalNotes += scheduled;

      for (let i = before; i < mock.oscillators.length; i++) {
        const osc = mock.oscillators[i];
        if (osc.type === 'square' && osc.startTime !== null && osc.frequencyEvents[0]) {
          melodyStartTimes.push(osc.startTime);
          melodyFrequencies.push(osc.frequencyEvents[0].value);
        }
      }
    }

    expect(totalNotes).toBe(totalStepsToRun);
    expect(melodyFrequencies).toHaveLength(totalStepsToRun);
    // Start times advance monotonically without gaps or overlaps.
    for (let i = 1; i < melodyStartTimes.length; i++) {
      expect(melodyStartTimes[i]).toBeGreaterThanOrEqual(melodyStartTimes[i - 1]);
    }

    // Wrap-around check: step 64 matches step 0, step 65 matches step 1.
    expect(melodyFrequencies[BGM_MELODY_HZ.length]).toBeCloseTo(BGM_MELODY_HZ[0], 3);
    expect(melodyFrequencies[BGM_MELODY_HZ.length + 1]).toBeCloseTo(BGM_MELODY_HZ[1], 3);
  });

  it('10. stopBgm and dispose stop scheduling and clear scheduler intervals cleanly', () => {
    const mock = createMockAudioContext('suspended');
    const engine = track(createChiptuneEngine({ createContext: () => mock.ctx }));
    engine.unlockOnGesture();

    mock.setCurrentTime(0);
    engine.startBgm();
    expect(engine.isBgmPlaying()).toBe(true);

    // Timer-driven tick schedules notes while active.
    vi.advanceTimersByTime(SCHEDULER_INTERVAL_MS);
    expect(mock.oscillators.length).toBeGreaterThanOrEqual(1);

    // stopBgm stops scheduling and clears wanted flag.
    engine.stopBgm();
    expect(engine.isBgmPlaying()).toBe(false);
    expect(engine.tickBgmScheduler()).toBe(0);

    mock.resetOscillators();
    mock.advanceTime(BGM_STEP_DURATION_SEC * 4);
    vi.advanceTimersByTime(SCHEDULER_INTERVAL_MS * 4);
    expect(mock.oscillators).toHaveLength(0);

    // Toggling mute after stopBgm must not resurrect stopped BGM.
    engine.setMuted(true);
    engine.setMuted(false);
    expect(engine.isBgmPlaying()).toBe(false);

    // Restart then dispose clears interval cleanly and is idempotent.
    engine.startBgm();
    expect(engine.isBgmPlaying()).toBe(true);
    engine.dispose();
    expect(engine.isBgmPlaying()).toBe(false);
    expect(engine.tickBgmScheduler()).toBe(0);

    mock.resetOscillators();
    mock.advanceTime(BGM_STEP_DURATION_SEC * 4);
    vi.advanceTimersByTime(SCHEDULER_INTERVAL_MS * 4);
    expect(mock.oscillators).toHaveLength(0);

    expect(() => engine.dispose()).not.toThrow();
  });

  it('11. playCutsceneDon schedules oscillators and gain nodes when unmuted and stays silent when muted', () => {
    const mock = createMockAudioContext('suspended');
    const createGainSpy = vi.spyOn(mock.ctx, 'createGain');
    const engine = track(createChiptuneEngine({ createContext: () => mock.ctx }));
    engine.unlockOnGesture();

    mock.resetOscillators();
    createGainSpy.mockClear();
    engine.playCutsceneDon();

    expect(mock.oscillators.length).toBeGreaterThanOrEqual(1);
    expect(createGainSpy.mock.calls.length).toBeGreaterThanOrEqual(1);
    for (const osc of mock.oscillators) {
      expect(osc.connectedToDestination).toBe(true);
      expect(osc.startTime).not.toBeNull();
      expect(osc.stopTime).not.toBeNull();
      expect(osc.stopTime!).toBeGreaterThan(osc.startTime!);
    }

    // Muted engine must emit 0 oscillators and 0 gain nodes.
    engine.setMuted(true);
    mock.resetOscillators();
    createGainSpy.mockClear();
    engine.playCutsceneDon();

    expect(mock.oscillators).toHaveLength(0);
    expect(createGainSpy).not.toHaveBeenCalled();

    // Safe no-op when AudioContext is unavailable.
    const nullEngine = track(createChiptuneEngine({ createContext: () => null }));
    expect(() => nullEngine.playCutsceneDon()).not.toThrow();
  });
});
