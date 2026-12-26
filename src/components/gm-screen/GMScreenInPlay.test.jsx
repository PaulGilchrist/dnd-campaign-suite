// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// "In Play" strip contract: conditions and effects surface from the runtime
// character stores and the campaign targetEffects key; spell-overlay zones
// surface from the container-passed spellZones prop; the combat block
// surfaces from the combatSummary lane (store echo AND cold-mount cache
// fallback) without ever writing back. The empty line waits for BOTH
// effect lanes to be empty.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import GMScreenInPlay from './GMScreenInPlay.jsx';
import { getStore } from '../../hooks/runtime/useRuntimeState.js';
import { setCombatSummaryCache } from '../../services/encounters/combatData.js';
import { makePartyMember, seedCharStore, clearGMScreenStores, CAMPAIGN } from './gm-test-utils.jsx';

afterEach(() => {
    clearGMScreenStores(['Aragorn']);
    // The campaign store is a module singleton across this file's tests: a
    // board key one test sets must not leak into the next (the cold-mount
    // cache-fallback leg reads the campaign store EMPTY by design).
    getStore('campaign').delete('combatSummary');
});

function renderInPlay(party, campaignEffects = [], spellZones = []) {
    return render(
        <GMScreenInPlay party={party} campaignName={CAMPAIGN} campaignEffects={campaignEffects} spellZones={spellZones} />
    );
}

// A transport-shape overlay row (what /spell-overlay GET/echo carries).
const ZONE = {
    id: 'zone-1',
    shape: 'cylinder',
    startGridX: 3,
    startGridY: 4,
    radiusFt: 20,
    color: 'rgba(255,80,60,0.07)',
    label: 'GMSieve Zone',
};

