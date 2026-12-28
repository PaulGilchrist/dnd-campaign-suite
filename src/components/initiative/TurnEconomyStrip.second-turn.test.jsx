// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:41:06
import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { getStore } from '../../hooks/runtime/useRuntimeState.js';
import TurnEconomyStrip from './TurnEconomyStrip.jsx';

// Regression pin — FY 2026-11-09 filed bug (turn-economy-strip-synthetic-name-
// no-holder-remap): while a Thief's-Reflexes (Second Turn) twin is the ACTIVE
// creature, its card strip and the Initiative header strip read the economy
// under the SYNTHETIC name and rendered a stale fresh face all turn, even
// though every charge writer and the gate key turnState on the HOLDER
// (economyNameFor law, navigationHandlers.js — mirrors c076dfdf1/4dc24883b).
//
// Owned here: the strip's economyName read-remap — the twin row reads ONLY the
// holder's bucket (a charged holder mirrors onto the twin row; a phantom
// synthetic-keyed charge never leaks in), and the normal-row production shape
// (both callers pass economyName === creatureName) stays byte-unchanged.
// NOT owned (cited, covered elsewhere):
//   normal rows WITHOUT economyName (the || fallback) → TurnEconomyStrip.test.jsx oracle matrix
//   seam resolution of the name itself → navigationHandlers.second-turn.test.js
//   mount wiring (which name reaches the strip) → CreatureCard / Initiative lanes
//   full render contract/gate matrix → TurnEconomyStrip.test.jsx
//   GM-movement advisory lane → TurnEconomyStrip.gm-advisory.test.jsx

const HOLDER = 'EvasiveFighter';
const ST_ROW = 'EvasiveFighter (Second Turn)';

// Live-witness charge (the filed face): holder key actionsUsed 1 / movement 15.
// Uncharged legs are omitted on purpose — turnState.js normalization shows them
// fresh, which the expected bytes below pin.
const HOLDER_CHARGED = { [HOLDER]: { actionsUsed: 1, movementUsedFeet: 15 } };

// Phantom: a synthetic-keyed charge that must never feed the twin strip.
const SYNTHETIC_CHARGED = { [ST_ROW]: { actionsUsed: 1, movementUsedFeet: 15 } };

beforeEach(() => {
    const store = getStore('campaign');
    store.clear();
    store.set('enforcement', { mode: 'on' });
});

function badgeTexts() {
    return screen.getAllByTestId('creature-badge').map(el => el.textContent.trim());
}

describe('TurnEconomyStrip — (Second Turn) holder remap', () => {
    it.each`
        turnState           | expected                                                    | reason
        ${HOLDER_CHARGED}   | ${['Action used', 'Bonus', 'Reaction', '15/30 ft']}         | ${'the charged holder bucket mirrors onto the twin row (the filed stale-fresh face)'}
        ${SYNTHETIC_CHARGED}| ${['Action', 'Bonus', 'Reaction', '0/30 ft']}               | ${'a phantom synthetic-keyed charge never leaks into the twin strip'}
    `('twin row reads only the holder bucket, display keeps the twin name — $reason', ({ turnState, expected }) => {
        getStore('campaign').set('turnState', turnState);
        render(<TurnEconomyStrip creatureName={ST_ROW} economyName={HOLDER} speedFeet={30} />);
        expect(badgeTexts()).toEqual(expected);
        // Display name keeps twin provenance (the strip is a per-row readout).
        expect(screen.getByText(ST_ROW)).toBeInTheDocument();
    });

    it('normal rows (economyName === creatureName — the shape both production callers pass) are byte-unchanged', () => {
        getStore('campaign').set('turnState', HOLDER_CHARGED);
        render(<TurnEconomyStrip creatureName={HOLDER} economyName={HOLDER} speedFeet={30} />);
        expect(badgeTexts()).toEqual(['Action used', 'Bonus', 'Reaction', '15/30 ft']);
    });
});