// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Mixed-save drop warning (improve 2026-11-13 DG backlog): a track list with
// ≥1 valid entry AND ≥1 non-empty unparseable line used to save the parseable
// subset in silence (toast only) while the all-junk list was honestly refused —
// same input, two feedback laws. Now the save still lands the valid rows and
// fires the toast, but the dropped-line count surfaces on the existing
// .music-editor-error seam. The count is the exact delta of the SAME
// TRACK_SEPARATORS split the live hint reads (no second parser): comma-split
// junk counts, blank/whitespace-only lines never count, every valid line
// lands. The zero-valid refusal keeps its verbatim copy — the warning must
// never replace or contaminate it.
// Sibling-owned laws NOT re-pinned here: stay-open save + no error after a
// fully-valid save (invalid-save-error), no-console.error + refusal copy
// (live-validation), zero-writes + debug trace (MusicPlayer.test.jsx), toast
// wording + intent-split merge (toast), whole-draft-with-beds wire body
// (active-mood-editor).
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

const REJECTION = 'No valid YouTube URLs or video ids entered';
const warning = (n) =>
  `${n} line(s) are not valid YouTube URLs or video ids and were not saved`;

function renderPlayer() {
  return render(<MusicPlayer campaignName="test-campaign" isLocalhost />);
}

function musicState() {
  return getStore('campaign').get('music');
}

// Mirrors the server music route's shallow merge of the { overrides } PATCH.
function stubMusicServer() {
  const posts = [];
  let serverMusic = { mood: null, playing: false, volume: 0.6, overrides: {} };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    if (opts.method === 'POST' && String(url).endsWith('/music')) {
      const body = JSON.parse(opts.body);
      posts.push(body);
      serverMusic = { ...serverMusic, ...body };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ music: serverMusic, message: 'ok' }),
      text: async () => ''
    };
  });
  return { posts };
}

function openEditor() {
  fireEvent.click(screen.getByTitle('Edit tracks for this mood'));
  return document.querySelector('#music-editor-urls');
}

// Starter moods seed bundled /audio/ beds; the zero-valid refusal lane needs
// the draft truly empty, so clear the seeded rows first.
function clearSeededRows() {
  let btn;
  while ((btn = document.querySelector('.music-editor-local-tracks button'))) {
    fireEvent.click(btn);
  }
}

// Starter moods head with bundled /audio/ beds and a Save persists the WHOLE
// draft — those repo-owned rows ride along with whatever YouTube lines the
// textarea holds. This helper narrows to the textarea's YouTube survivors,
// which is what the drop-count scenarios pin.
const savedIds = (mood = 'town') =>
  (musicState()?.overrides?.[mood] || []).filter(t => t.kind === 'youtube').map(t => t.src);

beforeEach(() => {
  vi.clearAllMocks();
  // Drop/rejection traces land at console.debug (backlog 2026-11-08 EK) —
  // silenced for clean output; the exact strings are pinned in
  // MusicPlayer.test.jsx, never asserted here.
  vi.spyOn(console, 'debug').mockImplementation(() => {});
  getStore('campaign').delete('music');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MusicPlayer mixed-save drop warning', () => {
  it('mixed save lands the valid rows, fires the save toast, AND warns with the exact dropped count', async () => {
    const stub = stubMusicServer();
    renderPlayer();
    openEditor();
    fireEvent.change(document.querySelector('#music-editor-urls'), {
      target: { value: 'dQw4w9WgXcQ\nnot a youtube thing' }
    });

    fireEvent.click(screen.getByText('Save'));

    await waitFor(() => expect(document.querySelector('.music-toast'))
      .toHaveTextContent('Town tracks saved — keep editing'));
    expect(document.querySelector('.music-editor-error'))
      .toHaveTextContent(warning(1));
    // Exactly one PATCH lands and the store (pinned to server truth) holds ONLY
    // the parseable line — the junk line created no row.
    expect(stub.posts).toHaveLength(1);
    expect(savedIds()).toEqual(['dQw4w9WgXcQ']);
  });

  it('counts the exact delta: comma-split junk, blanks never count, every valid line lands', async () => {
    stubMusicServer();
    renderPlayer();
    openEditor();
    fireEvent.change(document.querySelector('#music-editor-urls'), {
      target: { value: 'not,a youtube thing\n\n   \nq9yaKpYS9qc\nbbbbbbbbbbb\n\t\n' }
    });

    fireEvent.click(screen.getByText('Save'));

    // 4 non-empty entered lines − 2 parsed = 2 dropped. Blank/whitespace lines
    // are invisible to BOTH counters, and the comma split proves the
    // entered-count and the parse share ONE separator (no second parser):
    // a divergence in either counter flips the count and fails this test.
    await waitFor(() => expect(document.querySelector('.music-editor-error'))
      .toHaveTextContent(warning(2)));
    expect(savedIds()).toEqual(['q9yaKpYS9qc', 'bbbbbbbbbbb']);
  });

  it('all-junk save keeps the verbatim refusal — never the drop-count copy, writes nothing', async () => {
    const stub = stubMusicServer();
    renderPlayer();
    openEditor();
    clearSeededRows(); // zero-valid refusal needs NOTHING queued
    fireEvent.change(document.querySelector('#music-editor-urls'), {
      target: { value: 'not a youtube thing\ngarbage' }
    });

    fireEvent.click(screen.getByText('Save'));

    const error = document.querySelector('.music-editor-error');
    expect(error).toHaveTextContent(REJECTION);
    // the drop-count warning must NOT replace or contaminate the refusal copy
    expect(error.textContent).not.toContain('line(s)');
    expect(stub.posts).toHaveLength(0);
  });
});