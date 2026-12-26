// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
//
// fix#36 CROSS-LAYER lane: character delete must raise EXACTLY ONE dialog per
// click. The bug this lane was built for: the CharSummary.jsx leaf and
// useCharacterManagement.handleDeleteCharacter stacked two confirms per
// single click. It mounts the genuine CharSummary AND the genuine hook
// through the same wrapper shape App.jsx uses (async try/catch dispatcher
// that alerts the service message verbatim — no confirm at the wrapper),
// with only the HTTP boundary (campaignService) stubbed.
//
// Family coverage ownership (do not duplicate here):
//   - Leaf accept/cancel contract with a MOCKED onDeleteCharacter (confirm
//     gates the callback; named message) → CharSummary-Display.test.jsx.
//   - Hook-side dispatch semantics (no confirm consulted, roster removal,
//     activeCharacter switch/clear) → src/hooks/management/useCharacterManagement.test.js.
//   - Button faces / aria (GM-only Delete, named aria-label) →
//     CharSummary.VisitorButtonFace.test.jsx + CharSummary.kit-classes.test.jsx.
//   - THIS lane owns the e2e count contract: one click ⇒ exactly one
//     window.confirm carrying the leaf's named-confirm bytes (the
//     anti-stacking pin), then one dispatch with the case-preserved file
//     name, no alert on success, and the real hook's roster state update.
//     The cancel path is intentionally NOT re-proven here: the leaf gate
//     (Display lane) and the hook's confirm-blindness (hook test) each pin
//     their side, and a resurrected hook-layer dialog can never fire after
//     a cancelled leaf confirm anyway.

import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom';
import CharSummary from './CharSummary.jsx';
import useCharacterManagement from '../../../hooks/management/useCharacterManagement.js';
import * as campaignService from '../../../services/campaign/campaignService.js';
import { mockPlayerStats, mockCampaignName } from './CharSummary.test-mocks.test.jsx';

// --- CharSummary render surface: same minimal mock block as the Display
// lane (proven sufficient to mount CharSummary without network/store). ---
vi.mock('./CharGold.jsx', () => ({ default: () => <div data-testid="char-gold">Gold</div> }));
vi.mock('./CharHitPoints.jsx', () => ({ default: () => <div data-testid="char-hp">HP</div> }));
vi.mock('./CharClassFeatures.jsx', () => ({ default: () => <div data-testid="char-class-features">Class Features</div> }));
vi.mock('../char-feats/CharFeats.jsx', () => ({ default: () => <div data-testid="char-feats">Feats</div> }));
vi.mock('../../common/AvatarModal.jsx', () => ({ default: () => null }));
vi.mock('../LongRestButton.jsx', () => ({ default: () => <div data-testid="long-rest-btn">Long Rest</div> }));
vi.mock('../ShortRestModal.jsx', () => ({ default: () => <div data-testid="short-rest-modal">Short Rest Modal</div> }));
vi.mock('./CharConditions.jsx', () => ({ default: () => <div data-testid="char-conditions">Conditions</div> }));

vi.mock('../../../hooks/runtime/useTrackedResource.js', () => ({
    default: vi.fn(({ maxGetter }) => ({ current: maxGetter(), update: vi.fn() })),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    useRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    getStore: vi.fn(() => new Map()),
}));

vi.mock('../../../hooks/runtime/useSyncedState.js', () => ({
    useSyncedState: vi.fn((_name, _key, defaultValue) => [defaultValue, vi.fn()]),
}));

vi.mock('../../../hooks/combat/useActionPopup.js', () => ({
    showBackgroundPopup: vi.fn(),
}));

vi.mock('../../../hooks/combat/useLoggedDiceRoll.js', () => ({
    default: vi.fn(() => ({ popupHtml: null, setPopupHtml: vi.fn(), rollInitiative: vi.fn() })),
}));

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
    getActiveBuffs: vi.fn(() => []),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

vi.mock('../../../services/automation/common/buffToggle.js', () => ({
    isBuffActive: vi.fn(() => false),
}));

vi.mock('../../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(() => 0),
}));

vi.mock('../../../services/automation/handlers/buffs/auraOfLifeHandler.js', () => ({
    isAuraOfLifeActive: vi.fn(() => false),
    handle: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: vi.fn(() => false),
    handle: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/buffs/deathWardHandler.js', () => ({
    isDeathWardActive: vi.fn(() => false),
    handle: vi.fn(),
}));

