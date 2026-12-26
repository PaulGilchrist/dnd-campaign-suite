// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Sheet-header authoring button FACES per origin (regression:
// bug-visitor-edit-wizard-unguarded-character-file-put — the group once
// rendered every authoring door to a LAN visitor, pre-server-gate). Owner
// ruling 2026-12-07 (mirrors the sidebar Add-Character door): Edit (the
// wizard) and Upload render on EVERY device — the player's daily lanes, and
// the PUT/POST save routes answer every origin. Delete is the ONE authoring
// action the GM keeps: canDeleteCharacter({isLocalhost}) over CharSummary's
// hostname read, and BOTH loopback spellings must count or the GM locks
// himself out. Download and the rest buttons stay everywhere — read-side and
// runtime lanes, not authoring.
//
// Coverage ownership: the capability functions' unit law lives in
// src/services/ui/characterPermissions.test.js; Upload/Download button
// classes in CharSummary.kit-classes.test.jsx; the Delete click→confirm→
// onDeleteCharacter contract in CharSummary-Display.test.jsx (DeleteConfirm
// delegates faces here). This lane owns the origin faces plus the
// Edit/Upload/Download handler identity, which no sibling covers.
//
// Harness: the family's minimal mock block (same as
// CharSummary-DeleteConfirm.test.jsx — sufficient to mount CharSummary with
// no network/store), with window.location.hostname flipped per face.
import { render, fireEvent, screen } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import CharSummary from './CharSummary.jsx';
import { mockPlayerStats, mockCampaignName } from './CharSummary.test-mocks.test.jsx';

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
    useRuntimeValue: vi.fn(() => null),
    getRuntimeValue: vi.fn(() => null),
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

const ORIGINAL_LOCATION = window.location;

function setHostname(hostname) {
    Object.defineProperty(window, 'location', {
        value: { ...ORIGINAL_LOCATION, hostname },
        writable: true,
        configurable: true,
    });
}

function renderSummary() {
    const props = {
        playerStats: mockPlayerStats,
        campaignName: mockCampaignName,
        exhaustionLevel: 0,
        characters: [mockPlayerStats],
        onDeleteCharacter: vi.fn(),
        onEditCharacter: vi.fn(),
        onUploadClick: vi.fn(),
        onSaveClick: vi.fn(),
    };
    render(<CharSummary {...props} />);
    return props;
}

afterEach(() => {
    Object.defineProperty(window, 'location', {
        value: ORIGINAL_LOCATION,
        writable: true,
        configurable: true,
    });
});

describe('CharSummary header buttons — origin faces (players author, the GM deletes)', () => {
    const EDIT_LABEL = `Edit "${mockPlayerStats.name}"`;
    const DELETE_LABEL = `Delete "${mockPlayerStats.name}"`;

    // Both loopback spellings must open the GM face: dropping either half of
    // the `localhost || 127.0.0.1` pair would lock the GM out of authoring.
    it.each(['localhost', '127.0.0.1'])('GM origin (%s): full authoring group renders (Edit/Delete/Upload + Download)', (hostname) => {
        setHostname(hostname);
        renderSummary();
        expect(screen.getByRole('button', { name: EDIT_LABEL })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: DELETE_LABEL })).toBeInTheDocument();
        // Upload/Download carry no aria-label — their names come from the
        // button text (the exact title copies are pinned by kit-classes).
        expect(screen.getByRole('button', { name: 'Upload' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument();
    });

    it('player origin (LAN IP): Edit and Upload doors render, Delete stays GM-only, read/runtime lanes stay', () => {
        setHostname('192.168.0.44');
        renderSummary();

        expect(screen.getByRole('button', { name: EDIT_LABEL })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Upload' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: DELETE_LABEL })).not.toBeInTheDocument();
        // Read-side affordance stays for every client: exporting the
        // already-open read view is harmless (GET is open to all).
        expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument();
        // The rest buttons ride the runtime store, not the authoring lanes.
        expect(screen.getByTestId('long-rest-btn')).toBeInTheDocument();
        expect(screen.getByTitle(/Short Rest/)).toBeInTheDocument();
    });

    it('each authoring button fires its OWN handler (Delete wiring is owned by the Display lane)', () => {
        setHostname('localhost');
        const props = renderSummary();

        fireEvent.click(screen.getByRole('button', { name: EDIT_LABEL }));
        expect(props.onEditCharacter).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
        expect(props.onUploadClick).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: 'Download' }));
        expect(props.onSaveClick).toHaveBeenCalledTimes(1);
    });
});