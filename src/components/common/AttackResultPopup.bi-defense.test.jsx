// @maintained-by-ai 2026-10-17
// @improved-by-ai
// BI-defense seam: AttackResultPopup owns the bookkeeping that runs when a defender
// accepts the "Bardic Inspiration - Defense" offer in the roll popup — before/after
// callbacks, inspiration-pool accounting, popup rewrite to auto-miss, the campaign
// log entry, and granted-state reset. The die roll itself belongs to DiceRollResult
// (covered by DiceRollResult.interactive.test.jsx); here Math.random is seeded so
// every assertion can pin the exact roll value, AC, and narrative.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AttackResultPopup from './AttackResultPopup.jsx';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../services/ui/logService.js';

// ── Mock dependencies ──
// Network/SSE boundaries: the store becomes a scripted read-map plus recorded
// writes; the log is a recorded call list. The popup's behavior is the subject.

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

// ── Deterministic dice and popup fixtures ──

const RANDOM = 0.5;
const rollFor = (dieSize) => Math.floor(RANDOM * dieSize) + 1;
const D6 = 6;
const DIE = rollFor(D6); // 4

const ATTACK_TOTAL = 21; // 18 + 3
const MISS_AC = 25; // 25 + 4 = 29 > 21 → boosted AC wins, attack becomes a miss
const HIT_AC = 0; // 0 + 4 = 4 ≤ 21 → attack still hits

function biDefensePopup(overrides = {}) {
  return {
    name: 'Test Attack',
    type: 'd20',
    rolls: [18],
    bonus: 3,
    hit: true,
    bardicInspirationDefense: true,
    bardicInspirationDefenseDieSize: D6,
    bardicInspirationDefenseTargetName: 'Bard',
    targetAc: MISS_AC,
    ...overrides,
  };
}

function renderPopup(props = {}) {
  return render(
    <AttackResultPopup
      popupHtml={biDefensePopup()}
      onClose={vi.fn()}
      campaignName="test-campaign"
      attackerName="Goblin"
      setPopupHtml={vi.fn()}
      {...props}
    />
  );
}

// Script what getRuntimeValue(characterKey, propertyName, campaignName) reads back.
function mockBardReads(reads = {}) {
  getRuntimeValue.mockImplementation((_characterKey, propertyName) => reads[propertyName] ?? null);
}

function clickBiDefense() {
  fireEvent.click(screen.getByRole('button', { name: /Bardic Inspiration - Defense/i }));
}

// Last write of the happy path — waitFor on this to know the async handler settled.
const defenseResolved = () =>
  expect(setRuntimeValue).toHaveBeenCalledWith('Bard', 'bardicInspirationGrantedBy', null, 'test-campaign');

const usesWrites = () => setRuntimeValue.mock.calls.filter(([, prop]) => prop === 'bardicInspirationUses');

let consoleSpies = [];
function silenceConsole() {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  consoleSpies.push(spy);
  return spy;
}

// ── Tests ──

