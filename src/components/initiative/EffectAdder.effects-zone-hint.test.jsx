// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 12:44:56
// Lane: EFFECTS config zone hint (QA 2026-11-19, owner decision: informational hint ONLY).
// Manual adds of the four cast-armed zone defs (grease/sleet_storm/stinking_cloud/web)
// are inert markers — the recurring turn-start saves arm only from the cast lane — so the
// config pane must say so. The hint keys off the registry flag `castArmedSaves`, NEVER
// off the presence of a `dc` field.
// 2026-12-28 trim (2 its / 7 cases -> 2 its / 2 cases): CastArmedSavesHint is ONE flag
// branch and the flag's membership (exactly those four defs) + every def's field shape
// are pinned by targetEffectDefinitions.test.js (#820 golden census + castArmedSaves
// member census), so the per-def it.each rows only re-walked identical paths. Kept: one
// positive (Grease (Zone)) proving the flag is read with the copy pinned byte-exact, and
// one negative — Sanctuary, the dc-bearing unflagged probe, the sharp discriminator
// against a dc-keyed implementation (the QA bullets' Save Disadv/Warding Bond are
// dc-less and exercise no distinct branch). Hint query scoped to the config pane so the
// conditions tab's own .ea-dc-hint copy can never masquerade as (or mask) this hint.
// NOT owned here (cited, not cloned): config view face + payload bytes →
// EffectAdder.effects-config.test.jsx #858; flag census → targetEffectDefinitions.test.js
// (#820); zero functional change (no caster `_<prefix>_<source>` seed, saveDc-without-
// saveAbility te) → createEffectAdderHandlers #839 + live re-verification.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EffectAdder from './EffectAdder.jsx';

const HINT = 'Recurring saves only when cast — GM manual add marks the zone.';

const openEffectsTab = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Effects' }));

const selectEffect = label =>
  fireEvent.click(screen.getByRole('button', { name: label }));

const headerLabel = () =>
  document.querySelector('.ea-config-header strong').textContent;

const configHint = () =>
  document.querySelector('.ea-config .ea-dc-hint');

describe('EffectAdder - effects config zone castArmedSaves hint', () => {
  let props;

  beforeEach(() => {
    props = {
      targetName: 'Goblin',
      initialTab: 'conditions',
      onCancel: vi.fn(),
      onApply: vi.fn(),
      creatures: [{ name: 'Goblin' }],
    };
  });

  it('selecting a cast-armed zone def renders the cast-armed hint byte-exact in the config pane', () => {
    render(<EffectAdder {...props} />);
    openEffectsTab();
    selectEffect('Grease (Zone)');

    // Guard against fuzzy capture: the mounted config IS the selected def.
    expect(headerLabel()).toBe('Grease (Zone)');
    const hint = configHint();
    expect(hint).not.toBeNull();
    expect(hint.textContent.trim()).toBe(HINT);
  });

  it('selecting the dc-bearing non-zone def Sanctuary renders no hint — the hint keys off the flag, never off dc', () => {
    render(<EffectAdder {...props} />);
    openEffectsTab();
    selectEffect('Sanctuary');

    expect(headerLabel()).toBe('Sanctuary');
    expect(configHint()).toBeNull();
  });
});