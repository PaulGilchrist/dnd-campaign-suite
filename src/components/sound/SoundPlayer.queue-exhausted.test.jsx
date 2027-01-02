// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-26
/* Lane: mood un-arm on 'sound-queue-exhausted' (bug-sound-dead-track-infinite-skip-loop).
 * When ambiencePlayer reports every track failed back-to-back, the component
 * must flip the synced 'sound' key to { mood:null, playing:false } (honest
 * server-first write, not a local lie), toast naming the mood, and log a
 * no_playable_tracks campaign row. The fetch stub mirrors the server sound
 * route's intent-split merge (see SoundPlayer.toast.test.jsx).
 * Frame release (bug-sound-queue-exhausted-leaves-dead-frame-mounted): the
 * un-arm is a stop, so the owner tab must also drop its .yt-sound-frame
 * (1→0) like the local Stop lane (047efa4e1 law) — no dead embed survives,
 * and a fresh click re-arms with a freshly mounted frame and replayed queue. */
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SoundPlayer from './SoundPlayer.jsx';
import { getStore } from '../../hooks/runtime/useRuntimeState.js';
import * as ambiencePlayer from '../../services/ui/ambiencePlayer.js';

vi.mock('../../services/ui/ambiencePlayer.js', () => ({
  ensurePlayer: vi.fn(),
  playTracks: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  setVolume: vi.fn(),
  dispose: vi.fn(),
}));

const mockAddEntry = vi.fn().mockResolvedValue({});
vi.mock('../../services/ui/logService.js', () => ({
  getLog: vi.fn().mockResolvedValue([]),
  addEntry: (...args) => mockAddEntry(...args),
}));

// Server-truth stub: merge-only, echo { sound } like campaigns-changedata's POST.
function stubMusicServer(initialMusic) {
  let server = {
    mood: null, playing: false, volume: 0.6, overrides: {},
    ...(initialMusic || {}),
  };
  const posts = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    if (opts.method === 'POST' && String(url).endsWith('/sound')) {
      const body = JSON.parse(opts.body);
      const incoming = 'value' in body ? body.value : body;
      posts.push(incoming);
      server = { ...server, ...incoming };
      return { ok: true, status: 200, json: async () => ({ sound: server, message: 'Sound saved successfully' }) };
    }
    return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
  });
  return { posts, server: () => server };
}

function soundState() {
  return getStore('campaign').get('sound');
}

const townButton = () => screen.getByTitle('Play Town music');
const toastNode = () => document.querySelector('.sound-toast');
const frameCount = (container) => container.querySelectorAll('.yt-sound-frame').length;

function dispatchExhausted(srcs) {
  act(() => {
    window.dispatchEvent(new CustomEvent('sound-queue-exhausted', { detail: { srcs } }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  getStore('campaign').delete('sound');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SoundPlayer queue-exhaustion un-arm', () => {
  it('un-arms the mood server-first, toasts the failure naming the mood, and logs a no_playable_tracks row', () => {
    const stub = stubMusicServer();
    render(<SoundPlayer campaignName="test-campaign" isLocalhost />);
    fireEvent.click(townButton());
    expect(soundState()).toMatchObject({ mood: 'town', playing: true });

    dispatchExhausted(['Me9VLOSaJkg']);

    // honest UI: error toast naming the mood
    expect(toastNode()).toHaveTextContent('No playable tracks for Town music');
    expect(toastNode()).toHaveClass('sound-toast-error');
    // mood un-armed locally AND on the wire (the lying "playing" state is gone)
    expect(soundState()).toMatchObject({ mood: null, playing: false });
    expect(stub.posts.at(-1)).toMatchObject({ mood: null, playing: false });
    expect(townButton()).not.toHaveClass('active');
    // campaign log records the exhaustion with the failed ids
    expect(mockAddEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'music',
      action: 'no_playable_tracks',
      mood: 'town',
      message: 'Ambience stopped — no playable tracks for Town (Me9VLOSaJkg)'
    }));
  });

  it('exhaustion releases the frame like a stop (1→0, one arm POST + one stop POST), and a fresh click re-arms and replays', () => {
    const stub = stubMusicServer();
    const { container } = render(<SoundPlayer campaignName="test-campaign" isLocalhost />);
    fireEvent.click(townButton());
    expect(frameCount(container)).toBe(1);

    dispatchExhausted(['Me9VLOSaJkg']);

    // The un-arm is a stop: the embed is disposed and the frame dropped, so
    // frame-count stays a trustworthy ownership witness. Shared bytes land
    // exactly as before the fix: arm POST then stopCommit POST, nothing else.
    expect(frameCount(container)).toBe(0);
    expect(ambiencePlayer.dispose).toHaveBeenCalledTimes(1);
    expect(soundState()).toMatchObject({ mood: null, playing: false });
    expect(stub.posts).toHaveLength(2);
    expect(stub.posts.at(-1)).toMatchObject({ mood: null, playing: false });

    // re-arming after the released frame: fresh frame, queue replayed, honest UI
    fireEvent.click(townButton());
    expect(frameCount(container)).toBe(1);
    expect(ambiencePlayer.playTracks).toHaveBeenCalledTimes(2);
    expect(soundState()).toMatchObject({ mood: 'town', playing: true });
    expect(townButton()).toHaveClass('active');
  });

  it('unmount removes the listener and disarms the mood (leaving the CAMPAIGN tears the player down)', () => {
    const stub = stubMusicServer();
    const { unmount } = render(<SoundPlayer campaignName="test-campaign" isLocalhost />);
    fireEvent.click(townButton());
    const postsAfterPlay = stub.posts.length;
    unmount();

    // Teardown lane: the app no longer unmounts this component on view
    // navigation (it is persistent-mounted), so this only fires when the
    // campaign itself is left — the iframe dies with the DOM, so the shared
    // mood must be un-armed honestly (one disarm POST + stop row).
    expect(stub.posts).toHaveLength(postsAfterPlay + 1);
    expect(stub.posts.at(-1)).toMatchObject({ mood: null, playing: false });
    expect(mockAddEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'music',
      action: 'stop',
      message: 'Stopped ambience (left campaign)'
    }));

    // The exhaustion listener itself is gone — a late event adds nothing.
    dispatchExhausted(['Me9VLOSaJkg']);
    expect(stub.posts).toHaveLength(postsAfterPlay + 1); // no orphan server write
    expect(toastNode()).toBeNull();
  });
});
