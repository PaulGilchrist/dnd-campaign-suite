// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Regression ledger for bug-boon-nat1-conversion-keeps-critical-miss-banner:
// Boon of Combat Prowess ("Fearless Aim") legitimately converts a natural-1
// auto-miss (owner ruling 2026-11-06 — authored copy has no nat-1 carve-out),
// but the converted face must show ONE verdict: "✓ HIT" with NO leftover
// "Critical Miss!" fumble notice (fix lives in DiceRollResult.computed.js:
// showFumble is gated on !(missToHitApplied || boonUsed)). The unconverted
// natural-1 face must stay byte-unchanged: banner + "✗ MISS".
// Coverage deliberately NOT duplicated here (sibling seams own it — do not
// re-add twins):
//   • banner gating matrix (isNatural1 × rollType; a non-nat-1 attack miss
//     carries NO banner, which pins the isNatural1 guard) →
//     DiceRollResult.rendering.test.jsx
//   • non-nat-1 miss→hit boon flip: host + isCrit:undefined Done dispatch →
//     AttackResultPopup.stroke-of-luck-crit.test.jsx; standalone flip
//     sequence → DiceRollResult.boon-of-combat-prowess.test.jsx
//   • ruleset split of the converted-20 crit channel (2024 crits / 5e does
//     not) → AttackResultPopup.stroke-of-luck-crit.test.jsx — the fumble
//     suppression itself has NO ruleset branch, so a 5e twin adds nothing
//   • persisted records + FT-007 latch stamp →
//     CharSheet.handlers.miss-conversion.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AttackResultPopup from '../common/AttackResultPopup.jsx';
import DiceRollResult from './DiceRollResult.jsx';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

// Network/SSE boundaries only (mirror the stroke-of-luck-crit template); the
// real DiceRollResult renders so the fumble-banner seam is exercised end to end.
vi.mock('../../services/ui/sanitize.js', () => ({
  sanitizeHtml: vi.fn((html) => html),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  // :1124 DRL gate: FeatureTriggerButtons live-reads darkOnesLuckUses (null = no bucket → no offer row)
  useRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

const CAMPAIGN = 'test-campaign';

const AUTO_DAMAGE = {
  name: 'Quarterstaff',
  formula: '1d6+5',
  damageType: 'Bludgeoning',
  targetName: 'ElderPaladin',
  attackerName: 'Disciplined_Monk',
  source: 'char-actions',
  d20Roll: 1,
};

// Natural-1 attack: 1 + 11 = 12 vs AC 19 → auto-miss, fumble banner live.
function nat1BoonPopup(overrides = {}) {
  return {
    name: 'Quarterstaff',
    type: 'd20',
    rollType: 'attack',
    rolls: [1],
    bonus: 11,
    isNatural1: true,
    targetName: 'ElderPaladin',
    targetAc: 19,
    hit: false,
    autoRerollForAttack: true,
    autoDamage: AUTO_DAMAGE,
    ...overrides,
  };
}

function playerStats(rules) {
  return { name: 'Disciplined_Monk', rules };
}

function renderPopup(popupHtml, props = {}) {
  return render(
    <AttackResultPopup
      popupHtml={popupHtml}
      onClose={vi.fn()}
      campaignName={CAMPAIGN}
      attackerName="Disciplined_Monk"
      setPopupHtml={vi.fn()}
      {...props}
    />
  );
}

const boonButton = () => screen.queryByRole('button', { name: /Boon of Combat Prowess/i });
const fumbleBanner = () => screen.queryByText('Critical Miss!');
const critBanner = () => screen.queryByText('Critical Hit! — damage dice doubled');

describe('Boon of Combat Prowess on a natural 1 suppresses the fumble banner on the converted face', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(null); // FT-007 boon latch: unspent (host mount consult)
  });

  it.each([
    { label: 'offer live', autoRerollForAttack: true, offerShown: true },
    { label: 'boon spent — producer omits the offer flag', autoRerollForAttack: false, offerShown: false },
  ])('unconverted nat-1 face keeps CRITICAL MISS! + ✗ MISS ($label)', ({ autoRerollForAttack, offerShown }) => {
    renderPopup(nat1BoonPopup({ autoRerollForAttack }), { playerStats: playerStats('2024') });

    // The fumble verdict on the un-converted face is honest — must stay
    // byte-unchanged. The spent variant is the producer contract: a spent boon
    // ships popupHtml WITHOUT autoRerollForAttack, so no offer row renders.
    expect(fumbleBanner()).toBeInTheDocument();
    expect(screen.getByText('✗ MISS (12 vs AC 19)')).toBeInTheDocument();
    expect(screen.queryByText(/✓ HIT/)).not.toBeInTheDocument();
    expect(Boolean(boonButton())).toBe(offerShown);
  });

  it('2024 host: boon press keeps HIT with the conversion note and NO leftover Critical Miss! banner', () => {
    renderPopup(nat1BoonPopup(), { playerStats: playerStats('2024') });

    fireEvent.click(boonButton());

    // One consistent verdict: the miss is gone, so the fumble banner is gone.
    expect(fumbleBanner()).not.toBeInTheDocument();
    expect(screen.getByText('✓ HIT (12 vs AC 19)')).toBeInTheDocument();
    expect(screen.getByText(/Boon of Combat Prowess: Miss converted to Hit/)).toBeInTheDocument();
    // The boon hits without becoming a 20: still no crit banner either. (The
    // Done-dispatch isCrit:undefined contract for the boon lives in
    // AttackResultPopup.stroke-of-luck-crit.test.jsx — the crit channel is
    // ruleset/nat-1 independent.)
    expect(critBanner()).not.toBeInTheDocument();
  });
});

describe('standalone DiceRollResult boonUsed channel suppresses the fumble banner too', () => {
  it('offer click flips nat-1 face from Critical Miss! + MISS to HIT + note', () => {
    render(
      <DiceRollResult
        name="Quarterstaff"
        type="d20"
        rollType="attack"
        rolls={[1]}
        bonus={11}
        isNatural1={true}
        autoRerollForAttack={true}
        targetName="ElderPaladin"
        targetAc={19}
        hit={false}
        autoDamage={AUTO_DAMAGE}
      />
    );

    expect(fumbleBanner()).toBeInTheDocument();
    expect(screen.getByText('✗ MISS (12 vs AC 19)')).toBeInTheDocument();

    fireEvent.click(boonButton());

    expect(fumbleBanner()).not.toBeInTheDocument();
    expect(screen.getByText('✓ HIT (12 vs AC 19)')).toBeInTheDocument();
    expect(screen.getByText(/Boon of Combat Prowess: Miss converted to Hit/)).toBeInTheDocument();
  });
});