vi.mock('../../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: (name) => ({ baseName: name }),
}));

// HTTP boundary only — the hook itself stays REAL so the dispatch behind the
// single confirmed dialog is the genuine code path.
vi.mock('../../../services/campaign/campaignService.js', () => ({
    deleteCharacter: vi.fn(async () => {}),
}));

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

// ---------------------------------------------------------------------------
// Harness: mirrors the App.jsx wiring by NAME (line numbers drift) —
//   useCharacterManagement(campaignName) → async wrapper:
//     try { await raw(name) } catch { alert(error.message) }
//     (the service owns the console.error AND the "Failed to delete
//     character: " prefix; the wrapper surfaces the message verbatim)
//   → onDeleteCharacter prop → CharSheet → CharSummary leaf (confirms first;
//   its only production caller chain, so no unconfirmed dispatch path exists)
// ---------------------------------------------------------------------------
const _mgmt = { current: null };

function DeleteWiringHarness({ campaignName }) {
    const mgmt = useCharacterManagement(campaignName);
    _mgmt.current = mgmt;

    // App.jsx wrapper — verbatim shape (no confirm here, no prefixing:
    // the service Error already carries "Failed to delete character: ").
    const handleDeleteCharacter = async (characterName) => {
        try {
            await mgmt.handleDeleteCharacter(characterName);
        } catch (error) {
            alert(error.message);
        }
    };

    return (
        <CharSummary
            playerStats={mockPlayerStats}
            campaignName={campaignName}
            exhaustionLevel={0}
            characters={[mockPlayerStats]}
            onDeleteCharacter={handleDeleteCharacter}
        />
    );
}

// Named-confirm copy (2026-10-28-P): house NAMED pattern per Notes/NPCs/
// Factions/Sessions canon — the target is named; irreversibility clause
// retained from the campaign-delete sibling. The RETIRED hook-layer second
// dialog used a generic "Are you sure you want to delete '<name>'? This
// cannot be undone." message — it must never reappear; the count pin below
// is what catches it.
const LEAF_MESSAGE = `Delete character "${mockPlayerStats.name}"? This action is irreversible.`;

async function renderHarness() {
    await act(async () => {
        render(<DeleteWiringHarness campaignName={mockCampaignName} />);
    });
    act(() => {
        _mgmt.current.setCharacters([{ name: mockPlayerStats.name }, { name: 'Sam' }]);
    });
}

describe('CharSummary delete confirm — real component + real hook (fix#36 queue)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        campaignService.deleteCharacter.mockImplementation(async () => {});
        window.confirm = vi.fn(() => true);
        window.alert = vi.fn();
    });

    afterEach(() => {
        delete window.confirm;
        delete window.alert;
    });

    it('single click raises exactly ONE dialog — the leaf named confirm — and dispatches once', async () => {
        await renderHarness();

        fireEvent.click(screen.getByRole('button', { name: `Delete "${mockPlayerStats.name}"` }));

        // The anti-stacking pin (fix#36): exactly one dialog, carrying the
        // leaf's exact named-confirm bytes. A resurrected hook-layer confirm
        // would push the count to 2 and fail this assertion.
        expect(window.confirm).toHaveBeenCalledTimes(1);
        expect(window.confirm).toHaveBeenCalledWith(LEAF_MESSAGE);
        // Named-confirm canon: the prompt must never confirm the deletion of
        // a roster sibling — 'Sam' sits in the roster below the viewed
        // character and must not be who this click names.
        expect(window.confirm.mock.calls[0][0]).not.toContain('Sam');

        await waitFor(() => {
            expect(campaignService.deleteCharacter).toHaveBeenCalledTimes(1);
        });
        // 'Thorin' → case-preserved 'Thorin.json' (canonical create recipe). The
        // old lowercased 'thorin.json' guess caused bug-character-delete-sanitizer-mismatch.
        expect(campaignService.deleteCharacter).toHaveBeenCalledWith(mockCampaignName, 'Thorin.json');
        expect(window.alert).not.toHaveBeenCalled();

        // The REAL hook's roster state must drop the deleted character.
        await waitFor(() => {
            expect(_mgmt.current.characters.map(c => c.name)).toEqual(['Sam']);
        });
    });
});