describe('AttackResultPopup — Bardic Inspiration (Defense)', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(RANDOM);
    mockBardReads();
  });

  afterEach(() => {
    consoleSpies.forEach((spy) => spy.mockRestore());
    consoleSpies = [];
    Math.random.mockRestore();
    vi.clearAllMocks();
  });

  describe('button visibility', () => {
    it('offers the defense button labelled with the granted die size when the attack carries the defense flag', () => {
      renderPopup({ popupHtml: biDefensePopup({ bardicInspirationDefenseDieSize: 8 }) });

      expect(screen.getByRole('button', { name: /Bardic Inspiration - Defense \(d8\)/i })).toBeInTheDocument();
    });

    it('offers no defense button when the attack lacks the defense flag', () => {
      renderPopup({ popupHtml: biDefensePopup({ bardicInspirationDefense: false }) });

      expect(screen.queryByRole('button', { name: /Bardic Inspiration - Defense/i })).not.toBeInTheDocument();
    });
  });

  describe('accepting the defense offer', () => {
    it('notifies before/after callbacks exactly once, threading the adjudication payload through unchanged', async () => {
      const onBeforeBiDefense = vi.fn().mockResolvedValue(undefined);
      const onAfterBiDefense = vi.fn().mockResolvedValue(undefined);
      mockBardReads({ bardicInspirationUses: { current: 1 } });

      renderPopup({ onBeforeBiDefense, onAfterBiDefense });
      clickBiDefense();

      await waitFor(() => expect(onAfterBiDefense).toHaveBeenCalledTimes(1));

      const expectedPayload = {
        dieValue: DIE,
        dieSize: D6,
        newAc: MISS_AC + DIE,
        willMiss: true,
        targetName: 'Bard',
      };
      expect(onBeforeBiDefense).toHaveBeenCalledTimes(1);
      expect(onBeforeBiDefense.mock.calls[0][0]).toEqual(expectedPayload);
      expect(onAfterBiDefense.mock.calls[0][0]).toEqual(expectedPayload);
    });

    it('runs the bookkeeping to completion even when the optional callbacks are omitted', async () => {
      mockBardReads({ bardicInspirationUses: { current: 1 } });

      renderPopup();
      clickBiDefense();

      await waitFor(defenseResolved);
    });
  });

  describe('inspiration pool accounting', () => {
    it.each([
      { label: 'a number', stored: 3, remaining: 2 },
      { label: 'an object { current }', stored: { current: 2 }, remaining: 1 },
      { label: 'a string', stored: '5', remaining: 4 },
    ])('decrements the pool once when stored as $label', async ({ stored, remaining }) => {
      mockBardReads({ bardicInspirationUses: stored });

      renderPopup();
      clickBiDefense();

      await waitFor(() => {
        expect(setRuntimeValue).toHaveBeenCalledWith('Bard', 'bardicInspirationUses', remaining, 'test-campaign');
      });
    });

    it.each([
      { label: 'number 0', stored: 0 },
      { label: 'object { current: 0 }', stored: { current: 0 } },
      { label: 'string "0"', stored: '0' },
      { label: 'a negative number', stored: -1 },
      { label: 'never-stored null', stored: null },
    ])('leaves the pool untouched when it is exhausted or missing ($label)', async ({ stored }) => {
      mockBardReads({ bardicInspirationUses: stored });

      renderPopup();
      clickBiDefense();

      await waitFor(defenseResolved);
      expect(usesWrites()).toHaveLength(0);
    });

    it('never touches the pool when the bard granted the die to themselves (the grant already paid)', async () => {
      mockBardReads({ bardicInspirationUses: 3, bardicInspirationGrantedBy: 'Bard' });

      renderPopup();
      clickBiDefense();

      await waitFor(defenseResolved);
      expect(usesWrites()).toHaveLength(0);
    });
  });

  // S284 (BI-defense popup spend convergence): the gate stamps the resolved
  // uses face (hitResolution applyBardicInspirationDefense — runtime bucket
  // ?? _trackedResources mirror ?? 0) and it rides popupHtml; the spend
  // fallback rides the stamp so an unseeded bucket (mid-session-add character
  // / LR-null refill — #1317: absence is legitimate, never corruption)
  // decrements from the book pool instead of reading a fabricated 0. Stored
  // ALWAYS wins — the stamp fills the unseeded gap, never overrides a seeded
  // or exhausted bucket (the never-stored falsifier above stands: no stamp +
  // no bucket → refusal, zero writes).
  describe('gate-stamped uses face (mid-session-add convergence)', () => {
    it('decrements from the gate-stamped tracked face when the runtime bucket is unseeded', async () => {
      mockBardReads(); // unseeded: every runtime read is null
      renderPopup({ popupHtml: biDefensePopup({ bardicInspirationDefenseUses: 2 }) });
      clickBiDefense();

      await waitFor(() => {
        expect(setRuntimeValue).toHaveBeenCalledWith('Bard', 'bardicInspirationUses', 1, 'test-campaign');
      });
    });

    it('lets the stored bucket win over the stamp when both are present (the seeded face is unchanged)', async () => {
      mockBardReads({ bardicInspirationUses: { current: 1 } });
      renderPopup({ popupHtml: biDefensePopup({ bardicInspirationDefenseUses: 5 }) });
      clickBiDefense();

      await waitFor(() => {
        expect(setRuntimeValue).toHaveBeenCalledWith('Bard', 'bardicInspirationUses', 0, 'test-campaign');
      });
    });

    it('never fabricates a spend from the stamp when the stored bucket is exhausted (0 wins — absence-only fallback)', async () => {
      mockBardReads({ bardicInspirationUses: 0 });
      renderPopup({ popupHtml: biDefensePopup({ bardicInspirationDefenseUses: 5 }) });
      clickBiDefense();

      await waitFor(defenseResolved);
      expect(usesWrites()).toHaveLength(0);
    });
  });

  describe('popup result rewrite', () => {
    it('rewrites the popup as a guaranteed auto-miss when the boosted AC beats the attack', async () => {
      const popupHtml = biDefensePopup(); // 21 < 25 + 4
      const setPopupHtml = vi.fn();
      mockBardReads({ bardicInspirationUses: { current: 1 } });

      renderPopup({ popupHtml, setPopupHtml });
      clickBiDefense();

      await waitFor(() => expect(setPopupHtml).toHaveBeenCalledTimes(1));
      expect(setPopupHtml).toHaveBeenCalledWith({ ...popupHtml, hit: false, isAutoMiss: true });
    });

    it('leaves the popup as a hit when the boosted AC still falls short', async () => {
      const setPopupHtml = vi.fn();
      mockBardReads({ bardicInspirationUses: { current: 1 } });

      renderPopup({ popupHtml: biDefensePopup({ targetAc: HIT_AC }), setPopupHtml });
      clickBiDefense();

      await waitFor(defenseResolved);
      expect(setPopupHtml).not.toHaveBeenCalled();
    });
  });

  describe('campaign log entry', () => {
    it('logs an ability_use entry with an attacker-aware miss narrative', async () => {
      mockBardReads({ bardicInspirationUses: { current: 1 } });

      renderPopup({ attackerName: 'Goblin' });
      clickBiDefense();

      await waitFor(() => expect(logService.addEntry).toHaveBeenCalledTimes(1));

      const [campaign, entry] = logService.addEntry.mock.calls[0];
      expect(campaign).toBe('test-campaign');
      expect(entry).toMatchObject({
        type: 'ability_use',
        characterName: 'Bard',
        abilityName: 'Combat Inspiration - Defense',
        biDieRoll: DIE,
      });
      expect(typeof entry.timestamp).toBe('number');
      expect(entry.description).toContain("Goblin's attack missed!");
      expect(entry.description).toContain(`rolling ${DIE} to boost AC to ${MISS_AC + DIE}`);
      expect(entry.description).toContain(`Attack total (${ATTACK_TOTAL}) < new AC (${MISS_AC + DIE})`);
    });

    it('logs a "still hits" narrative when the AC boost is not enough', async () => {
      mockBardReads({ bardicInspirationUses: { current: 1 } });

      renderPopup({ popupHtml: biDefensePopup({ targetAc: HIT_AC }) });
      clickBiDefense();

      await waitFor(() => expect(logService.addEntry).toHaveBeenCalledTimes(1));

      const [, entry] = logService.addEntry.mock.calls[0];
      expect(entry.description).toContain('still hits');
      expect(entry.description).toContain(`${ATTACK_TOTAL} >= ${HIT_AC + DIE}`);
      expect(entry.description).not.toContain('missed');
    });
  });

  // #763 follow-on (owner ruling 2026-12-19 — the BI-defense log face, twin of
  // the #788 Q3 fix 2 for the precision-conversion face): the log's attack
  // total reads the MODE-SELECTED d20 (computeFinalRoll — advantage → higher,
  // disadvantage → lower, normal → first), never rolls[0], and never
  // fabricates a 0 for a missing die (#33b no-fabrication doctrine).
  describe('log-face attack total (mode-selected die)', () => {
    it('logs the HIGHER die under advantage when rolls[0] is the discarded lower die', async () => {
      mockBardReads({ bardicInspirationUses: { current: 1 } });
      // rolls[0] = 5 would log the discarded face (5 + 3 = 8); the mode-selected
      // face is 17 → 17 + 3 = 20 < 29, so the miss narrative carries the honest
      // total the popup itself displays.
      renderPopup({ popupHtml: biDefensePopup({ rolls: [5, 17], forcedMode: 'advantage' }) });
      clickBiDefense();

      await waitFor(() => expect(logService.addEntry).toHaveBeenCalledTimes(1));

      const [, entry] = logService.addEntry.mock.calls[0];
      expect(entry.description).toContain(`Attack total (20) < new AC (${MISS_AC + DIE})`);
      expect(entry.description).not.toContain('Attack total (8)');
    });

    it('logs the LOWER die under disadvantage when rolls[0] is the discarded higher die', async () => {
      mockBardReads({ bardicInspirationUses: { current: 1 } });
      // rolls[0] = 17 would log 20; the mode-selected face is 5 → 5 + 3 = 8 >= 4.
      renderPopup({ popupHtml: biDefensePopup({ rolls: [17, 5], forcedMode: 'disadvantage', targetAc: HIT_AC }) });
      clickBiDefense();

      await waitFor(() => expect(logService.addEntry).toHaveBeenCalledTimes(1));

      const [, entry] = logService.addEntry.mock.calls[0];
      expect(entry.description).toContain(`(8 >= ${HIT_AC + DIE})`);
      expect(entry.description).not.toContain('(20 >= 4)');
    });

    it('logs the first die under normal mode (the second stamped die is ignored)', async () => {
      mockBardReads({ bardicInspirationUses: { current: 1 } });
      // buildPopupData stamps [r1, r2] even without a forced mode; normal reads r1.
      renderPopup({ popupHtml: biDefensePopup({ rolls: [18, 4] }) });
      clickBiDefense();

      await waitFor(() => expect(logService.addEntry).toHaveBeenCalledTimes(1));

      const [, entry] = logService.addEntry.mock.calls[0];
      expect(entry.description).toContain(`Attack total (${ATTACK_TOTAL}) < new AC (${MISS_AC + DIE})`);
    });

    // #827 template law (B6-7): the Lucky-reroll single stamp IS the selected
    // face in any mode — under disadvantage the log must read the rerolled die,
    // never min(reroll, 0) = 0 (the halfling roll_equals_1 auto-reroll fires
    // while forcedMode stays 'disadvantage': buildPopupData stamps rolls: [x]).
    it('logs the REROLLED die under disadvantage — never a fabricated 0 for the absent second die', async () => {
      mockBardReads({ bardicInspirationUses: { current: 1 } });
      // The single stamped die is 14 → 14 + 3 = 17; the raw 'disadvantage' mode
      // would fabricate min(14, 0) = 0 → "Attack total (3)".
      renderPopup({ popupHtml: biDefensePopup({ rolls: [14], forcedMode: 'disadvantage', luckyRerolled: true, luckyRerollValue: 14 }) });
      clickBiDefense();

      await waitFor(() => expect(logService.addEntry).toHaveBeenCalledTimes(1));

      const [, entry] = logService.addEntry.mock.calls[0];
      expect(entry.description).toContain(`Attack total (17) < new AC (${MISS_AC + DIE})`);
      expect(entry.description).not.toContain('Attack total (3)');
    });

    it('omits the attack total — never fabricates a 0 — when the popup carries no die', async () => {
      const consoleError = silenceConsole();
      mockBardReads({ bardicInspirationUses: { current: 1 } });

      renderPopup({ popupHtml: biDefensePopup({ rolls: [] }) });
      clickBiDefense();

      // The defense itself happened (die spent, AC boosted) — the log entry
      // stands, but the arithmetic clause is omitted instead of invented.
      await waitFor(defenseResolved);
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      const [, entry] = logService.addEntry.mock.calls[0];
      expect(entry.description).toContain(`rolling ${DIE} to boost AC to ${MISS_AC + DIE}`);
      expect(entry.description).not.toContain('Attack total');
      expect(entry.description).not.toContain('(0');
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('no numeric d20/bonus'));
    });
  });

  describe('granted-state reset', () => {
    it('clears the granted die, combat options, and grantor after the defense resolves', async () => {
      mockBardReads({ bardicInspirationUses: { current: 1 } });

      renderPopup();
      clickBiDefense();

      await waitFor(defenseResolved);
      expect(setRuntimeValue).toHaveBeenCalledWith('Bard', 'bardicInspirationDie', null, 'test-campaign');
      expect(setRuntimeValue).toHaveBeenCalledWith('Bard', 'bardicInspirationCombatOptions', null, 'test-campaign');
    });
  });

  describe('failure handling', () => {
    it('still resets granted state when the campaign log write fails', async () => {
      const consoleError = silenceConsole();
      logService.addEntry.mockRejectedValueOnce(new Error('log write failed'));
      mockBardReads({ bardicInspirationUses: { current: 1 } });

      renderPopup();
      clickBiDefense();

      await waitFor(defenseResolved);
      expect(consoleError).toHaveBeenCalled();
    });

    it('refuses to act when the defense popup names no defender', async () => {
      const consoleError = silenceConsole();

      renderPopup({ popupHtml: biDefensePopup({ bardicInspirationDefenseTargetName: undefined }) });
      clickBiDefense();

      await waitFor(() => expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('No targetName')));
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });
  });
});
