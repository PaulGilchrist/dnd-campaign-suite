// @maintained-by-ai 2026-11-28
// Consolidated option-list tests (dedupe + Graze-exclusion + unknown fallback) into one
// two-render test; folded dispatch-args coverage into the activate/result flow and switched
// it to select the non-default option (Push) so the dispatched name is pinned to selection.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WeaponMasteryModal from './WeaponMasteryModal.jsx';

vi.mock('../../../services/automation/handlers/combat/weaponMasteryHandler.js', () => ({
  // Labels/descriptions mirror weaponMasteryHandler.js MASTERY_EFFECTS verbatim.
  MASTERY_EFFECTS: {
    Push: { label: 'Push (10 ft)', description: 'Push the creature up to 10 feet straight away from yourself if it is Large or smaller.', effect: 'push', value: 10 },
    Topple: { label: 'Topple (Prone)', description: 'Force the creature to make a Constitution saving throw or fall Prone.', effect: 'topple', requiresSave: true, saveAbility: 'CON' },
    Sap: { label: 'Disadvantage on Next Attack', description: 'The creature has Disadvantage on its next attack roll before the start of your next turn.', effect: 'disadvantage_next_attack' },
    Slow: { label: 'Speed -10 ft', description: 'Reduce the creature\'s Speed by 10 feet until the start of your next turn.', effect: 'speed_reduction', value: 10 },
    Vex: { label: 'Advantage on Next Attack', description: 'You have Advantage on your next attack roll against that creature before the end of your next turn.', effect: 'next_attack_advantage', value: 5 },
    Cleave: { label: 'Cleave (Extra Attack)', description: 'Make a melee attack roll with the weapon against a second creature within 5 feet of the first.', effect: 'cleave' },
    Nick: { label: 'Nick (Extra Attack)', description: 'Make the extra attack of the Light property as part of the Attack action instead of as a Bonus Action.', effect: 'nick' },
    Graze: { label: 'Graze (Miss Damage)', description: 'If your attack roll misses, deal damage equal to your ability modifier.', effect: 'graze' },
  },
  applyMasteryEffect: vi.fn(),
}));

vi.mock('../../../hooks/combat/useActionPopup.js', () => ({
  loadWeaponMasteries: vi.fn(),
}));

vi.mock('../../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

import * as weaponMasteryHandler from '../../../services/automation/handlers/combat/weaponMasteryHandler.js';
import * as useActionPopup from '../../../hooks/combat/useActionPopup.js';
import * as damageUtils from '../../../services/rules/combat/damageUtils.js';

const { applyMasteryEffect } = weaponMasteryHandler;
const { loadWeaponMasteries } = useActionPopup;
const { getCombatContext, getTargetFromAttacker } = damageUtils;

const mockPlayerStats = { name: 'Throg' };
const mockCampaignName = 'test-campaign';

const popup = (description, name = 'Vex') => ({
  type: 'popup',
  payload: { type: 'automation_info', name, description },
});

function makeProps(overrides) {
  return {
    attackName: 'Longsword Attack',
    baseMastery: 'Vex',
    extraMasteries: ['Push'],
    playerStats: mockPlayerStats,
    campaignName: mockCampaignName,
    onClose: vi.fn(),
    ...(overrides || {}),
  };
}

// Mirrors production mounting: CharActionModals passes targetName={null},
// so target auto-detection (mocked to null by default) is the live path.
async function renderModal(overrides) {
  let view;
  await act(async () => {
    view = render(<WeaponMasteryModal {...makeProps(overrides)} />);
  });
  return view;
}

async function selectAndActivate(checkboxLabel) {
  const radio = screen.getAllByRole('radio').find(r =>
    (r.labels[0]?.textContent || '').includes(checkboxLabel));
  fireEvent.click(radio);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  // Real loadWeaponMasteries returns [{ name, description }] from weapon-mastery.json.
  loadWeaponMasteries.mockResolvedValue([
    { name: 'Vex', description: 'Custom Vex description.' },
    { name: 'Push', description: 'Custom Push description.' },
  ]);
  getCombatContext.mockResolvedValue(null);
  getTargetFromAttacker.mockReturnValue(null);
  applyMasteryEffect.mockResolvedValue(popup('Vex applied to Goblin.'));
});

