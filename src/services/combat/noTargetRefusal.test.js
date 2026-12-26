// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// 2026-12-13 trim: single-owner lane for the no-target refusal builders, the
// board predicate and the composite refusal seam. Ownership map: the
// chip-default popup/log copy stays byte-identical HERE (MonsterCardHelpers
// .usage.test.js pins only the re-export wiring + slug normalization and
// defers the byte pins to this file); the two hook suites
// (useCharActionsAttackHandlers / useLoggedDiceRollAttack
// .no-target-refusal) run the seam REAL and own the wiring + zero-spend
// proof — including the gate-inert paths (armed / explicit targetName /
// board-less), so no unit-level inert test lives here anymore. This file
// keeps: the popup/log copy byte pins (save AoE parenthetical vs attack
// no-roll), the predicate truth table (incl. the suffix twin), and the
// sheet-lane composite contract ({ html, armTargetName } + <slug>_refused
// log row, armTargetName = the exact BOARD row name for the deep link).
import { describe, it, expect } from 'vitest';
import {
    buildNoTargetRefusalPopup,
    buildNoTargetRefusalLog,
    isUnarmedAttackPress,
    refuseUnarmedAttackPress,
} from './noTargetRefusal.js';

describe('buildNoTargetRefusalPopup — chip-default copy, byte-identical', () => {
    it.each([
        // [label, press, expected] — save case omits rollNoun to pin the default branch
        ['save default keeps the AoE parenthetical and the modal-header hint',
            { monsterName: 'Hag 1', actionName: 'Frightful Presence' },
            '<div class="mc-no-target-refusal"><h3>No Target</h3><p>Hag 1 cannot use Frightful Presence — no target is armed on Hag 1\'s initiative card. Arm a target with the Target select at the top of this card (or on the initiative card) (AoE rows pick their own area targets). No save rolled, nothing spent.</p></div>'],
        ['attack default (chip lane) keeps "No attack rolled" without the AoE note',
            { monsterName: 'Goblin 1', actionName: 'Scimitar', rollNoun: 'attack' },
            '<div class="mc-no-target-refusal"><h3>No Target</h3><p>Goblin 1 cannot use Scimitar — no target is armed on Goblin 1\'s initiative card. Arm a target with the Target select at the top of this card (or on the initiative card). No attack rolled, nothing spent.</p></div>'],
    ])('%s', (_label, press, expected) => {
        expect(buildNoTargetRefusalPopup(press)).toBe(expected);
    });
});

describe('buildNoTargetRefusalLog — <slug>_refused shapes', () => {
    it.each([
        // [label, press, expected] — slug normalization branches are pinned
        // suite-wide by MonsterCardHelpers.usage.test.js, not here.
        ['save default keeps "no save prompt" byte-identical',
            { monsterName: 'Hag 1', actionName: 'Frightful Presence' },
            {
                automationType: 'frightful_presence_refused',
                characterName: 'Hag 1',
                abilityName: 'Frightful Presence',
                description: 'Hag 1 Frightful Presence refused (no target) — no armed target on the initiative card, no self-resolve. Zero spend, no save prompt.',
            }],
        ['attack flavor names the refusal and states the no-roll/zero-spend truth',
            { monsterName: 'EvasiveFighter', actionName: 'Glaive', rollNoun: 'attack' },
            {
                automationType: 'glaive_refused',
                characterName: 'EvasiveFighter',
                abilityName: 'Glaive',
                description: 'EvasiveFighter Glaive refused (no target) — no armed target on the initiative card, no self-resolve. Zero spend, no attack rolled.',
            }],
    ])('%s', (_label, press, expected) => {
        const { timestamp, ...log } = buildNoTargetRefusalLog(press);
        expect(timestamp).toEqual(expect.any(Number));
        expect(log).toEqual({ type: 'automation', ...expected });
    });
});

