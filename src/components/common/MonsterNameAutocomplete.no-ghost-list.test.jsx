// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lock for bug-eb-autocomplete-ghost-blocks-initiative-clicks:
// the dropdown used to auto-open from mount-time query seeds (Initiative cards
// carry the creature's name; Join Encounter auto-navigates there), draping a
// ghost `.monster-autocomplete-list` over card controls (e.g.
// input[aria-label="Bandit max HP"]) and swallowing the GM's clicks. Law: only
// live user-typing intent may open the list; an external value echo closes it;
// outside-click and suggestion-pick kill the intent for good (a later remount
// must not resurrect it). Blur-close and pick-commit are pinned in
// MonsterNameAutocomplete.test.jsx — not duplicated here.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import MonsterNameAutocomplete from './MonsterNameAutocomplete.jsx';

const MONSTERS = [
    { index: 'bandit', name: 'Bandit' },
    { index: 'bandit-captain', name: 'Bandit Captain' },
    { index: 'bandit-crime-lord', name: 'Bandit Crime Lord' },
    { index: 'bandit-deceiver', name: 'Bandit Deceiver' },
    { index: 'orc', name: 'Orc' },
];

const { mockLoadMonsters } = vi.hoisted(() => ({ mockLoadMonsters: vi.fn() }));

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadMonsters: mockLoadMonsters,
}));

// Must match the suggestion-open debounce in the component (benign UI timer).
const DEBOUNCE_MS = 150;

// The four Bandit-prefixed bestiary rows — the expected list for a "Band" query.
const BAND_MATCHES = ['Bandit', 'Bandit Captain', 'Bandit Crime Lord', 'Bandit Deceiver'];

async function renderAutocomplete(props = {}) {
    let utils;
    await act(async () => {
        utils = render(<MonsterNameAutocomplete value="" {...props} />);
    });
    return utils;
}

function getInput() {
    return screen.getByRole('textbox');
}

function suggestionNames() {
    const list = document.querySelector('.monster-autocomplete-list');
    return list ? [...list.children].map(li => li.textContent.trim()) : null;
}

/** Flushes the suggestion debounce deterministically. */
function flushDebounce() {
    act(() => {
        vi.advanceTimersByTime(DEBOUNCE_MS);
    });
}

describe('MonsterNameAutocomplete ghost-list regression', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        mockLoadMonsters.mockReset();
        mockLoadMonsters.mockResolvedValue(MONSTERS);
        HTMLElement.prototype.scrollIntoView = vi.fn();
    });

    afterEach(() => {
        delete HTMLElement.prototype.scrollIntoView;
        vi.useRealTimers();
    });

    it('does not open the list when mounted pre-filled (initiative join-card lane)', async () => {
        // Repro: EB Join auto-navigates to Initiative with the new Bandit card
        // pre-filled with "Bandit" — the debounce used to auto-open a ghost
        // list over the card's HP inputs.
        await renderAutocomplete({ value: 'Bandit' });
        expect(getInput()).toHaveValue('Bandit');
        expect(suggestionNames()).toBeNull();
        flushDebounce();
        expect(suggestionNames()).toBeNull();
    });

    it('closes an open list on an external value echo and keeps it closed (SSE rename lane)', async () => {
        const { rerender } = await renderAutocomplete();
        getInput().focus();
        fireEvent.change(getInput(), { target: { value: 'band' } });
        flushDebounce();
        expect(suggestionNames()).not.toBeNull();
        // A rename echo from elsewhere lands while the dropdown is open: the
        // value prop changes under the list.
        await act(async () => {
            rerender(<MonsterNameAutocomplete value="Bandit Captain" />);
        });
        expect(suggestionNames()).toBeNull();
        flushDebounce();
        expect(getInput()).toHaveValue('Bandit Captain');
        expect(suggestionNames()).toBeNull();
        fireEvent.blur(getInput()); // honest exit: no live intent for the next test
    });

    it('re-opens the list when a rename echo remounts the card (+NPC rename lane)', async () => {
        // Initiative cards are keyed `${name}-${tick}`: every rename keystroke
        // POSTs and the SSE echo REMOUNTS this component. The typed intent must
        // survive that remount (the +NPC flow, "rename it to a monster name…",
        // keeps its suggestions until dismissed — §312 lane).
        const utils = await renderAutocomplete({ value: '' });
        getInput().focus(); // a real rename starts with a click into the field
        fireEvent.change(getInput(), { target: { value: 'Band' } });
        flushDebounce();
        expect(suggestionNames()).toEqual(BAND_MATCHES);
        await act(async () => {
            utils.unmount();
            render(<MonsterNameAutocomplete value="Band" />);
        });
        // The remount continues the intent: it re-claims the caret (which the
        // debounce's focus check requires) and re-opens the list.
        expect(getInput()).toHaveFocus();
        flushDebounce();
        expect(suggestionNames()).toEqual(BAND_MATCHES);
        fireEvent.blur(getInput()); // honest exit: intent must not leak into the next test
    });

    it('closes on mouse-down outside the component and kills the intent for good', async () => {
        const utils = await renderAutocomplete();
        getInput().focus();
        fireEvent.change(getInput(), { target: { value: 'band' } });
        flushDebounce();
        expect(suggestionNames()).not.toBeNull();
        fireEvent.mouseDown(document.body);
        expect(suggestionNames()).toBeNull();
        // The kill must outlive the instance: a re-key remount carrying the
        // same query must NOT see live typing intent.
        await act(async () => {
            utils.unmount();
            render(<MonsterNameAutocomplete value="band" />);
        });
        flushDebounce();
        expect(suggestionNames()).toBeNull();
    });

    it('stays dead after a pick: an exact-name selection never ghosts a remounted card', async () => {
        // The commit lane: pick "Bandit", the parent stores it, and the card
        // re-keys with value="Bandit". The pick must kill the typing intent for
        // good — otherwise the remount sees fresh intent and drapes the ghost
        // list over the fresh card (the original bug, one step further).
        const utils = await renderAutocomplete();
        getInput().focus();
        fireEvent.change(getInput(), { target: { value: 'Bandit' } });
        flushDebounce();
        expect(suggestionNames()).not.toBeNull();
        fireEvent.mouseDown(screen.getByText('Bandit'));
        expect(getInput()).toHaveValue('Bandit');
        await act(async () => {
            utils.unmount();
            render(<MonsterNameAutocomplete value="Bandit" />);
        });
        flushDebounce();
        expect(getInput()).toHaveValue('Bandit');
        expect(suggestionNames()).toBeNull();
    });
});
