// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:23:42
// Lane: locally-hosted ambience in the per-mood track editor (offline-
// ambience backlog Item 3). Uploads become canonical { kind:'local' } draft
// rows beside the YouTube textarea, save through the SAME overrides PATCH,
// and never strand files on disk: an unsaved-draft upload is unlinked when
// the row is removed or the draft discarded, while files a SAVE drops are
// left to the server supersede prune (zero client DELETE on that lane).
// The upload lane is GM-only (SESSION 25 ruling, run2#3296): the audio
// route 403s non-localhost origins, so the editor hides the upload
// affordance for player clients — the visitor face is pinned below.
// Harness mirrors MusicPlayer.custom-categories.test.jsx; the ambience engine
// is mocked, upload/DELETE fetches ride a stub server (real musicService).
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import MusicPlayer from './MusicPlayer.jsx';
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

// GM-lane origin predicate (DenialExplainer.test.jsx idiom): the upload
// lane renders for the GM host only; the visitor face flips the holder.
const host = vi.hoisted(() => ({ localhost: true }));
vi.mock('../../services/ui/isLocalhostBrowser.js', () => ({
  isLocalhostBrowser: () => host.localhost,
}));

const mockAddEntry = vi.fn().mockResolvedValue({});
vi.mock('../../services/ui/logService.js', () => ({
  getLog: vi.fn().mockResolvedValue([]),
  addEntry: (...args) => mockAddEntry(...args),
}));

let uploads; // every POST /audio body + scripted reply queue
let deletes; // every DELETE /audio/<file>
let postReplies;

