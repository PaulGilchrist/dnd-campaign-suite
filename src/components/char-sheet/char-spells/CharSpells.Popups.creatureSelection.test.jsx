// @maintained-by-ai 2026-12-23
/**
 * CharSpells — Shapechange creature-selection popup (integration).
 *
 * Verifies the CharSpells → CreatureTargetPopups wiring while a Shapechange
 * cast is pending: the real PolymorphSelectionModal receives the integration's
 * selection props (maxCR from character level, allowAnyCreature, excludeTypes
 * construct/undead) and confirming dispatches to the spell-preparation and
 * shapechange services with the correct slot-payment semantics. Cancel is the
 * negative path: nothing is dispatched or spent. The service's {ok:false}
 * settles must SURFACE as an honest automation_info popup (owner ruling
 * 2026-12-19, :1123 sibling extension of the #696/#813 idiom) — one test per
 * refusal reason, copy byte-identical with the CharSheet.jsx landed twin.
 *
 * B3-4 lifecycle pin (shapechange-chooser-teardown): the flow mock is
 * STATEFUL — pendingShapechange lives in a closure cell and the flow's
 * handleShapechangeSkip clears it + re-renders the host exactly as the real
 * cfClearPending does — so the chooser's teardown on BOTH terminal seams
 * (confirm — accepted OR refused — and cancel) is asserted end-to-end: the
 * pending flag is cleared and the modal unmounts. (The old pin was a no-op
 * onCancel that never tore the chooser down.)
 *
 * Not re-tested here (covered elsewhere):
 * - Modal internals (CR parsing, search, exclusion UI, empty state): modals/PolymorphSelectionModal*.test.jsx
 * - CharSheet-level popup routing: CharSheet.modalConfirmHandlers.test.jsx
 * - Other creature/target popups: sibling CharSpells.Popups.*.test.jsx files
 */
import { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharSpells from './CharSpells.jsx';
import { mockPlayerStats } from './CharSpells.test-utils.js';
import { useSpellMetamagicFlow } from '../../../hooks/combat/useSpellMetamagicFlow.js';
import { useDiceRollPopup } from '../../../hooks/combat/DiceRollContext.js';
import { loadMonsters } from '../../../services/ui/dataLoader.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { prepareSpellCast, isFreeCastAuthorized } from '../../../services/rules/spells/spellPreparationService.js';
import { confirmShapechangeTransform } from '../../../services/automation/handlers/spells/shapechangeService.js';

// Hooks/services with network or store side effects — mocked so the test
// exercises only the CharSpells popup wiring it owns.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(() => []),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../hooks/combat/useActionPopup.js', () => ({
  default: vi.fn(),
}));

vi.mock('../../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn(() => ({ rollAttack: vi.fn(), rollDamage: vi.fn() })),
}));

vi.mock('../../../hooks/combat/DiceRollContext.js', () => ({
  useDiceRollPopup: vi.fn(() => ({ setPopupHtml: vi.fn() })),
}));

vi.mock('../../../hooks/combat/useSpellMetamagicFlow.js', () => ({
  useSpellMetamagicFlow: vi.fn(() => ({})),
}));

vi.mock('../../../hooks/combat/useSpellUpcastFlow.js', () => ({
  useSpellUpcastFlow: vi.fn(() => ({
    buildUpcastLevels: vi.fn(() => []),
  })),
}));

vi.mock('../../../hooks/combat/useSpellCastExecutor.js', () => ({
  useSpellCastExecutor: vi.fn(() => ({ castAction: vi.fn() })),
}));

vi.mock('../../../hooks/combat/useSpellPositionResolver.js', () => ({
  useSpellPositionResolver: vi.fn(() => ({
    resolvePositions: vi.fn(async () => {}),
    cachedPosRef: { current: null },
  })),
}));

vi.mock('../../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(async () => null),
  getTargetFromAttacker: vi.fn(() => null),
  getAttackerTargetName: vi.fn(() => null),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

vi.mock('../../../services/ui/dataLoader.js', () => ({
  loadMonsters: vi.fn(async () => []),
}));

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
}));

// Asserted interaction points.
vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(async () => {}),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
}));

vi.mock('../../../services/automation/handlers/spells/shapechangeService.js', () => ({
  confirmShapechangeTransform: vi.fn(async () => ({ ok: true })),
}));

vi.mock('./CharSpellSlots.jsx', () => ({
  default: function CharSpellSlots() {
    return <div data-testid="char-spell-slots">Spell Slots</div>;
  },
}));

const SHAPECHANGE_SPELL = { name: 'Shapechange', level: 9, isUpcast: false, upcastLevel: 9 };

