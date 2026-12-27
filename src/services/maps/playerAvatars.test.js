// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:30:51
// computePlayerAvatars contract (extracted from Map3D.jsx verbatim when the
// settlement board gained its own 3D view — settlement-maps Phase 5): a
// players[] row carries {id,name} and nothing else, so the portrait joins
// from the campaign roster by NAME and resolves to a TextureLoader-fetchable
// URL. Rows without a roster match (or without an imagePath) get NO entry —
// the scene then renders the plain disc + label (never a crash, never a
// 404 fetch).
import { describe, it, expect } from 'vitest';
import { computePlayerAvatars } from './playerAvatars.js';

const PLAYERS = [
    { id: 'p1', name: 'AasimarTest', gridX: 1, gridY: 1 },
    { id: 'p2', name: 'FeyRanger', gridX: 2, gridY: 2 },
    { id: 'p3', name: 'Nobody', gridX: 3, gridY: 3 },
    { id: 'p4', name: 'Rogue', gridX: 4, gridY: 4 },
];

const CHARACTERS = [
    { name: 'AasimarTest', imagePath: 'characters/aasimar.png' },
    { name: 'FeyRanger', imagePath: 'https://cdn.example.com/fey.png' },
    { name: 'Rogue' }, // roster match but no imagePath
];

describe('computePlayerAvatars', () => {
    it('resolves campaign-relative imagePaths under the campaign lane', () => {
        const avatars = computePlayerAvatars(PLAYERS, CHARACTERS, 'test-campaign');
        expect(avatars.p1).toBe('campaigns/test-campaign/characters/aasimar.png');
    });

    it('passes absolute http imagePaths through untouched', () => {
        const avatars = computePlayerAvatars(PLAYERS, CHARACTERS, 'test-campaign');
        expect(avatars.p2).toBe('https://cdn.example.com/fey.png');
    });

    it('roster-less rows (or image-less characters) get NO entry — the plain-disc lane', () => {
        const avatars = computePlayerAvatars(PLAYERS, CHARACTERS, 'test-campaign');
        expect(avatars.p3).toBeUndefined(); // no roster match
        expect(avatars.p4).toBeUndefined(); // roster match, no imagePath
        expect(Object.keys(avatars)).toHaveLength(2);
    });

    it('defensive reads: null/empty inputs never crash', () => {
        expect(computePlayerAvatars(null, null, 'c')).toEqual({});
        expect(computePlayerAvatars([], [], 'c')).toEqual({});
    });
});
