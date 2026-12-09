// @maintained-by-ai 2026-11-07: 2026-12-09
// Lane: campaign-specific music categories (improve 2026-11-07). DJs (GM or
// delegated player) can create custom categories that start EMPTY and gain
// YouTube tracks via the existing editor; custom categories (and only they —
// the five built-ins are permanent) can be deleted along with their track
// lists. Categories PATCH { customCategories } through the same intent-split
// /music lane as overrides, so a create/delete never touches transport
// fields. Harness mirrors MusicPlayer.active-mood-editor.test.jsx.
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

const mockAddEntry = vi.fn().mockResolvedValue({});
vi.mock('../../services/ui/logService.js', () => ({
  getLog: vi.fn().mockResolvedValue([]),
  addEntry: (...args) => mockAddEntry(...args),
}));

// Server-truth stub: merge-only (like campaigns-changedata), echo { music }.
function stubMusicServer(initialMusic) {
  let server = {
    mood: null, playing: false, volume: 0.6, overrides: {}, customCategories: {},
    ...(initialMusic || {}),
  };
  const posts = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    if (opts.method === 'POST' && String(url).endsWith('/music')) {
      const body = JSON.parse(opts.body);
      const incoming = 'value' in body ? body.value : body;
      posts.push(incoming);
      server = { ...server, ...incoming };
      return { ok: true, status: 200, json: async () => ({ music: server, message: 'Music saved successfully' }) };
    }
    return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
  });
  return { posts, server: () => server };
}

const musicState = () => getStore('campaign').get('music');
const categoryForm = () => document.querySelector('.music-category-form');

// Store hydration mirror of the stub's initial doc — in tests the runtime
// store IS the hydration (useSyncedState seeds from it, like a live SSE-synced
// tab), matching the setActiveMood idiom in active-mood-editor.test.jsx.
function seedStore(initialMusic) {
  getStore('campaign').set('music', {
    mood: null, playing: false, volume: 0.6, overrides: {}, customCategories: {},
    ...(initialMusic || {}),
  });
}

function mount(initialMusic) {
  const stub = stubMusicServer(initialMusic);
  seedStore(initialMusic);
  render(<MusicPlayer campaignName="test-campaign" />);
  return stub;
}

const openCreateForm = () => fireEvent.click(screen.getByTitle('Add music category'));

const createCategory = async (label) => {
  openCreateForm();
  fireEvent.change(screen.getByLabelText('Category name'), { target: { value: label } });
  fireEvent.click(screen.getByText('Create'));
  await waitFor(() => expect(categoryForm()).toBeNull());
};