// A beast (CR ≤ 3), a non-beast form allowed by Shapechange (fey),
// an excluded type (undead), and a form above the CR cap (CR 20).
const CREATURE_FORMS = [
  { index: 'brown-bear', name: 'Brown Bear', type: 'beast', challenge_rating: '1', size: 'Large', speed: { walk: '40 ft' }, actions: [{ name: 'Bite' }] },
  { index: 'sprite', name: 'Sprite', type: 'fey', challenge_rating: '1/4', size: 'Tiny', speed: { fly: '20 ft' }, actions: [{ name: 'Longsword' }] },
  { index: 'ghast', name: 'Ghast', type: 'undead', challenge_rating: '2', size: 'Medium', speed: { walk: '30 ft' }, actions: [{ name: 'Claws' }] },
  { index: 'ancient-brass-dragon', name: 'Ancient Brass Dragon', type: 'dragon', challenge_rating: '20', size: 'Huge', speed: { walk: '40 ft' }, actions: [{ name: 'Bite' }] },
];

const SHAPECHANGE_LEVEL_3_CHARACTER = { ...mockPlayerStats, level: 3 };

// Stable capture for the shared popup lane the Shapechange confirm refusal
// rides (CreatureTargetPopups reads it through useDiceRollPopup; CharSheet's
// provider wraps the tree in production). Re-bound in beforeEach so a prior
// test's mockReturnValue never leaks.
const setPopupHtmlMock = vi.fn();

// B3-4 lifecycle pin: the flow mock is STATEFUL — pendingShapechange lives in
// a closure cell and handleShapechangeSkip clears it + re-renders the host
// (the harness tick), mirroring the real hook's cfClearPending → re-render.
// The chooser's teardown on both terminal seams is thereby observable.
function renderShapechangeFlow({ monsters = CREATURE_FORMS, combat = { creatures: [] }, playerStats = SHAPECHANGE_LEVEL_3_CHARACTER } = {}) {
  vi.mocked(loadMonsters).mockResolvedValue(monsters);
  vi.mocked(getCombatSummary).mockReturnValue(combat);
  const pendingCell = { value: { spell: SHAPECHANGE_SPELL, spellLevel: 9 } };
  let rerenderHost = null;
  vi.mocked(useSpellMetamagicFlow).mockImplementation(() => ({
    pendingShapechange: pendingCell.value,
    handleShapechangeSkip: () => {
      pendingCell.value = null;
      if (rerenderHost) rerenderHost();
    },
  }));
  function ShapechangeHost({ playerStats }) {
    const [, setTick] = useState(0);
    rerenderHost = () => setTick(t => t + 1);
    return <CharSpells playerStats={playerStats} campaignName="test-campaign" />;
  }
  return render(<ShapechangeHost playerStats={playerStats} />);
}

async function selectForm(name) {
  await waitFor(() => expect(screen.getByText(name)).toBeInTheDocument());
  fireEvent.click(screen.getByText(name));
}

// B3-4: the chooser is gone — the pending flag was cleared and the modal
// unmounted (the terminal seam ran).
async function expectChooserTornDown() {
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Shapechange' })).not.toBeInTheDocument());
}