describe('WeaponMasteryModal', () => {

  it('renders header, instruction, one ordered radio per mastery with labels, and badges only on feature-source options', async () => {
    await renderModal();

    expect(screen.getByText('Weapon Mastery — Longsword Attack')).toBeInTheDocument();
    // No target resolved → exact instruction with no target suffix.
    expect(screen.getByText('Choose a mastery property to activate:')).toBeInTheDocument();
    expect(screen.getByText('You can activate one mastery property per hit.')).toBeInTheDocument();

    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(2);
    // Base mastery first, extra mastery second; labels come from MASTERY_EFFECTS.
    // (textContent concatenates children without whitespace.)
    expect(radios.map(r => r.labels[0].textContent)).toEqual([
      expect.stringMatching(/^Advantage on Next Attack/),
      expect.stringMatching(/^Push \(10 ft\)Feature/),
    ]);
    // Feature badge appears exactly once — never on the weapon-source base.
    expect(screen.getAllByText('Feature')).toHaveLength(1);
  });

  it('derives the option list: dedupes overlapping sources, skips Graze in both sources, raw name for unknowns', async () => {
    const view = await renderModal({ baseMastery: 'Vex', extraMasteries: ['Vex', 'Graze', 'CustomMastery'] });

    // Base Vex appears once (extra duplicate dropped); extras Graze skipped;
    // unknown mastery renders as a feature option with its raw name.
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(radios.map(r => r.labels[0].textContent)).toEqual([
      expect.stringMatching(/^Advantage on Next Attack/),
      expect.stringMatching(/^CustomMasteryFeature/),
    ]);

    // Base-source Graze is excluded too — the modal renders inert, no Graze row.
    view.unmount();
    await renderModal({ baseMastery: 'Graze', extraMasteries: [] });
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });

  it('prefers loaded mastery descriptions and falls back to MASTERY_EFFECTS text', async () => {
    const view = await renderModal();
    expect(screen.getByText('Custom Vex description.')).toBeInTheDocument();
    expect(screen.getByText('Custom Push description.')).toBeInTheDocument();

    // JSON entries missing → handler fallback description renders instead.
    view.unmount();
    loadWeaponMasteries.mockResolvedValue([]);
    await renderModal();
    expect(screen.getByText('You have Advantage on your next attack roll against that creature before the end of your next turn.')).toBeInTheDocument();
  });

  it('hides damage-dependent masteries (Vex/Slow) when damageTotal is zero', async () => {
    const view = await renderModal({ baseMastery: 'Vex', extraMasteries: ['Push', 'Slow'], damageTotal: 0 });

    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(1);
    expect(radios[0].labels[0].textContent).toMatch(/^Push \(10 ft\)/);
    expect(screen.queryByText(/Advantage on Next Attack/)).not.toBeInTheDocument();
    expect(screen.queryByText('Speed -10 ft')).not.toBeInTheDocument();

    view.unmount();
    await renderModal({ baseMastery: 'Vex', extraMasteries: ['Push', 'Slow'], damageTotal: 14 });
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });

  it('keeps Activate disabled until a mastery is selected, and only one radio is checked at a time', async () => {
    await renderModal();

    const activate = screen.getByRole('button', { name: 'Activate' });
    expect(activate).toBeDisabled();

    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[0]);
    expect(radios[0]).toBeChecked();
    expect(activate).toBeEnabled();

    fireEvent.click(radios[1]);
    expect(radios[0]).not.toBeChecked();
    expect(radios[1]).toBeChecked();
  });

  it('dispatches the selected mastery with stats, campaign, and target, then replaces the screen with the rendered result and closes via Done', async () => {
    const onClose = vi.fn();
    // Producer-shape plain copy — buildMasteryDescription builds plain prose.
    // The fixture previously echoed the sink's HTML-parsing behavior with
    // `<strong>` + a STRONG tagName pin; MIGRATED per the injection-audit wave
    // rule (pins asserting injected-HTML behavior migrate, never delete) at
    // Wave C #23 — the escaped-render test below carries the discriminating
    // coverage. (The prompt-screen `<b>` pin is the JSX prompt face — not this
    // sink — and stays.)
    applyMasteryEffect.mockResolvedValue(popup('Push applied to Goblin — pushed up to 10 feet straight away from you.'));
    await renderModal({ targetName: 'Goblin', onClose });

    // Select the second option (Push), not the default-first Vex, so the
    // dispatch arg is pinned to the actual selection.
    await selectAndActivate('Push');

    expect(applyMasteryEffect).toHaveBeenCalledTimes(1);
    expect(applyMasteryEffect).toHaveBeenCalledWith('Push', mockPlayerStats, mockCampaignName, 'Goblin');

    const done = await screen.findByRole('button', { name: 'Done' });
    expect(screen.getByText('Weapon Mastery')).toBeInTheDocument();
    // Result description renders as literal JSX text (Wave C #23 fix).
    expect(screen.getByText('Push applied to Goblin — pushed up to 10 feet straight away from you.')).toBeInTheDocument();
    // Selection UI fully replaced.
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Activate' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();

    fireEvent.click(done);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Escaped-render regression (injection-audit Wave C #23, 2026-12-15): the
  // result face renders the handler description as JSX text (the old
  // dangerouslySetInnerHTML sink is gone) — a markup-laden targetName (the
  // GM-authored-data face buildMasteryDescription interpolates) must render
  // LITERALLY, never as injected elements. Mutant-discriminating against a
  // sink regression: the raw literal copy fails getByText (text split across
  // injected elements) and the element census bites independently.
  it('result copy escapes markup in targetName — literal text, zero element injection', async () => {
    const hostile = 'Sap applied to <b>Bolgor</b> — Disadvantage on next attack roll.';
    applyMasteryEffect.mockResolvedValue(popup(hostile));
    const { container } = await renderModal({ targetName: 'Goblin' });

    await selectAndActivate('Push');

    const body = container.querySelector('.sp-body');
    expect(body).not.toBeNull();
    expect(screen.getByText(hostile)).toBeInTheDocument();
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });

  it('null settle leaves the selection view committed-inert under the held latch — resolved-settle truth, no re-click invitation', async () => {
    // Flipped with the fixpass#551 SUB-BATCH B latch (FiendishLegacy defect-2
    // template): the null arm (unknown mastery name — corrupt feature data
    // only; MASTERY_EFFECTS covers every real mastery) is a RESOLVED settle,
    // not a reject, and the latch has NO release leg (no retry face exists) —
    // the selection view stays open but COMMITTED-INERT: both footer faces
    // disabled + the family note. Mutant-discriminating against a
    // held-latch regression that re-armed the faces: the disabled pins bite.
    applyMasteryEffect.mockResolvedValue(null);
    await renderModal();

    fireEvent.click(screen.getAllByRole('radio')[0]);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
    });

    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Activate' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    expect(applyMasteryEffect).toHaveBeenCalledTimes(1);
  });

  // ── Committed latch during dispatch (fixpass#551 B4-FAMILY SELF-APPLY
  // FLEET, SUB-BATCH B; ShieldBash #481 / #511 / #519 / #521 / #524 / #528
  // idiom): handleActivate awaited applyMasteryEffect INLINE with NO
  // dispatchedRef latch — a same-tick double-press re-fired the effect write
  // over the await window (double targetEffects rows + double log rows on the
  // ungated mastery legs). Raw-dispatchEvent same-tick shape (#511/#521
  // mutant-discriminating): jsdom fires onClick on programmatically disabled
  // buttons, so the ref latch is the only guard in the window. HOLD verdict
  // (#519 discipline): applyMasteryEffect cannot reject (sync bucket writes +
  // lenient context legs + loadMonsters resolves [] on failure + floating
  // addEntry .catch) and NO retry face exists — the latch holds through the
  // settle; the result view is the terminal truth.
  it('same-tick double-press on Activate applies once, commits both footer faces inert, and swaps to the result view', async () => {
    let resolveApply;
    applyMasteryEffect.mockReturnValueOnce(new Promise(r => { resolveApply = r; }));
    await renderModal();

    fireEvent.click(screen.getAllByRole('radio')[0]);

    act(() => {
      const btn = screen.getByRole('button', { name: 'Activate' });
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(applyMasteryEffect).toHaveBeenCalledTimes(1);

    // Committed face: both footer faces inert for the whole pending window
    // + the family committed-note.
    expect(screen.getByRole('button', { name: 'Activate' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
    expect(applyMasteryEffect).toHaveBeenCalledTimes(1);

    // The wait ends on the apply result: the result view replaces the chooser
    // — one dispatch for the whole cycle, latch still held.
    await act(async () => {
      resolveApply(popup('Vex applied to Goblin.'));
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(applyMasteryEffect).toHaveBeenCalledTimes(1);
  });

  it('closes via Skip without applying anything', async () => {
    const onClose = vi.fn();
    await renderModal({ onClose });

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(applyMasteryEffect).not.toHaveBeenCalled();
  });

  it('auto-detects the target and threads it into display and dispatch', async () => {
    const cs = { creatures: [{ name: 'Throg' }, { name: 'Ogre' }] };
    getCombatContext.mockResolvedValue(cs);
    getTargetFromAttacker.mockReturnValue({ name: 'Ogre' });

    await renderModal();

    // Fixed form: target name renders as a real <b> element.
    const prompt = await screen.findByText(/Choose a mastery property to activate/);
    expect(prompt.textContent).toBe('Choose a mastery property to activate against Ogre:');
    const boldTarget = prompt.querySelector('b');
    expect(boldTarget).not.toBeNull();
    expect(boldTarget.textContent).toBe('Ogre');
    expect(getTargetFromAttacker).toHaveBeenCalledWith(cs, 'Throg');

    await selectAndActivate('Advantage');
    expect(applyMasteryEffect).toHaveBeenCalledWith('Vex', mockPlayerStats, mockCampaignName, 'Ogre');
  });

  it('shows an inert modal with no options and disabled Activate when masteries are empty', async () => {
    await renderModal({ baseMastery: null, extraMasteries: null });

    expect(screen.getByText('Weapon Mastery — Longsword Attack')).toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Activate' })).toBeDisabled();
  });

});