describe('MusicPlayer campaign-specific categories', () => {
  let confirmSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    getStore('campaign').delete('music');
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('create', () => {
    it('creates an empty category: PATCH carries customCategories only, chip appears, log row written', async () => {
      const { posts, server } = mount();

      await createCategory('Crypt Keeper');

      // Intent-split PATCH: no mood/playing/volume in the body.
      const patch = posts.find(p => 'customCategories' in p);
      expect(patch).toBeDefined();
      expect(Object.keys(patch)).toEqual(['customCategories']);
      expect(patch.customCategories['custom-crypt-keeper']).toEqual({ label: 'Crypt Keeper', icon: 'fa-music' });
      expect(server().customCategories['custom-crypt-keeper'].label).toBe('Crypt Keeper');

      // Sidebar chip (empty category promises track-adding, not playback).
      expect(screen.getByTitle('Add Crypt Keeper tracks')).toBeInTheDocument();
      expect(musicState().customCategories['custom-crypt-keeper']).toBeDefined();
      expect(mockAddEntry).toHaveBeenCalledWith(
        'test-campaign',
        expect.objectContaining({ type: 'music', action: 'add_category', mood: 'custom-crypt-keeper' })
      );
    });

    // Disabled-CTA gate (run CE 2026-12-09, validation-consistency): Create
    // renders disabled until the label carries at least one letter/number —
    // the SAME makeCategoryKey predicate the press-time check reads, so the
    // gate and the inline refusal can never disagree. The Enter-key submit in
    // the input bypasses the button, keeping the .music-editor-error lane
    // reachable and honest (zero writes either way).
    describe('Create stays disabled until the label is valid', () => {
      const createBtn = () => screen.getByText('Create');

      it('opens with Create disabled on the blank draft', () => {
        mount();
        openCreateForm();
        expect(createBtn()).toBeDisabled();
      });

      it.each(['   ', '!!!', ' - '])('keeps Create disabled for the invalid label %o', (typed) => {
        mount();
        openCreateForm();
        fireEvent.change(screen.getByLabelText('Category name'), { target: { value: typed } });
        expect(createBtn()).toBeDisabled();
      });

      it('enables Create once the label carries a letter or number, including embedded symbols', () => {
        mount();
        openCreateForm();
        const input = screen.getByLabelText('Category name');

        fireEvent.change(input, { target: { value: 'C' } });
        expect(createBtn()).toBeEnabled();

        fireEvent.change(input, { target: { value: '!!!' } });
        expect(createBtn()).toBeDisabled();

        fireEvent.change(input, { target: { value: 'Boss Fight 2' } });
        expect(createBtn()).toBeEnabled();
      });

      it('Enter-key submit with an invalid label hits the press-time refusal: inline copy, zero writes', async () => {
        const { posts, server } = mount();
        openCreateForm();
        const input = screen.getByLabelText('Category name');
        expect(createBtn()).toBeDisabled();

        fireEvent.change(input, { target: { value: '!!!' } });
        expect(createBtn()).toBeDisabled();
        fireEvent.keyDown(input, { key: 'Enter' });

        expect(await screen.findByText('Category name must include letters or numbers')).toBeInTheDocument();
        expect(categoryForm()).not.toBeNull();
        expect(posts.filter(p => 'customCategories' in p)).toHaveLength(0);
        expect(server().customCategories).toEqual({});
      });
    });

    it('rejects a label that slugs to nothing and keeps the form open', async () => {
      const { posts } = mount();

      openCreateForm();
      fireEvent.change(screen.getByLabelText('Category name'), { target: { value: '!!' } });
      // The button is now gated disabled (validation-consistency); the Enter
      // key still routes through the same press-time check.
      expect(screen.getByText('Create')).toBeDisabled();
      fireEvent.keyDown(screen.getByLabelText('Category name'), { key: 'Enter' });

      expect(await screen.findByText('Category name must include letters or numbers')).toBeInTheDocument();
      expect(categoryForm()).not.toBeNull();
      expect(posts.filter(p => 'customCategories' in p)).toHaveLength(0);
    });

    // Duplicate-label guard (improve 2026-11-08 backlog): a twin label used to
    // resolve silently to custom-<slug>-2 and render an IDENTICAL chip. The
    // form now blocks it in place — custom-magic-items lane copy style.
    describe('duplicate labels blocked in-form', () => {
      const seed = { customCategories: { 'custom-crypt': { label: 'Crypt', icon: 'fa-skull' } } };

      const expectBlocked = async (typed, named) => {
        const { posts, server } = mount(seed);

        openCreateForm();
        fireEvent.change(screen.getByLabelText('Category name'), { target: { value: typed } });
        fireEvent.click(screen.getByText('Create'));

        expect(await screen.findByText(`A category named "${named}" already exists.`)).toBeInTheDocument();
        // form stays open with the typed value preserved
        expect(categoryForm()).not.toBeNull();
        expect(screen.getByLabelText('Category name').value).toBe(typed);
        // zero writes: no PATCH, server + store customCategories untouched
        expect(posts.filter(p => 'customCategories' in p)).toHaveLength(0);
        expect(server().customCategories).toEqual(seed.customCategories);
        expect(musicState().customCategories).toEqual(seed.customCategories);
        // no twin chip rendered
        expect(screen.queryAllByTitle('Add Crypt tracks')).toHaveLength(1);
      };

      it('blocks an exact duplicate with inline error and no write', async () => {
        await expectBlocked('Crypt', 'Crypt');
      });

      it('blocks case-insensitively and ignores surrounding whitespace', async () => {
        await expectBlocked('  cRyPt ', 'Crypt');
      });

      // Canonical-label echo (improve 2026-11-08 EM backlog): the message
      // quotes the STORED label verbatim, never the normalized query.
      it('echoes the existing category\u2019s canonical label, not the typed variant', async () => {
        mount({ customCategories: { 'custom-qa-jazz': { label: 'QA Jazz', icon: 'fa-music' } } });

        openCreateForm();
        fireEvent.change(screen.getByLabelText('Category name'), { target: { value: '  qa jazz  ' } });
        fireEvent.click(screen.getByText('Create'));

        expect(await screen.findByText('A category named "QA Jazz" already exists.')).toBeInTheDocument();
        expect(screen.queryByText('A category named "qa jazz" already exists.')).toBeNull();
      });

      // Built-in labels collide too (improve 2026-11-20 backlog): the old
      // guard read only customCategories, so `tavern` created beside built-in
      // `Tavern` — two same-reading chips, different track lists. The guard
      // now scans the merged catalogue and echoes the built-in's canonical
      // label. This test REPLACES the retired "built-ins out of scope" pin.
      it.each([
        ['Town', 'Town'],
        ['tavern', 'Tavern'],
        ['  TAVERN  ', 'Tavern'],
        ['COMBAT', 'Combat'],
      ])('blocks a built-in-label clone %o, echoing the canonical label', async (typed, canonical) => {
        const { posts, server } = mount(seed);

        openCreateForm();
        fireEvent.change(screen.getByLabelText('Category name'), { target: { value: typed } });
        fireEvent.click(screen.getByText('Create'));

        expect(await screen.findByText(`A category named "${canonical}" already exists.`)).toBeInTheDocument();
        expect(categoryForm()).not.toBeNull();
        expect(screen.getByLabelText('Category name').value).toBe(typed);
        // zero writes: no PATCH, server + store customCategories untouched
        expect(posts.filter(p => 'customCategories' in p)).toHaveLength(0);
        expect(server().customCategories).toEqual(seed.customCategories);
        expect(musicState().customCategories).toEqual(seed.customCategories);
        // no twin chip rendered beside the built-in mood
        expect(screen.queryAllByTitle(`Play ${canonical} ambience`)).toHaveLength(1);
      });

      it('typing after a block clears the error and a distinct label still creates', async () => {
        mount(seed);

        openCreateForm();
        fireEvent.change(screen.getByLabelText('Category name'), { target: { value: 'Crypt' } });
        fireEvent.click(screen.getByText('Create'));
        expect(await screen.findByText('A category named "Crypt" already exists.')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('Category name'), { target: { value: 'Underdark' } });
        expect(screen.queryByText('A category named "Crypt" already exists.')).toBeNull();
        fireEvent.click(screen.getByText('Create'));
        await waitFor(() => expect(categoryForm()).toBeNull());

        expect(screen.getByTitle('Add Underdark tracks')).toBeInTheDocument();
        expect(musicState().customCategories['custom-underdark']).toEqual({ label: 'Underdark', icon: 'fa-music' });
        expect(mockAddEntry).toHaveBeenCalledWith(
          'test-campaign',
          expect.objectContaining({ type: 'music', action: 'add_category', mood: 'custom-underdark' })
        );
      });
    });

    it('built-in moods gain no delete affordance; custom ones do', () => {
      mount({ customCategories: { 'custom-crypt': { label: 'Crypt', icon: 'fa-skull' } } });

      expect(screen.getByLabelText('Delete Crypt category')).toBeInTheDocument();
      for (const builtIn of ['Town', 'Outdoors', 'Combat', 'Dungeon', 'Tavern']) {
        expect(screen.queryByLabelText(`Delete ${builtIn} category`)).toBeNull();
      }
    });
  });

  describe('empty category lifecycle', () => {
    it('clicking an empty custom category opens the editor seeded empty on that mood', () => {
      mount({ customCategories: { 'custom-crypt': { label: 'Crypt' } } });

      fireEvent.click(screen.getByTitle('Add Crypt tracks'));

      const textarea = screen.getByPlaceholderText('One YouTube URL or video ID per line');
      expect(textarea.value).toBe('');
      expect(screen.getByLabelText('Tracks mood').value).toBe('custom-crypt');
      // Custom categories have no starter defaults to Reset to —
      // the editor offers Delete (category + tracks) instead. (The sidebar ×
      // shares the title; grab this one from the editor actions row.)
      expect(screen.queryByTitle('Restore starter tracks')).toBeNull();
      expect(document.querySelector('.music-editor-actions [title="Delete Crypt category"]')).not.toBeNull();
    });

    it('saved tracks make the chip playable and play queues them', async () => {
      mount({ customCategories: { 'custom-crypt': { label: 'Crypt' } } });

      fireEvent.click(screen.getByTitle('Add Crypt tracks'));
      const textarea = screen.getByPlaceholderText('One YouTube URL or video ID per line');
      fireEvent.change(textarea, { target: { value: 'https://youtu.be/vyg5jJrZ42s' } });
      fireEvent.click(screen.getByText('Save'));
      // Stay-open save (backlog 2026-11-08 EM): the editor holds; the chip
      // becomes playable while it stays mounted.
      await waitFor(() => expect(document.querySelector('.music-toast'))
        .toHaveTextContent('Crypt tracks saved'));
      expect(screen.getByPlaceholderText('One YouTube URL or video ID per line')).toBeInTheDocument();

      // Editor save PATCHes overrides only (title lane untouched by this feature).
      fireEvent.click(screen.getByTitle('Play Crypt ambience'));
      expect(ambiencePlayer.playTracks).toHaveBeenCalledWith(
        [{ kind: 'youtube', src: 'vyg5jJrZ42s', title: 'vyg5jJrZ42s' }],
        'test-campaign'
      );
      expect(musicState()).toMatchObject({ mood: 'custom-crypt', playing: true });
      expect(mockAddEntry).toHaveBeenCalledWith(
        'test-campaign',
        expect.objectContaining({ type: 'music', action: 'set_ambience', mood: 'custom-crypt' })
      );
    });
  });

  describe('delete (role=dialog confirm)', () => {
    // Backlog 2026-11-08 EK: the chip-× and editor "Delete category" faces both
    // arm the shared DeleteConfirmModal with the retired native copy VERBATIM;
    // accept runs the previous window.confirm body (atomic PATCH + log row),
    // cancel is fully inert.
    const deleteDialog = () => screen.getByRole('dialog', { name: 'Delete Music Category' });
    const dialogConfirm = () => within(deleteDialog()).getByRole('button', { name: 'Yes, Delete Category' });
    const dialogCancel = () => within(deleteDialog()).getByRole('button', { name: 'Cancel' });

    it('chip × opens the role=dialog with the verbatim copy; native confirm never fires; cancel is a no-op', () => {
      const { posts } = mount({ customCategories: { 'custom-crypt': { label: 'Crypt' } } });

      fireEvent.click(screen.getByLabelText('Delete Crypt category'));

      const dialog = deleteDialog();
      expect(within(dialog).getByText('Delete the Crypt category? Its track list will be removed.')).toBeInTheDocument();
      expect(confirmSpy).not.toHaveBeenCalled();

      fireEvent.click(dialogCancel());

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByLabelText('Delete Crypt category')).toBeInTheDocument();
      expect(posts.filter(p => 'customCategories' in p)).toHaveLength(0);
      expect(mockAddEntry).not.toHaveBeenCalled();
    });

    it('removes category and tracks in one PATCH after dialog confirm', async () => {
      const { posts, server } = mount({
        overrides: { 'custom-crypt': [{ kind: 'youtube', src: 'aAAAAAAAAAA', title: 'a' }], tavern: [{ kind: 'youtube', src: 'b', title: 'b' }] },
        customCategories: { 'custom-crypt': { label: 'Crypt' } },
      });

      fireEvent.click(screen.getByLabelText('Delete Crypt category'));
      fireEvent.click(dialogConfirm());
      await waitFor(() => expect(musicState().customCategories['custom-crypt']).toBeUndefined());

      expect(confirmSpy).not.toHaveBeenCalled();
      const patch = posts[posts.length - 1];
      expect(patch.customCategories).toEqual({});
      expect(patch.overrides).toEqual({ tavern: [{ kind: 'youtube', src: 'b', title: 'b' }] });
      expect(server().overrides).toEqual({ tavern: [{ kind: 'youtube', src: 'b', title: 'b' }] });
      expect(screen.queryByTitle('Play Crypt ambience')).toBeNull();
      expect(mockAddEntry).toHaveBeenCalledWith(
        'test-campaign',
        expect.objectContaining({ type: 'music', action: 'delete_category', mood: 'custom-crypt' })
      );
    });

    it('editor "Delete category" face arms the SAME modal and deletes on confirm, closing the editor', async () => {
      const { server } = mount({
        customCategories: { 'custom-crypt': { label: 'Crypt' } },
      });
      // Empty-category shortcut: the chip click opens the editor on that mood.
      fireEvent.click(screen.getByTitle('Add Crypt tracks'));
      fireEvent.click(document.querySelector('.music-editor-actions [title="Delete Crypt category"]'));

      const dialog = deleteDialog();
      expect(within(dialog).getByText('Delete the Crypt category? Its track list will be removed.')).toBeInTheDocument();
      fireEvent.click(dialogConfirm());

      await waitFor(() => expect(musicState().customCategories['custom-crypt']).toBeUndefined());
      expect(server().customCategories).toEqual({});
      // Editor was open on the deleted mood: it closes with the delete.
      expect(screen.queryByPlaceholderText('One YouTube URL or video ID per line')).toBeNull();
      expect(mockAddEntry).toHaveBeenCalledWith(
        'test-campaign',
        expect.objectContaining({ type: 'music', action: 'delete_category', mood: 'custom-crypt' })
      );
    });

    it('deleting the ACTIVE mood stops playback and un-arms the transport first', async () => {
      const { server } = mount({
        mood: 'custom-crypt', playing: true,
        overrides: { 'custom-crypt': [{ kind: 'youtube', src: 'aAAAAAAAAAA', title: 'a' }] },
        customCategories: { 'custom-crypt': { label: 'Crypt' } },
      });

      fireEvent.click(screen.getByLabelText('Delete Crypt category'));
      fireEvent.click(dialogConfirm());
      await waitFor(() => expect(musicState().mood).toBeNull());

      expect(ambiencePlayer.stop).toHaveBeenCalled();
      // transport un-arm write precedes the config PATCH; server truth agrees
      expect(server()).toMatchObject({ mood: null, playing: false });
      expect(server().customCategories).toEqual({});
      expect(mockAddEntry).toHaveBeenCalledWith(
        'test-campaign',
        expect.objectContaining({ type: 'music', action: 'delete_category', mood: 'custom-crypt' })
      );
    });
  });

  it('editor select offers custom categories and the discard modal names them', async () => {
    mount({ customCategories: { 'custom-crypt': { label: 'Crypt' } } });

    fireEvent.click(screen.getByTitle('Edit tracks for this mood'));
    const select = screen.getByLabelText('Tracks mood');
    expect(select.querySelector('option[value="custom-crypt"]')).not.toBeNull();

    fireEvent.change(select, { target: { value: 'custom-crypt' } });
    fireEvent.change(screen.getByPlaceholderText('One YouTube URL or video ID per line'), { target: { value: 'dirty draft' } });
    fireEvent.click(screen.getByText('Cancel'));

    const dialog = screen.getByRole('dialog', { name: 'Discard Changes?' });
    expect(within(dialog).getByText('Discard changes to the Crypt track list?')).toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    // dismissed → editor stays open with the draft intact
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByPlaceholderText('One YouTube URL or video ID per line').value).toBe('dirty draft');
  });
});