describe('CharSpells - Shapechange creature selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isFreeCastAuthorized).mockReturnValue(false);
    // Reset the settle default (clearAllMocks keeps implementations) and re-bind
    // the popup-lane capture.
    vi.mocked(confirmShapechangeTransform).mockResolvedValue({ ok: true });
    vi.mocked(useDiceRollPopup).mockReturnValue({ popupHtml: null, setPopupHtml: setPopupHtmlMock });
  });

  // maxCR is DERIVED FROM THE CASTER'S LEVEL, not a fixed cap — parameterized
  // over two distinct levels so a hard-coded constant would fail the other
  // case. The prop wiring (allowAnyCreature, excludeTypes) is observed through
  // the real modal; modal internals live in modals/PolymorphSelectionModal*.test.jsx.
  it.each([3, 7])('offers creature forms within the CR %i cap (the caster level), excluding construct and undead, while the cast is pending', async (level) => {
    renderShapechangeFlow({ playerStats: { ...mockPlayerStats, level } });

    await waitFor(() => expect(screen.getByText('Brown Bear')).toBeInTheDocument());

    expect(screen.getByText(`Choose a creature form (CR ${level} or lower)`)).toBeInTheDocument();
    // allowAnyCreature: the non-beast fey form shows...
    expect(screen.getByText('Sprite')).toBeInTheDocument();
    // ...excludeTypes hides undead, and over-cap CRs never appear.
    expect(screen.queryByText('Ghast')).not.toBeInTheDocument();
    expect(screen.queryByText('Ancient Brass Dragon')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Shapechange' })).toBeInTheDocument();
  });

  it('spends the 9th-level slot and transforms into the selected creature on confirm', async () => {
    renderShapechangeFlow();
    await selectForm('Brown Bear');

    fireEvent.click(screen.getByRole('button', { name: 'Shapechange' }));

    await waitFor(() => expect(confirmShapechangeTransform).toHaveBeenCalledTimes(1));
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(prepareSpellCast).toHaveBeenCalledWith(
      SHAPECHANGE_SPELL,
      {},
      expect.objectContaining({
        playerName: 'Test Character',
        campaignName: 'test-campaign',
        isUpcast: false,
        upcastLevel: 9,
        freeCastAuthorized: false,
      })
    );
    expect(confirmShapechangeTransform).toHaveBeenCalledWith(expect.objectContaining({
      targetName: 'Test Character',
      casterName: 'Test Character',
      form: expect.objectContaining({ name: 'Brown Bear' }),
      spell: SHAPECHANGE_SPELL,
      spellLevel: 9,
      campaignName: 'test-campaign',
      formChange: false,
    }));
    // An accepted transform surfaces nothing — no popup on the success path.
    expect(setPopupHtmlMock).not.toHaveBeenCalled();
    // B3-4: confirm is a TERMINAL seam — the transform attempt settled, so the
    // pending flag is cleared and the chooser tears down (it never did before:
    // the local confirm runner had no clear leg).
    await expectChooserTornDown();
  });

  it('surfaces an honest refusal popup when the caster is not in combat (no_target)', async () => {
    // The service's no_target settle (a caster missing from the initiative
    // tracker) must SURFACE — copy byte-identical with the CharSheet.jsx
    // landed twin's shared not-in-combat face.
    vi.mocked(confirmShapechangeTransform).mockResolvedValue({ ok: false, reason: 'no_target' });
    renderShapechangeFlow();
    await selectForm('Brown Bear');

    fireEvent.click(screen.getByRole('button', { name: 'Shapechange' }));

    await waitFor(() => expect(setPopupHtmlMock).toHaveBeenCalledTimes(1));
    expect(setPopupHtmlMock).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Shapechange',
      description: 'Test Character is not in combat — the transformation was not applied. Add them to the initiative tracker first.',
    });
    // A REFUSED confirm is still a TERMINAL seam (B3-4): the transform attempt
    // settled, so the chooser tears down even on {ok:false} — the popup is the
    // refusal transport and the player re-arms by casting again.
    await expectChooserTornDown();
  });

  it('surfaces the form-change refusal copy when the caster is not transformed (not_shapechanged)', async () => {
    // isFormChange rides the combat summary (shapechangeOriginal); the service
    // refuses the form-change leg at an untransformed target — never the
    // combat claim over that cause (landed-twin mapping).
    renderShapechangeFlow({
      combat: { creatures: [{ name: 'Test Character', shapechangeOriginal: { name: 'Test Character' } }] },
    });
    vi.mocked(confirmShapechangeTransform).mockResolvedValue({ ok: false, reason: 'not_shapechanged' });
    await selectForm('Brown Bear');

    fireEvent.click(screen.getByRole('button', { name: 'Shapechange' }));

    await waitFor(() => expect(setPopupHtmlMock).toHaveBeenCalledTimes(1));
    expect(setPopupHtmlMock).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Shapechange',
      description: 'Test Character is not transformed — the form change was not applied. Cast Shapechange on them first.',
    });
  });

  it('does not spend a spell slot when recasting into a new form while already transformed (SP-103)', async () => {
    renderShapechangeFlow({
      combat: { creatures: [{ name: 'Test Character', shapechangeOriginal: { name: 'Test Character' } }] },
    });
    await selectForm('Brown Bear');

    fireEvent.click(screen.getByRole('button', { name: 'Shapechange' }));

    await waitFor(() => expect(confirmShapechangeTransform).toHaveBeenCalledTimes(1));
    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(isFreeCastAuthorized).not.toHaveBeenCalled();
    expect(confirmShapechangeTransform).toHaveBeenCalledWith(expect.objectContaining({ formChange: true }));
  });

  it('does not transform or spend a slot when the selection is cancelled', async () => {
    renderShapechangeFlow();
    await selectForm('Brown Bear');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(confirmShapechangeTransform).not.toHaveBeenCalled();
    // B3-4: cancel is the OTHER TERMINAL seam — the pending flag is cleared
    // and the chooser tears down (the old pin was a no-op onCancel that left
    // the modal mounted forever).
    await expectChooserTornDown();
  });
});
