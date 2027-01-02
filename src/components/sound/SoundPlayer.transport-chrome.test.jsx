// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/* Lane: stop-retires-chrome law (backlog 2026-11-12 NN). With no mood armed
 * the sidebar transport must render NO Play/Pause or Stop button — the
 * sidebar face of TvSoundTransport's "nothing on the header while stopped"
 * conditional. Previously the pair lingered as visible DISABLED buttons (a
 * silent no-op since disabled never fires onClick), so armed faces stay
 * ENABLED here. Armed faces swap only the toggle: playing = Pause + Stop;
 * paused = Play (resume) + Stop; volume slider + track editor stay in every
 * state. The conditional reacts live to a local Stop click AND a remote
 * (SSE-echo) stop adoption, no remount. Stop commit/log bytes are pinned
 * byte-exact in SoundPlayer.local-stop-unmount.test.jsx — not re-asserted here. */
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SoundPlayer from './SoundPlayer.jsx';
import { getStore, setRuntimeObject } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/ui/ambiencePlayer.js', () => ({
  ensurePlayer: vi.fn(),
  playTracks: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  setVolume: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  getLog: vi.fn().mockResolvedValue([]),
  addEntry: vi.fn().mockResolvedValue({}),
}));

function stubMusicServer() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => ({
    ok: true, status: 200, json: async () => ({}), text: async () => '',
  }));
}

// Simulate the SSE echo of another window's commit (skipSync = server already
// holds it; notifies useSyncedState listeners exactly like the SSE apply).
function remoteSound(sound) {
  act(() => {
    setRuntimeObject('campaign', { sound }, 'test-campaign', true);
  });
}

const townButton = () => screen.getByTitle('Play Town music');

function renderPlayer() {
  return render(<SoundPlayer campaignName="test-campaign" isLocalhost />);
}

beforeEach(() => {
  vi.clearAllMocks();
  getStore('campaign').delete('sound');
  stubMusicServer();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SoundPlayer stop-retires-chrome law', () => {
  it('stopped face: no Play/Pause/Stop anywhere; volume + track editor stay', () => {
    renderPlayer();

    expect(screen.queryByTitle('Play')).toBeNull();
    expect(screen.queryByTitle('Pause')).toBeNull();
    expect(screen.queryByTitle('Stop')).toBeNull();
    expect(screen.getByTitle('Music volume')).toBeInTheDocument();
    expect(screen.getByTitle('Edit tracks for this mood')).toBeInTheDocument();
  });

  it('armed faces swap only the toggle: playing = Pause + Stop, paused = Play + Stop, all enabled', () => {
    renderPlayer();
    fireEvent.click(townButton());

    // The old disabled lingering pair was a silent no-op — armed faces must be operable.
    expect(screen.getByTitle('Pause')).toBeEnabled();
    expect(screen.getByTitle('Stop')).toBeEnabled();
    expect(screen.queryByTitle('Play')).toBeNull();

    fireEvent.click(screen.getByTitle('Pause')); // pause keeps the mood armed

    expect(screen.getByTitle('Play')).toBeEnabled();
    expect(screen.getByTitle('Stop')).toBeInTheDocument();
    expect(screen.queryByTitle('Pause')).toBeNull();
  });

  it('local Stop retires the chrome live — no reload, no disabled linger', () => {
    renderPlayer();
    fireEvent.click(townButton());
    expect(screen.getByTitle('Stop')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Stop'));

    expect(screen.queryByTitle('Stop')).toBeNull();
    expect(screen.queryByTitle('Pause')).toBeNull();
  });

  it('a remote stop echo retires the chrome live (no remount)', () => {
    renderPlayer();
    fireEvent.click(townButton());
    expect(screen.getByTitle('Stop')).toBeInTheDocument();

    remoteSound({ mood: null, playing: false, volume: 0.6, overrides: {} }); // another tab stopped

    expect(screen.queryByTitle('Stop')).toBeNull();
    expect(screen.queryByTitle('Pause')).toBeNull();
  });
});