describe('isUnarmedAttackPress — board truth predicate', () => {
    const board = (row) => ({ creatures: [row, { name: 'Goblin', type: 'npc' }] });

    it.each([
        // [label, expected, attackerName, combatSummary, explicitTargetName]
        // (expected sits second so the '%s → refuses=%s' title interpolates
        // label + boolean, not the board object)
        ['no explicit target + on-board row without targetName', true, 'Korgath', board({ name: 'Korgath', type: 'player' }), undefined],
        ['armed row (targetName set)', false, 'Korgath', board({ name: 'Korgath', type: 'player', targetName: 'Goblin' }), undefined],
        ['press carries an explicit targetName (chip/OA/automation lane)', false, 'Korgath', board({ name: 'Korgath', type: 'player' }), 'Goblin'],
        ['attacker has no row on the board (out-of-initiative roll)', false, 'Korgath', board({ name: 'Other', type: 'player' }), undefined],
        ['no board at all (out-of-combat roll)', false, 'Korgath', null, undefined],
        ['empty board', false, 'Korgath', { creatures: [] }, undefined],
        // Suffix twin of findCreatureByName: a bare-name press matches the
        // "Name 1" row (single-row boards — a two-row board would exact-match
        // the "Goblin" npc row instead and never exercise the suffix branch).
        ['suffix twin: bare-name press matches the "Name 1" row', true, 'Goblin', { creatures: [{ name: 'Goblin 1' }] }, undefined],
        ['suffix twin of an armed "Name 1" row stays inert', false, 'Goblin', { creatures: [{ name: 'Goblin 1', targetName: 'Korgath' }] }, undefined],
    ])('%s → refuses=%s', (_label, expected, attackerName, combatSummary, explicitTargetName) => {
        expect(isUnarmedAttackPress({ combatSummary, attackerName, explicitTargetName })).toBe(expected);
    });
});

describe('refuseUnarmedAttackPress — sheet-lane refusal seam', () => {
    it('sheet lane (armHint override): names PC + weapon, no modal-header hint, no AoE note, one <slug>_refused log row', () => {
        let popup = null;
        const logs = [];
        const refused = refuseUnarmedAttackPress({
            combatSummary: { creatures: [{ name: 'EvasiveFighter', type: 'player' }, { name: 'Goblin', type: 'npc' }] },
            attackerName: 'EvasiveFighter',
            actionName: 'Glaive',
            setPopupHtml: (h) => { popup = h; },
            log: (e) => { logs.push(e); },
        });
        expect(refused).toBe(true);
        // The sheet host receives { html, armTargetName }: copy byte-identical,
        // the armTargetName drives the "Arm a target" deep-link footer.
        const html = popup.html;
        expect(html).toContain('mc-no-target-refusal');
        expect(html).toContain('EvasiveFighter cannot use Glaive');
        expect(html).toContain('no target is armed');
        expect(html).toContain('Arm a target with the Target select on the initiative card.');
        expect(html).toContain('No attack rolled, nothing spent.');
        expect(html).not.toContain('at the top of this card');
        expect(html).not.toContain('AoE rows');
        expect(popup.armTargetName).toBe('EvasiveFighter');
        // The refusal rides the caller's log lane with the <weapon>_refused row.
        expect(logs).toHaveLength(1);
        expect(logs[0].automationType).toBe('glaive_refused');
    });

    it('armTargetName carries the exact BOARD row name (suffix twin)', () => {
        let popup = null;
        refuseUnarmedAttackPress({
            combatSummary: { creatures: [{ name: 'Goblin 1' }] },
            attackerName: 'Goblin',
            actionName: 'Scimitar',
            setPopupHtml: (h) => { popup = h; },
            log: () => {},
        });
        // Copy still names the bare presser…
        expect(popup.html).toContain('Goblin cannot use Scimitar');
        // …but the focus request targets the card that exists on the board.
        expect(popup.armTargetName).toBe('Goblin 1');
    });
});