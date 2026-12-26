// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Owns the authoritative modalName → modal-state key map for the cast lane:
// exhaustive coverage of every key in MODAL_STATE_KEYS (useSpellCastExecutor.js,
// the same map routeCastModal shares with useActionSpellMetamagic), plus the
// bare-modalName seam's edge contracts: the setModalState-less setPopupHtml
// fallback and modalName's precedence over heal fields in the result-routing
// chain.
// Bare modalName derivation + the unknown-name guard live in
// useSpellCastExecutor.modalName.test.js; automationPopup precedence lives in
// useSpellCastExecutor.automationPopup.test.js; cachedPosRef clearing lives in
// useSpellCastExecutor.castAction.test.js.
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../services/rules/spells/spellCastService.js', () => ({
  executeSpellCast: vi.fn(),
}));

import { executeSpellCast } from '../../services/rules/spells/spellCastService.js';
import { renderHook, act } from '@testing-library/react';
import { useSpellCastExecutor } from './useSpellCastExecutor.js';

/**
 * Exhaustive mirror of MODAL_STATE_KEYS in useSpellCastExecutor.js.
 * Lockstep: a key REMOVED from the source map fails its row here (the
 * unknown-name guard fires); a key ADDED without updating this table goes
 * untested — keep them in sync.
 * Each entry: [modalName emitted by executeSpellCast, expected setModalState key]
 */
const MODAL_ROUTE_MAP = [
  ['massHealTarget', 'massHealModal'],
  ['massCureWoundsTarget', 'massCureWoundsModal'],
  ['prayerOfHealingTarget', 'prayerOfHealingModal'],
  ['powerWordFortifyTarget', 'powerWordFortifyModal'],
  ['massHealingWordTarget', 'massHealingWordModal'],
  ['saveAttackAoe', 'saveAttackAoeModal'],
  ['aoeCondition', 'aoeConditionModal'],
  // fix#308: ['fear','fearModal'] row REMOVED in lockstep with the retired
  // useSpellCastExecutor consumer key + modalSpells.handleFear (census-dead).
  ['sleep', 'sleepModal'],
  ['colorSpray', 'colorSprayModal'], // S291 (owner ruling 2026-12-23 — 5e Color Spray HP-pool chooser, modalSpells.handleColorSpray's no-dc face)
  ['hypnoticPattern', 'hypnoticPatternModal'],
  ['calmEmotions', 'calmEmotionsModal'],
  ['massSuggestion', 'massSuggestionModal'],
  ['commandChoice', 'commandModal'],
  ['ArcaneVigor', 'arcaneVigorModal'],
  ['blindnessDeafness', 'blindnessDeafnessModal'],
  ['silenceTargetSelection', 'silenceModal'],
  ['eyebiteEffect', 'eyebiteEffectModal'],
  ['symbolGlyph', 'symbolGlyphModal'], // THEME 3 (owner ruling 2026-12-21 — Symbol build)
  ['wildMagicSurge', 'wildMagicSurgeModal'],
  ['feignDeathTargetSelection', 'feignDeathModal'],
  ['tashasLaughter', 'tashasLaughterModal'],
  ['animateDead', 'animateDeadModal'],
  ['createUndead', 'createUndeadModal'],
  ['summonSpirit', 'summonSpiritModal'],
  ['starryChaliceHeal', 'starryChaliceHealModal'],
];

function makeProps(overrides = {}) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: { name: 'TestCaster' },
    getTargetInfo: vi.fn(),
    campaignName: 'TestCampaign',
    mapName: 'TestMap',
    characters: [],
    setPopupHtml: vi.fn(),
    extraMeta: {},
    ...overrides,
  };
}

// Cast with a stubbed bare-modalName result; returns props plus setModalState
// so tests assert dispatch without repeating the seam setup.
async function castWithModalNameResult(result, propOverrides = {}) {
  executeSpellCast.mockResolvedValue(result);
  const setModalState = propOverrides.setModalState ?? vi.fn();
  const props = makeProps({ ...propOverrides, setModalState });
  const { result: hook } = renderHook(() => useSpellCastExecutor(props));
  await act(async () => {
    await hook.current.castAction({ name: 'Fireball' }, {});
  });
  return { props, setModalState };
}

describe('useSpellCastExecutor — modal key map routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(MODAL_ROUTE_MAP)(
    'routes every known modalName "%s" to setModalState key "%s" exactly once (payload unchanged, popup silent)',
    async (modalName, expectedKey) => {
      const payload = { data: 'payloadData' };
      const { props, setModalState } = await castWithModalNameResult({ modalName, payload });

      // times(1) + exact single-key argument = full dispatch census: no second
      // call, no extra modal keys, no popup leak.
      expect(setModalState).toHaveBeenCalledTimes(1);
      expect(setModalState).toHaveBeenCalledWith({ [expectedKey]: payload });
      expect(props.setPopupHtml).not.toHaveBeenCalled();
    },
  );

  // The bare-modalName branch precedes the heal branch in handleSpellCastResult's
  // chain: a result carrying BOTH modalName and heal fields must route to the
  // modal, never the heal popup (branch-order contract; no sibling pins this
  // segment — automationPopup.test.js only pins automationPopup-over-everything).
  it('routes a modalName result that also carries heal fields to the modal, not the heal popup', async () => {
    const payload = { action: { name: 'Sleep' } };
    const { props, setModalState } = await castWithModalNameResult({
      modalName: 'sleep',
      payload,
      targetName: 'Ally 1',
      healAmount: 12,
    });

    expect(setModalState).toHaveBeenCalledTimes(1);
    expect(setModalState).toHaveBeenCalledWith({ sleepModal: payload });
    expect(props.setPopupHtml).not.toHaveBeenCalled();
  });

  it('falls back to setPopupHtml when a bare modalName result arrives without setModalState', async () => {
    // fix#308: sample modalName switched 'fear' (retired) -> live 'sleep'; the
    // fallback seam is modalName-agnostic — setPopupHtml(result.payload) runs
    // WITHOUT a key-map lookup, so no unknown-name error fires on this path.
    const payload = { action: { name: 'Sleep' } };
    executeSpellCast.mockResolvedValue({ modalName: 'sleep', payload });
    const props = makeProps({ setModalState: undefined });
    const { result: hook } = renderHook(() => useSpellCastExecutor(props));

    await act(async () => {
      await hook.current.castAction({ name: 'Fireball' }, {});
    });

    expect(props.setPopupHtml).toHaveBeenCalledTimes(1);
    expect(props.setPopupHtml).toHaveBeenCalledWith(payload);
  });
});
