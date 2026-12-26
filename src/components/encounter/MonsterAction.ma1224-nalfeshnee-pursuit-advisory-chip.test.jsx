// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-1224: Nalfeshnee "Pursuit" REACTION-row advisory chip — the first-ever
// reaction-category advisory (live fingerprint 2026-09-25: Reactions census
// 0 chips; getGatedMonsterReaction nulls the row for lack of automation.effect).
// Fix is DATA-only: advisory fields on reactions[0] arm the existing
// AdvisoryLink — reaction rows already ride the same MonsterAction row
// renderer (MonsterAction.jsx :510 AdvisoryLink + :518 GatedReactionSlot).
// ZERO code. Advisory = §70 record-only: no condition stamps, no clocks.
// OWNERSHIP (per #467 canon, verified 2026-12-11): this file locks ONLY the
// DISTINCT MA-1224 lane — the REACTION-category render face (the advisory chip
// arms on the reaction row as the row's SOLE affordance — the gated te lane
// stays null for the automation-less row — plus the honest "(At Will)" usage
// echo) and the press payload identity with the gated-reaction lane fork (the
// row dispatches to onAdvisoryRow verbatim, never to onAttack/onGatedReaction).
// Family map (cites — not re-machined here):
// - services/encounters/monsterActionAdvisory.ma1224-nalfeshnee-pursuit
//   .test.js = Pursuit DISK byte-lock: full-row toEqual (RAW trigger/
//   description, shared monster_teleport key, advisory_message, At Will
//   sentinel, exact key set proving zero mechanical fields).
// - services/encounters/monsterActionAdvisory.test.js = family base: detector
//   truthiness incl. the Pursuit reactions leg, builder chrome, one-press/
//   refire record-only resolver.
// - MonsterCardModal.ma1224-nalfeshnee-pursuit-advisory.test.jsx = full-card
//   modal press seam (popup + ONE ability_use log, zero rolls, zero store
//   writes, refire record-only).
// - MonsterAction.ma1223-nalfeshnee-teleport-advisory-chip.test.jsx = the
//   ACTION-category twin: AdvisoryLink press pattern + both inert lanes
//   (attackerCannotAct / no resolver) — the renderer path is row-independent,
//   never restated here.
// - MonsterAction.gated-reaction.test.jsx = te-channel gated press truth-table.
// 2026-12-11 maintenance + drift resolution: monsters.json prose hygiene
// (904314a00/c8e8ee73c) stripped internal authoring vocabulary ("gridless
// (CLA-320)", te tokens) from the Pursuit advisory_message; the GM-enforced
// register survives verbatim ("Teleport relocation is GM-enforced") — sensible
// rendering, rules meaning intact → title pin re-set to
// /relocation is GM-enforced/, a fragment that exists ONLY in the disk
// message and NEVER in the AdvisoryLink fallback copy ("GM-enforced (no engine
// consumer)"), so it fails on BOTH register-loss and message-drop. The two
// tests here were CONSOLIDATED into one row-surface + press-fork test (same
// render path; ma1223 sibling pattern). No tests added: the inert lanes and
// detector legs are owned by the cited siblings above.
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { MonsterAction } from './MonsterAction.jsx';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const NALFESHNEE = monsters.find((m) => m.index === 'nalfeshnee');
const PURSUIT = NALFESHNEE.reactions.find((r) => r.name === 'Pursuit');

describe('MA-1224 MonsterAction: advisory chip arms on the REACTION row, gated lane forked off', () => {
  it('Pursuit row: exactly ONE chip — labelled advisory, honest title carrying the disk GM-enforced directive, no gated/attack/save sibling, "(At Will)" echo; press routes the row verbatim to onAdvisoryRow, never onAttack/onGatedReaction', () => {
    const onAttack = vi.fn();
    const onAdvisoryRow = vi.fn();
    const onGatedReaction = vi.fn();
    const { container } = render(
      <MonsterAction
        action={PURSUIT}
        index={0}
        attackerCannotAct={false}
        onAttack={onAttack}
        onDamage={vi.fn()}
        onSaveRoll={vi.fn()}
        onSpellCast={vi.fn()}
        reactionUsesUsed={{}}
        onGatedReaction={onGatedReaction}
        onAdvisoryRow={onAdvisoryRow}
      />
    );
    const chip = container.querySelector('.mc-dice-link-advisory');
    expect(chip).not.toBe(null);
    expect(chip.textContent).toContain('Pursuit');
    expect(chip.getAttribute('title')).toMatch(/relocation is GM-enforced/);
    // automation-less reaction row: the gated te chip never arms — the
    // advisory chip is the ONLY mc-dice-link on the row (§37 fork).
    expect(container.querySelectorAll('.mc-dice-link')).toHaveLength(1);
    expect(container.textContent).toContain('(At Will)');
    // press payload identity: the row itself dispatches verbatim; the
    // attack and gated-reaction lanes stay untouched (reaction-category fork).
    fireEvent.click(chip);
    expect(onAdvisoryRow).toHaveBeenCalledTimes(1);
    expect(onAdvisoryRow.mock.calls[0][0]).toBe(PURSUIT);
    expect(onAttack).not.toHaveBeenCalled();
    expect(onGatedReaction).not.toHaveBeenCalled();
  });
});
