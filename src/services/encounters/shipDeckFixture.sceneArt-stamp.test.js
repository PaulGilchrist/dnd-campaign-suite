import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { shipSceneArt, isShipDeckCellAt, SHIP_DECK_GRID } from './shipDeckLayout.js';

// Regression for bug-shipdeck-fixture-stale-sceneart-box: the saved "Ship Deck
// Encounter Map" fixture stores a HAND-WRITTEN sceneArt box that went stale
// when the hull was lengthened (width 41 vs the current shipSceneArt(50)
// width 47). sceneArt is a FULLY DERIVED value — a pure function of gridSize
// plus the fixed art constants — and BOTH producers stamp it via
// shipSceneArt(gridSize) (the outdoorEncounterGenerator.js hex-spawn lane and
// placeShipDeckMonsters). The stale stored box made the zone predicate
// misclassify the fixture's own Pirate Captain (8,25 — a boarder, no swim
// speed) as WATER (3D token at y=0 instead of deck height) and drew the
// 47:15 ship sprite into a 41-cell box (squashed, misaligned with the zone
// grid). This pin locks the stored fixture to the single source of truth and
// the documented deck/water intent of every placed token.
describe('ship-deck encounter fixture — sceneArt stamp', () => {
    const doc = JSON.parse(
        readFileSync('public/campaigns/test-campaign/maps/ship-deck-encounter-map.json', 'utf8'),
    );

    it('stores the sceneArt box shipSceneArt(gridSize) computes (never a hand-written copy)', () => {
        expect(doc.sceneKind).toBe('shipDeck');
        expect(doc.gridSize).toBe(SHIP_DECK_GRID);
        expect(doc.sceneArt).toEqual(shipSceneArt(doc.gridSize));
    });

    it('zones the Pirate Captain (8,25) — a boarder — as DECK under the stored box', () => {
        // The exact token the stale box flipped to WATER: the fixture's
        // Coverage row documents him "on deck" and the bestiary gives the
        // Pirate Captain no swim speed, so he boards.
        expect(isShipDeckCellAt(8, 25, doc.sceneArt)).toBe(true);
    });

    it('zones every placed token to its intended zone (boarders deck, swimmers water)', () => {
        const boarders = ['Ogre', 'Pirate Captain'];
        const swimmers = ['Kraken', 'Giant Shark'];
        for (const item of doc.placedItems) {
            const onDeck = isShipDeckCellAt(item.gridX, item.gridY, doc.sceneArt);
            if (boarders.includes(item.name)) expect(onDeck, item.name).toBe(true);
            if (swimmers.includes(item.name)) expect(onDeck, item.name).toBe(false);
        }
        // The player rows ride the deck too.
        for (const p of doc.players) {
            expect(isShipDeckCellAt(p.gridX, p.gridY, doc.sceneArt), p.name).toBe(true);
        }
    });
});