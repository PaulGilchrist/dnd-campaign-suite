// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:39:44
/* Lane: Music empty face (Item 7, audit F14). The mood chip row + transport
 * row left a big dead canvas with zero hint that ＋/pencil build tracks —
 * the audit's only "no empty state at all" view. The stop face now rides the
 * kit .ct-empty-state (icon + guidance, Sessions twin). The stop-retires-
 * chrome law (NN) is untouched: the chrome buttons stay, this is additive.
 * The face's guard law ("shows exactly while the chrome is gone") is pinned
 * from BOTH sides: present when stopped, retired when a mood is armed. */
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import MusicPlayer from './MusicPlayer.jsx';
import { getStore } from '../../hooks/runtime/useRuntimeState.js';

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

// Sibling-harness idiom (MusicPlayer.kit-classes.test.jsx): explicit store
// shape + stubbed server, so both faces mount deterministically.
function mount(initialMusic) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => ({
    ok: true, status: 200, json: async () => ({}), text: async () => '',
  }));
  getStore('campaign').set('music', {
    mood: null, playing: false, volume: 0.6, overrides: {}, customCategories: {},
    ...(initialMusic || {}),
  });
  return render(<MusicPlayer campaignName="test-campaign" isLocalhost />);
}

describe('MusicPlayer empty face (F14)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stopped state shows the icon+guidance empty face naming the affordances', () => {
    mount();
    // Locate by the user-visible guidance, then pin the kit tier the face rides.
    const guidance = screen.getByText(/No ambience playing/i);
    const face = guidance.closest('.ct-empty-state');
    expect(face).not.toBeNull();
    expect(face.querySelector('i')).not.toBeNull();
    expect(guidance.textContent).toMatch(/pick a mood/i);
    expect(guidance.textContent).toMatch(/pencil/i);
  });

  it('an armed mood retires the empty face — the armed chip face takes over', () => {
    mount({ mood: 'town' });
    expect(screen.queryByText(/No ambience playing/i)).toBeNull();
    expect(screen.getByTitle('Play Town ambience')).toBeInTheDocument();
  });
});