describe('GMScreenInPlay', () => {
    it('clean table: placeholder only — no phantom rows', () => {
        renderInPlay([makePartyMember()]);
        expect(screen.getByText('No zones or markers on the table.')).toBeInTheDocument();
        expect(screen.queryByText('Aragorn')).not.toBeInTheDocument();
        expect(screen.queryByText(/Combat —/)).not.toBeInTheDocument();
    });

    it('party conditions surface as labelled rows from the runtime store', () => {
        seedCharStore('Aragorn', { activeConditions: ['poisoned'] });
        renderInPlay([makePartyMember()]);
        const line = screen.getByText('Aragorn').closest('.gm-inplay-line');
        expect(line).toHaveTextContent('Poisoned');
        expect(screen.queryByText('No zones or markers on the table.')).toBeInTheDocument();
        // (the zones line stays honest: a condition is not a zone)
    });

    it('campaign target effects badge the party member they target', () => {
        renderInPlay([makePartyMember()], [
            { target: 'Aragorn', effect: 'disadvantage_next_attack', source: 'Rime' },
        ]);
        const line = screen.getByText('Aragorn').closest('.gm-inplay-line');
        expect(line).toHaveTextContent('Disadv On Next Attack Roll');
        expect(screen.queryByText('No zones or markers on the table.')).not.toBeInTheDocument();
    });

    it('effects targeting creatures outside the party list as unassigned', () => {
        renderInPlay([makePartyMember()], [
            { target: 'Goblin', effect: 'disadvantage_next_attack' },
        ]);
        const line = screen.getByText('Unassigned effects').closest('.gm-inplay-line');
        expect(line).toHaveTextContent('Disadv On Next Attack Roll');
    });

    it('targetName-only rows resolve to their party member; subjectless rows stay unassigned', () => {
        // Control set (bug-gm-inplay-unassigned-double-lists-target-name-only-rows):
        // a normalized row and a tolerated fallback-shape (targetName-only) row
        // for the same character must BOTH resolve via resolveTeTarget to the
        // per-character line only, while a row missing both fields resolves to
        // no subject and lands in "Unassigned effects".
        renderInPlay([makePartyMember()], [
            { target: 'Aragorn', effect: 'forcecage', source: 'QA-J Cage' },
            { targetName: 'Aragorn', effect: 'hp_max_reduce', source: 'QA-J Ghost3', baseMax: 143 },
            { effect: 'disadvantage_next_attack', source: 'QA-Zone' },
        ]);
        const line = screen.getByText('Aragorn').closest('.gm-inplay-line');
        expect(line).toHaveTextContent('Forcecage');
        expect(line).toHaveTextContent('HP Max Reduced');
        expect(line).not.toHaveTextContent('Disadv');
        const unassigned = screen.getByText('Unassigned effects').closest('.gm-inplay-line');
        expect(unassigned).toHaveTextContent('Disadv On Next Attack Roll');
        expect(unassigned).not.toHaveTextContent('Forcecage');
        expect(unassigned).not.toHaveTextContent('HP Max Reduced');
    });

    it('spell-overlay zones surface as a labelled badge row and lift the empty line', () => {
        renderInPlay([makePartyMember()], [], [ZONE]);
        const line = screen.getByText('Spell zones').closest('.gm-inplay-line');
        expect(line).toHaveTextContent('GMSieve Zone');
        // The empty line is gated on BOTH lanes: an overlay alone hides it.
        expect(screen.queryByText('No zones or markers on the table.')).not.toBeInTheDocument();
    });

    it('anonymous zones fall back to the map controls Shape (x,y) convention', () => {
        renderInPlay([makePartyMember()], [], [{ ...ZONE, label: undefined }]);
        expect(screen.getByText('Cylinder (3,4)')).toBeInTheDocument();
        expect(screen.queryByText('No zones or markers on the table.')).not.toBeInTheDocument();
    });

    it('combat rows render from the live combatSummary store echo', () => {
        // 'combatSummary' is a registered CAMPAIGN key (2026-12-10, PEP P7):
        // the adoption lane is the campaign store's board object, not the
        // retired ghost bucket.
        getStore('campaign').set('combatSummary', {
            round: 2,
            creatures: [
                { name: 'Aragorn', type: 'player', currentHp: 22, maxHp: 30, conditions: [] },
                { name: 'Goblin', type: 'monster', currentHp: 0, maxHp: 7, conditions: [{ key: 'prone', label: 'Prone' }] },
            ],
            activeCreatureName: 'Goblin',
        });
        seedCharStore('Aragorn', { currentHitPoints: 22 });
        renderInPlay([makePartyMember()]);
        expect(screen.getByText(/Combat — round 2/)).toBeInTheDocument();
        expect(screen.getByText('active: Goblin')).toBeInTheDocument();
        expect(screen.getByText('22 / 30')).toBeInTheDocument();
        const goblinLine = screen.getByText('Goblin').closest('.gm-inplay-line');
        expect(goblinLine).toHaveTextContent('0 / 7');
        expect(goblinLine.querySelector('.gm-combat-hp')).toHaveClass('gm-hp-down');
        expect(goblinLine).toHaveTextContent('Prone');
    });

    it('player combat rows ignore the board placeholder and mirror the sheet', () => {
        // A join-stamped player board row carries 1/1 until the sheet syncs;
        // the In Play block must show the runtime HP, not the placeholder.
        getStore('campaign').set('combatSummary', {
            creatures: [
                { name: 'Aragorn', type: 'player', currentHp: 1, maxHp: 1, conditions: [] },
            ],
        });
        seedCharStore('Aragorn', { currentHitPoints: 18 });
        renderInPlay([makePartyMember()]);
        const line = screen.getByText('Aragorn').closest('.gm-inplay-line');
        expect(line).toHaveTextContent('18 / 30');
        expect(line).not.toHaveTextContent('1 / 1');
    });

    it('combat rows fall back to the combatData cache on a cold mount', () => {
        setCombatSummaryCache({ round: 1, creatures: [{ name: 'Orc', type: 'monster', currentHp: 7, maxHp: 15, conditions: [] }] }, CAMPAIGN);
        renderInPlay([makePartyMember()]);
        expect(screen.getByText(/Combat — round 1/)).toBeInTheDocument();
        expect(screen.getByText('Orc')).toBeInTheDocument();
        expect(screen.getByText('7 / 15')).toBeInTheDocument();
    });
});
