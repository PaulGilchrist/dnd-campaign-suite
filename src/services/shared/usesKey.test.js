// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:56:12
// getRuntimeUsesKey is the ONE exported derivation for persisted uses-latch keys
// (camelCase stem + 'Uses') — 2026-11-15 convention convergence: the all-lowercase
// Relentless Rage stem vs the camelCase rageOfTheGodsUses declared-key family was
// the split this closed. The casing table below pins each rule once (multi-word
// camel, single-word lowercase, whitespace collapse, apostrophe stripping); the
// disk-law cross-check re-derives every data-declared *Uses resourceKey in
// public/data/2024/classes.json so derivation and disk law can never drift casing
// again. (The 2014 classes.json *Uses pairs are a strict subset of the 2024 ones —
// War Priest/Second Wind/Action Surge/Thief's Reflexes — so the 2024 scan covers
// both rulesets' on-disk names.)
// 2026-12-20 B3-7 (owner ruling): the collector walks ARRAY-shaped automations —
// Starry Form's automation is an array (the data's only one), so the object-only
// check made its row invisible to this law; that blind spot is how the dead
// starry.js `|| 'starryFormUses'` fallback byte survived. Starry Form joins the
// shared-pool exemption: it deliberately spends the canonical wildShapeUses pool,
// exactly like Evergreen Wild Shape / Land's Aid.
import { describe, it, expect } from 'vitest';
import { getRuntimeUsesKey } from './usesKey.js';
import classes2024 from '../../../public/data/2024/classes.json';

describe('getRuntimeUsesKey — casing rules', () => {
    const table = [
        // Multi-word features become camelCase: first word all-lowercase, each
        // subsequent word's first letter uppercase.
        ['Second Wind', 'secondWindUses'],
        // Single-word features stay all-lowercase (first letter lowered only).
        ['Stonecunning', 'stonecunningUses'],
        // Surrounding/interior whitespace collapses.
        ['  Flurry  ', 'flurryUses'],
        // Apostrophes are stripped — straight (classes.json "Nature's Veil") and
        // curly (giant-ancestry option keys "Cloud\u2019s Jaunt" pre-dated the helper).
        ['Nature\'s Veil', 'naturesVeilUses'],
        ['Cloud\u2019s Jaunt', 'cloudsJauntUses'],
    ];
    it.each(table)('%s -> %s', (featureName, expectedKey) => {
        expect(getRuntimeUsesKey(featureName)).toBe(expectedKey);
    });

    it('throws TypeError on non-string input', () => {
        expect(() => getRuntimeUsesKey(null)).toThrow(TypeError);
        expect(() => getRuntimeUsesKey(undefined)).toThrow(TypeError);
    });
});

describe('getRuntimeUsesKey — disk-law cross-check vs data-declared resourceKey (classes.json 2024)', () => {
    // Shared-pool aliases deliberately reuse ANOTHER feature's latch key — the
    // canonical wildShapeUses pool (the wild-shape UI lane hardcodes that byte
    // directly) — so name derivation can never equal it. Starry Form joins the
    // set per B3-7 (owner ruling 2026-12-20; fixpass#711: "the code is
    // rules-correct per the row's own prose: expend a use of your Wild Shape
    // feature"). The exemption is the law's existing category for pool-sharing
    // features — NOT a weakening: the row stays VISIBLE to the scan (pin below),
    // and removing it from this set fails the law test loudly with the exact
    // divergence instead of hiding it.
    const SHARED_POOL_ALIASES = new Set(['Evergreen Wild Shape', 'Land\'s Aid', 'Starry Form']);

    /** Collect every {name, resourceKey} pair in the 2024 class data.
     *  B3-7 (owner ruling 2026-12-20): ARRAY-shaped automations are walked —
     *  each element that declares a string resourceKey pairs with the enclosing
     *  feature's name. The old object-only read made Starry Form (the data's only
     *  array automation) invisible to the law. */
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

    const rawPairs = collectDeclaredPairs(classes2024, []);
    const usesPairs = rawPairs
        .filter(p => p.resourceKey.endsWith('Uses') && !SHARED_POOL_ALIASES.has(p.name));

    it('scanner completeness: sees every family feature AND the array-shaped Starry Form row (B3-7 blind-spot pin)', () => {
        // Vacuity guard: if the data or the collector ever loses these, the law
        // test below would pass on an empty scan.
        const names = new Set(usesPairs.map(p => p.name));
        const expected = ['Zealous Presence', 'Rage of the Gods', 'Second Wind',
            'Nature\'s Veil', 'Tireless', 'Intimidating Presence'];
        expect(expected.filter(name => !names.has(name))).toEqual([]);
        // B3-7 pin: the raw scan must see Starry Form's ARRAY automation row,
        // keyed to the feature's name — an object-only collector regression fails
        // here loudly instead of silently re-hiding the row (Starry Form is
        // exempt from the law comparison, so the law test alone cannot catch it).
        expect(rawPairs).toContainEqual({ name: 'Starry Form', resourceKey: 'wildShapeUses' });
    });

    it('derived key === declared resourceKey for every *Uses resourceKey on disk', () => {
        const mismatches = usesPairs
            .filter(p => getRuntimeUsesKey(p.name) !== p.resourceKey)
            .map(p => `${p.name} -> derived ${getRuntimeUsesKey(p.name)} vs declared ${p.resourceKey}`);
        expect(mismatches).toEqual([]);
    });
});
