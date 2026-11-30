// @maintained-by-ai
// W13=A (owner ruling 2026-11-30) — the shared refusal-row writer behind the
// fleet-wide player-facing refusal pattern. Pins the exemplar byte shape (maze_
// refused / material_refused family in useSpellMetamagicGates.js): type
// 'automation', automationType '<feature-slug>_refused', machine reason token,
// human description ending "Nothing spent.", timestamp — and the
// console.error-only failure path (a failed refusal row NEVER throws into the
// refusal itself, and never adds a timer).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { addEntry } from '../../ui/logService.js';
import { featureSlug, logFeatureRefusal } from './refusalLog.js';

beforeEach(() => {
    vi.clearAllMocks();
});

describe('featureSlug', () => {
    it('lowercases, drops apostrophes, collapses punctuation to single underscores', () => {
        expect(featureSlug("Nature's Sanctuary")).toBe('natures_sanctuary');
        expect(featureSlug('Channel Divinity: Vow of Enmity')).toBe('channel_divinity_vow_of_enmity');
        expect(featureSlug('Radiance of the Dawn')).toBe('radiance_of_the_dawn');
    });

    it('falls back like the noTargetRefusal slug twin', () => {
        expect(featureSlug(undefined)).toBe('action');
        expect(featureSlug('!!!')).toBe('action');
    });
});

describe('logFeatureRefusal', () => {
    let nowSpy;
    beforeEach(() => {
        nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1700000000000);
    });
    afterEach(() => nowSpy.mockRestore());

    it('writes the exemplar automation-row shape with a human description ending "Nothing spent."', async () => {
        await logFeatureRefusal('test-campaign', {
            featureName: 'Sacred Weapon',
            characterName: 'Thorin',
            reason: 'no_channel_divinity_charges',
            why: 'no Channel Divinity charges remaining.',
        });

        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'automation',
            automationType: 'sacred_weapon_refused',
            reason: 'no_channel_divinity_charges',
            characterName: 'Thorin',
            abilityName: 'Sacred Weapon',
            description: 'Sacred Weapon refused: no Channel Divinity charges remaining. Nothing spent.',
            timestamp: 1700000000000,
        });
    });

    it('a rejected addEntry lands in console.error only — the call never rejects and never timers', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        addEntry.mockRejectedValueOnce(new Error('offline'));

        await expect(logFeatureRefusal('test-campaign', {
            featureName: 'Holy Nimbus',
            characterName: 'Thorin',
            reason: 'no_channel_divinity_charges',
            why: 'no Channel Divinity charges remaining.',
        })).resolves.toBeUndefined();

        expect(errSpy).toHaveBeenCalledWith('[refusalLog:holy_nimbus_refused]', expect.any(Error));
        errSpy.mockRestore();
    });
});
