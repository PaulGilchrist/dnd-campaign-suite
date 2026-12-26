// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-20
// 2026-11-15 uses-key convention convergence: getRuntimeUsesKey is the ONE exported
// derivation for persisted uses-latch keys (camelCase stem + 'Uses'). The table below
// pins each casing rule once (multi-word camel, single-word lowercase, whitespace
// collapse, apostrophe stripping); the disk cross-check re-derives every data-declared
// *Uses resourceKey in public/data/2024/classes.json so derivation and disk law can
// never drift casing again (the all-lowercase Relentless Rage stem vs the camelCase
// rageOfTheGodsUses declared-key family was the split this closed).
// 2026-12-20 B3-7 (owner ruling): the collector walks ARRAY-shaped automations —
// Starry Form's automation is an array (the data's only one), so the object-only
// check made its row invisible to this law; that blind spot is how the dead
// starry.js `|| 'starryFormUses'` fallback byte survived. Starry Form joins the
// shared-pool exemption (owner ruling: it deliberately spends the canonical
// wildShapeUses pool, exactly like Evergreen Wild Shape / Land's Aid).
import { describe, it, expect } from 'vitest';
import { getRuntimeUsesKey } from './usesKey.js';
import classes2024 from '../../../public/data/2024/classes.json';

describe('getRuntimeUsesKey — casing rules', () => {
    const table = [
        // Multi-word features become camelCase.
        ['Second Wind', 'secondWindUses'],
        // Single-word features stay all-lowercase (first letter lowered only).
        ['Stonecunning', 'stonecunningUses'],
        // Surrounding/interior whitespace collapses.
        ['  Flurry  ', 'flurryUses'],
        // Apostrophes are stripped — straight (classes.json "Nature's Veil") and
        // curly (giant-ancestry option keys "Cloud\u2019s Jaunt" pre-dated the helper).
        ['Nature\'s Veil', 'naturesVeilUses'],
        ['Cloud\u2019s Jaunt', 'cloudsJauntUses'],
        // Contract pin: shared-pool aliases (Evergreen Wild Shape, Land's Aid) reuse
        // this canonical latch key, which is not itself declared on disk.
        ['Wild Shape', 'wildShapeUses'],
    ];
    it.each(table)('%s -> %s', (featureName, expectedKey) => {
        expect(getRuntimeUsesKey(featureName)).toBe(expectedKey);
    });

    it('throws TypeError on non-string input', () => {
        expect(() => getRuntimeUsesKey(null)).toThrow(TypeError);
        expect(() => getRuntimeUsesKey(undefined)).toThrow(TypeError);
    });
});

describe('getRuntimeUsesKey — cross-check vs data-declared resourceKey (classes.json 2024)', () => {
    // Shared-pool aliases deliberately reuse ANOTHER feature's latch key and are
    // exempt: they point at the canonical Wild Shape pool on purpose. Starry Form
    // (B3-7, owner ruling 2026-12-20) joins the set in the SAME change that taught
    // the collector array automations: its disk row declares 'wildShapeUses'
    // (fixpass#711 ruling — "the code is rules-correct per the row's own prose:
    // expend a use of your Wild Shape feature"), so name derivation can never
    // equal it. The exemption is the law's existing category for pool-sharing
    // features — NOT a weakening: the row is now VISIBLE to the law (pin below),
    // and removing it from this set fails the law test loudly with the exact
    // divergence instead of hiding it.
    const SHARED_POOL_ALIASES = new Set(['Evergreen Wild Shape', 'Land\'s Aid', 'Starry Form']);

    /** Collect every {name, resourceKey} pair in the 2024 class data.
     *  B3-7 (owner ruling 2026-12-20): ARRAY-shaped automations are walked —
     *  each element that declares a string resourceKey pairs with the
     *  enclosing feature's name. The old check read node.automation.resourceKey
     *  as a single object field, so Starry Form (automation: [ ... ] — the
     *  data's ONLY array automation) was invisible to the law; that blind spot
     *  is how the dead starry.js fallback byte survived. */
    function collectDeclaredPairs(node, pairs) {
        if (Array.isArray(node)) {
            node.forEach(item => collectDeclaredPairs(item, pairs));
        } else if (node && typeof node === 'object') {
            if (typeof node.name === 'string' && node.automation) {
                const automations = Array.isArray(node.automation) ? node.automation : [node.automation];
                for (const auto of automations) {
                    if (auto && typeof auto.resourceKey === 'string') {
                        pairs.push({ name: node.name, resourceKey: auto.resourceKey });
                    }
                }
            }
            Object.values(node).forEach(child => collectDeclaredPairs(child, pairs));
        }
        return pairs;
    }

    const usesPairs = collectDeclaredPairs(classes2024, [])
        .filter(p => p.resourceKey.endsWith('Uses') && !SHARED_POOL_ALIASES.has(p.name));

    it('scan finds the family features (guard against a vacuous cross-check)', () => {
        const names = new Set(usesPairs.map(p => p.name));
        const expected = ['Zealous Presence', 'Rage of the Gods', 'Second Wind',
            'Nature\'s Veil', 'Tireless', 'Intimidating Presence'];
        expect(expected.filter(name => !names.has(name))).toEqual([]);
    });

    it('collector sees ARRAY-shaped automations — the Starry Form row (B3-7 blind-spot pin)', () => {
        // Pre-B3-7 the collector read node.automation.resourceKey as a single
        // object field; Starry Form's automation is an ARRAY, so its row never
        // entered the law (how the dead starry.js fallback byte survived).
        // Pin: the raw scan sees the row, keyed to the feature's name.
        const rawPairs = collectDeclaredPairs(classes2024, []);
        expect(rawPairs).toContainEqual({ name: 'Starry Form', resourceKey: 'wildShapeUses' });
    });

    it('derived key === declared resourceKey for every *Uses resourceKey on disk', () => {
        const mismatches = usesPairs
            .filter(p => getRuntimeUsesKey(p.name) !== p.resourceKey)
            .map(p => `${p.name} -> derived ${getRuntimeUsesKey(p.name)} vs declared ${p.resourceKey}`);
        expect(mismatches).toEqual([]);
    });
});