// Server-truth stub: /music merges like campaigns-changedata; /audio answers
// from postReplies; DELETE tracks unlinks.
function stubServers(initialMusic) {
  let server = {
    mood: null, playing: false, volume: 0.6, overrides: {}, customCategories: {},
    ...(initialMusic || {}),
  };
  const posts = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    const method = opts.method || 'GET';
    if (method === 'POST' && String(url).endsWith('/music')) {
      const body = JSON.parse(opts.body);
      const incoming = 'value' in body ? body.value : body;
      posts.push(incoming);
      server = { ...server, ...incoming };
      return { ok: true, status: 200, json: async () => ({ music: server, message: 'ok' }) };
    }
    if (method === 'POST' && String(url).includes('/audio')) {
      uploads.push(JSON.parse(opts.body));
      const reply = postReplies.shift();
      if (reply.status !== 200) {
        return { ok: false, status: reply.status, json: async () => ({ error: reply.error }) };
      }
      return { ok: true, status: 200, json: async () => reply.body };
    }
    if (method === 'DELETE' && String(url).includes('/audio/')) {
      deletes.push(String(url).split('/audio/')[1]);
      return { ok: true, status: 200, json: async () => ({ deleted: true }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  });
  // In tests the runtime store IS the hydration (useSyncedState seeds from it,
  // like a live SSE-synced tab) — seed it so the editor reads the mood's rows.
  if (initialMusic) getStore('campaign').set('music', server);
  return { posts, server: () => server };
}

const UPLOADED_FILE = 'amb-1700000000000-abcdef.mp3';
const audioFile = (name = 'Camp Fire.mp3', type = 'audio/mpeg') => new File([new Uint8Array([1, 2, 3])], name, { type });
const okUpload = { status: 200, body: { src: `audio/${UPLOADED_FILE}`, title: 'Camp Fire' } };

const musicState = () => getStore('campaign').get('music');
const textarea = () => screen.getByPlaceholderText('One YouTube URL or video ID per line');
const openEditor = () => {
  fireEvent.click(screen.getByTitle('Edit tracks for this mood'));
  return textarea();
};
const localList = () => [...document.querySelectorAll('.music-editor-local-tracks li')];

// Item 3b: the starter catalogue heads every mood with bundled /audio/ beds.
// Scenarios that count UPLOAD rows clear the seeded ones first — removing a
// stored catalogue row is a draft-only edit (never a client DELETE), so the
// upload-lane deletion laws below stay isolated.
const clearSeededRows = () => {
  let btn;
  while ((btn = document.querySelector('.music-editor-local-tracks button'))) {
    fireEvent.click(btn);
  }
};

function renderPlayer() {
  return render(<MusicPlayer campaignName="test-campaign" isLocalhost />);
}

beforeEach(() => {
  vi.clearAllMocks();
  host.localhost = true;
  getStore('campaign').delete('music');
  uploads = [];
  deletes = [];
  postReplies = [okUpload];
});
afterEach(() => {
  globalThis.fetch.mockRestore();
});

describe('MusicPlayer local-audio editor lane', () => {
  // (The upload control's existence is proven by every test below driving
  // getByLabelText('Upload local audio file'); its kit-tier styling pin lives
  // in MusicPlayer.kit-classes.test.jsx's lane.)
  // SESSION 25 ruling (run2#3296): POST /api/campaigns/:c/audio answers
  // non-localhost origins with 403 — the upload lane must not render for
  // player clients (the server 403 stays the enforcement point; the UI no
  // longer shows a dead-end affordance that only fails after a file pick).
  // The GM face rides the default holder (jsdom's localhost origin).
  it('a player client never sees the upload lane — the rest of the editor stays (delegable duty)', () => {
    host.localhost = false;
    stubServers();
    renderPlayer();
    openEditor();
    expect(screen.queryByRole('button', { name: /Upload audio/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Upload local audio file')).not.toBeInTheDocument();
    expect(document.querySelector('.music-editor-upload')).toBeNull();
    // The paste lane + Save are open to every client (music delegation law).
    expect(textarea()).toBeInTheDocument();
    expect(screen.getByText('Save')).toBeInTheDocument();
  });

  it('a successful upload lands a draft local row and Save stores the canonical mixed override', async () => {
    const stub = stubServers();
    renderPlayer();
    openEditor();
    clearSeededRows();
    fireEvent.change(textarea(), { target: { value: 'dQw4w9WgXcQ' } });
    fireEvent.change(screen.getByLabelText('Upload local audio file'), {
      target: { files: [audioFile()] }
    });

    await waitFor(() => expect(localList()).toHaveLength(1));
    expect(localList()[0].textContent).toContain('Camp Fire');

    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(stub.posts.length).toBe(1));
    expect(stub.posts[0]).toEqual({
      overrides: {
        town: [
          { kind: 'youtube', src: 'dQw4w9WgXcQ', title: 'dQw4w9WgXcQ' },
          { kind: 'local', src: 'audio/amb-1700000000000-abcdef.mp3', title: 'Camp Fire' }
        ]
      }
    });
    // Saved uploads belong to the server prune lane — zero client DELETE.
    expect(deletes).toEqual([]);
  });

  it('a local-only draft saves — uploaded rows count toward the zero-valid gate', async () => {
    const stub = stubServers();
    renderPlayer();
    openEditor();
    clearSeededRows();
    fireEvent.change(textarea(), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Upload local audio file'), {
      target: { files: [audioFile()] }
    });
    await waitFor(() => expect(localList()).toHaveLength(1));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(stub.posts.length).toBe(1));
    expect(stub.posts[0].overrides.town).toEqual([
      { kind: 'local', src: 'audio/amb-1700000000000-abcdef.mp3', title: 'Camp Fire' }
    ]);
    expect(document.querySelector('.music-editor-error')).toBeNull();
  });

  it('a server refusal the client cannot see (content vs extension) surfaces the server copy verbatim; no row lands', async () => {
    // The server sniffs content: a .mp3 whose bytes are not audio still 400s.
    // The client pre-check only sees the extension, so this file rides the wire.
    postReplies = [{
      status: 400,
      error: 'the file "notes.mp3" reads as audio/plain, which does not match its .mp3 extension — mp3/ogg/oga/m4a/wav only',
    }];
    const stub = stubServers();
    renderPlayer();
    openEditor();
    clearSeededRows(); // 'no row lands' means no row AT ALL
    fireEvent.change(screen.getByLabelText('Upload local audio file'), {
      target: { files: [audioFile('notes.mp3')] }
    });
    await waitFor(() => expect(document.querySelector('.music-editor-error'))
      .toHaveTextContent('reads as audio/plain, which does not match its .mp3 extension'));
    expect(uploads).toHaveLength(1); // it DID reach the wire (contrast: the pre-check lane below)
    expect(localList()).toHaveLength(0);
    expect(stub.posts).toHaveLength(0); // nothing persisted
  });

  it('the client pre-check refuses a wrong extension and an oversized file by name, without touching the wire', async () => {
    stubServers();
    renderPlayer();
    openEditor();
    const input = screen.getByLabelText('Upload local audio file');
    fireEvent.change(input, { target: { files: [audioFile('cheat.exe')] } });
    await waitFor(() => expect(document.querySelector('.music-editor-error'))
      .toHaveTextContent(/"cheat\.exe" is not a supported audio file/));
    // 3.5 MB file cap (base64 must fit the 5 MB JSON body limit).
    const big = audioFile('opera.mp3');
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [big] } });
    await waitFor(() => expect(document.querySelector('.music-editor-error'))
      .toHaveTextContent(/"opera\.mp3" is 10\.0 MB — audio uploads must stay under 3\.5 MB/));
    expect(uploads).toHaveLength(0);
  });

  it('removing an UNSAVED upload unlinks it immediately; a stored row removal rides the save minus-row law instead', async () => {
    const stub = stubServers({
      overrides: { town: [{ kind: 'local', src: 'audio/amb-1600000000000-stored.mp3', title: 'Stored Rain' }] },
    });
    renderPlayer();
    openEditor(); // seeds the stored local row
    expect(localList().map(li => li.textContent)).toEqual([expect.stringContaining('Stored Rain')]);

    // Fresh upload + immediate remove → client DELETE (never saved).
    fireEvent.change(screen.getByLabelText('Upload local audio file'), {
      target: { files: [audioFile()] }
    });
    await waitFor(() => expect(localList()).toHaveLength(2));
    fireEvent.click(screen.getByLabelText('Remove Camp Fire'));
    await waitFor(() => expect(deletes).toEqual([UPLOADED_FILE]));
    expect(localList()).toHaveLength(1);

    // Drop the STORED row and save (with a YouTube row kept — an empty mood
    // is Reset's job, not Save's) → overrides minus the row, NO client DELETE
    // (the server supersede prune owns stored files).
    fireEvent.change(textarea(), { target: { value: 'dQw4w9WgXcQ' } });
    fireEvent.click(screen.getByLabelText('Remove Stored Rain'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(stub.posts.length).toBe(1));
    expect(stub.posts[0].overrides.town).toEqual([{ kind: 'youtube', src: 'dQw4w9WgXcQ', title: 'dQw4w9WgXcQ' }]);
    await new Promise(res => setTimeout(res, 0));
    expect(deletes).toEqual([UPLOADED_FILE]); // still only the unsaved sweep
  });

  it('discarding the draft (Cancel → named discard) sweeps the unsaved upload', async () => {
    const stub = stubServers();
    renderPlayer();
    openEditor();
    clearSeededRows(); // Item 3b: bundled catalogue rows are never draft uploads — keep the sweep isolated
    fireEvent.change(screen.getByLabelText('Upload local audio file'), {
      target: { files: [audioFile()] }
    });
    await waitFor(() => expect(localList()).toHaveLength(1));

    fireEvent.click(screen.getByText('Cancel'));
    const modal = await screen.findByRole('dialog');
    fireEvent.click(within(modal).getByText('Yes, Discard'));

    await waitFor(() => expect(deletes).toEqual([UPLOADED_FILE]));
    expect(stub.posts).toHaveLength(0); // a discard never saves — sweep is DELETE-only
    expect(screen.queryByText('Cancel')).toBeNull(); // editor closed
  });

  it('a re-pick of the same filename seeds collision-suffixed titles (run-CE 2026-12-09)', async () => {
    const stub = stubServers();
    renderPlayer();
    openEditor();
    clearSeededRows();

    // Same file picked three times: identical server titles, distinct srcs.
    const dupReply = (n) => ({
      status: 200,
      body: { src: `audio/amb-170000000000${n}-dup00${n}.mp3`, title: 'ce-ambience' },
    });
    postReplies = [dupReply(1), dupReply(2), dupReply(3),
      { status: 200, body: { src: 'audio/amb-1700000000099-other.mp3', title: 'Rain Over Lake' } }];

    const pick = () => fireEvent.change(screen.getByLabelText('Upload local audio file'), {
      target: { files: [audioFile('ce-ambience.mp3')] }
    });
    pick();
    await waitFor(() => expect(localList()).toHaveLength(1));
    pick();
    await waitFor(() => expect(localList()).toHaveLength(2));
    pick();
    await waitFor(() => expect(localList()).toHaveLength(3));

    // The toast names the SEEDED row — suffixed title included.
    await waitFor(() => expect(document.querySelector('.music-toast'))
      .toHaveTextContent('Uploaded ce-ambience (3) — press Save to add it'));

    expect(localList().map(li => li.querySelector('.music-editor-local-title').textContent))
      .toEqual(['ce-ambience', 'ce-ambience (2)', 'ce-ambience (3)']);

    // A DIFFERENT filename is untouched by the collision lane.
    fireEvent.change(screen.getByLabelText('Upload local audio file'), {
      target: { files: [audioFile('Rain Over Lake.mp3')] }
    });
    await waitFor(() => expect(localList()).toHaveLength(4));
    expect(localList()[3].querySelector('.music-editor-local-title').textContent)
      .toBe('Rain Over Lake');

    // Removing a staged row never renumbers its siblings.
    fireEvent.click(screen.getByLabelText('Remove ce-ambience'));
    expect(localList().map(li => li.querySelector('.music-editor-local-title').textContent))
      .toEqual(['ce-ambience (2)', 'ce-ambience (3)', 'Rain Over Lake']);
    await waitFor(() => expect(deletes).toEqual(['amb-1700000000001-dup001.mp3']));

    // Save persists the suffixed titles verbatim; srcs stay unique per upload.
    // (Clear the textarea's seeded starter YouTube rows first — clearSeededRows
    // only unseeds LOCAL rows, the upload lane under test.)
    fireEvent.change(textarea(), { target: { value: '' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(stub.posts.length).toBe(1));
    expect(stub.posts[0].overrides.town).toEqual([
      { kind: 'local', src: 'audio/amb-1700000000002-dup002.mp3', title: 'ce-ambience (2)' },
      { kind: 'local', src: 'audio/amb-1700000000003-dup003.mp3', title: 'ce-ambience (3)' },
      { kind: 'local', src: 'audio/amb-1700000000099-other.mp3', title: 'Rain Over Lake' },
    ]);
  });

  it('seeding a mood shows ONLY its local rows and YouTube rows (no cross-mood bleed)', async () => {
    stubServers({
      overrides: {
        town: [
          { kind: 'youtube', src: 'dQw4w9WgXcQ', title: 'Never Gonna' },
          { kind: 'local', src: 'audio/amb-1600000000000-towntown.mp3', title: 'Town Bell' }
        ],
        tavern: [{ kind: 'local', src: 'audio/amb-1600000000001-tavernt.mp3', title: 'Harp' }]
      },
    });
    renderPlayer();
    openEditor();
    expect(textarea().value).toBe('dQw4w9WgXcQ');
    expect(localList().map(li => li.textContent)).toEqual([expect.stringContaining('Town Bell')]);

    fireEvent.change(screen.getByLabelText('Tracks mood'), { target: { value: 'tavern' } });
    expect(textarea().value).toBe('');
    expect(localList().map(li => li.textContent)).toEqual([expect.stringContaining('Harp')]);
  });

  it('playback arms the unified engine with the mixed canonical queue + campaign', () => {
    stubServers({
      overrides: {
        tavern: [
          { kind: 'local', src: 'audio/amb-1700000000000-abcdef.mp3', title: 'Camp' },
          { kind: 'youtube', src: 'dQw4w9WgXcQ', title: 'Video' }
        ]
      },
    });
    renderPlayer();
    fireEvent.click(screen.getByTitle('Play Tavern ambience'));
    expect(ambiencePlayer.playTracks).toHaveBeenCalledWith(
      [
        { kind: 'local', src: 'audio/amb-1700000000000-abcdef.mp3', title: 'Camp' },
        { kind: 'youtube', src: 'dQw4w9WgXcQ', title: 'Video' }
      ],
      'test-campaign'
    );
    expect(musicState()).toMatchObject({ mood: 'tavern', playing: true });
  });
});
