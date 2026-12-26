// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CharAbilities tool-entry cells: which inventory tools appear, under which ability
// row, and with what computed bonus (proficiency, exhaustion, negative formatting).
// Click-to-roll behavior for tool entries is covered in reliableTalent /
// psiBolsteredKnack sibling tests — not re-tested here.
import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharAbilities from './CharAbilities';

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  const mockFn = vi.fn(() => ({
    popupHtml: null,
    setPopupHtml: vi.fn(),
    rollAbilityCheck: vi.fn(),
    rollSavingThrow: vi.fn(),
    rollSkillCheck: vi.fn(),
  }));
  return { default: mockFn };
});

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn(() => null),
}));

// Only these items exist in the equipment data: three Tools with abilities,
// plus a non-Tools item and Tools-without-ability must never surface.
const mockEquipment = [
  { name: "Healer's Kit", equipment_category: 'Tools', ability: 'Wisdom', utilize: 'Healing' },
  { name: "Thieves' Tools", equipment_category: 'Tools', ability: 'Dexterity', utilize: 'Pick locks' },
  { name: 'Musical Instrument (Lute)', equipment_category: 'Tools', ability: 'Charisma', utilize: 'Performance' },
  { name: 'Non-tool item', equipment_category: 'Equipment', ability: null, utilize: null },
  { name: 'Ability-less Tools', equipment_category: 'Tools', ability: null, utilize: null },
];

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadEquipment: vi.fn(() => Promise.resolve(mockEquipment)),
}));

const BASE_ABILITIES = [
  { name: 'Strength', bonus: 4, save: 6, totalScore: 14, skills: [] },
  { name: 'Dexterity', bonus: 2, save: 4, totalScore: 12, skills: [] },
  { name: 'Constitution', bonus: 1, save: 3, totalScore: 11, skills: [] },
  { name: 'Intelligence', bonus: 0, save: 0, totalScore: 10, skills: [] },
  { name: 'Wisdom', bonus: 2, save: 4, totalScore: 14, skills: [] },
  { name: 'Charisma', bonus: 0, save: 2, totalScore: 10, skills: [] },
];

// Patch only what a test needs; everything else stays at the baseline values.
function statsWith({ level = 5, toolProficiencies = [], inventory = { equipped: [], backpack: [] }, abilityBonuses = {} } = {}) {
  return {
    name: 'Test Fighter',
    level,
    proficiency: Math.floor((level - 1) / 4 + 2), // THEME 2.5: trunk PB derived from level
    abilities: BASE_ABILITIES.map(a => (
      a.name in abilityBonuses ? { ...a, bonus: abilityBonuses[a.name] } : a
    )),
    skillProficiencies: [],
    toolProficiencies,
    automation: { primalKnowledge: [], passives: [] },
    expertise: [],
    inventory,
  };
}

function ui(stats, exhaustionPenalty = 0) {
  return (
    <CharAbilities
      allAbilityScores={[
        { full_name: 'Strength', description: 'STR desc' },
        { full_name: 'Dexterity', description: 'DEX desc' },
        { full_name: 'Constitution', description: 'CON desc' },
        { full_name: 'Intelligence', description: 'INT desc' },
        { full_name: 'Wisdom', description: 'WIS desc' },
        { full_name: 'Charisma', description: 'CHA desc' },
      ]}
      playerStats={stats}
      campaignName='test-campaign'
      exhaustionPenalty={exhaustionPenalty}
      conditionEffects={{}}
      isRaging={false}
    />
  );
}

// The tool cell lives inside the row whose name cell is the ability's full name.
function abilityRow(name) {
  return within(screen.getByText(name).closest('.abilities'));
}

describe('CharAbilities tool entries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders proficient tools with ability + proficiency bonus, from both inventory lanes, deduplicated and grouped under their ability row', async () => {
    // Level 5 => proficiency = Math.floor((5-1)/4 + 2) = 3
    const stats = statsWith({
      toolProficiencies: ["Healer's Kit", "Thieves' Tools", 'Musical Instrument (Lute)'],
      inventory: {
        equipped: ["Healer's Kit", "Thieves' Tools", 'Non-tool item', 'Ability-less Tools'],
        backpack: ['Unknown Tool', "Thieves' Tools", 'Musical Instrument (Lute)'],
      },
      abilityBonuses: { Dexterity: 4, Charisma: 3 },
    });
    render(ui(stats));

    // Proficient: wis(2) + prof(3) = +5, in the Wisdom row.
    await screen.findByText("Healer's Kit (+5)");
    expect(abilityRow('Wisdom').getByText("Healer's Kit (+5)")).toBeInTheDocument();
    // Thieves' Tools in equipped AND backpack: dex(4) + prof(3) = +7, rendered once.
    expect(abilityRow('Dexterity').getByText("Thieves' Tools (+7)")).toBeInTheDocument();
    expect(screen.getAllByText("Thieves' Tools (+7)")).toHaveLength(1);
    // Backpack-only tool: cha(3) + prof(3) = +6, in the Charisma row.
    expect(abilityRow('Charisma').getByText('Musical Instrument (Lute) (+6)')).toBeInTheDocument();
    // Not in equipment data / not a Tools category / Tools without an ability:
    // never rendered.
    expect(screen.queryByText(/Unknown Tool/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Non-tool item/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ability-less Tools/)).not.toBeInTheDocument();
  });

  it('renders non-proficient tools with ability bonus only, and applies the exhaustion penalty into negative totals', async () => {
    // toolProficiencies field ABSENT ENTIRELY (not merely empty) => the source's
    // `toolProficiencies || []` guard treats it as not proficient (no PB added).
    // Dexterity lowered to -2 so both tools go negative under exhaustion 8:
    //   Healer's Kit:   wis(2)  - exhaustion(8) = -6
    //   Thieves' Tools: dex(-2) - exhaustion(8) = -10
    const stats = statsWith({
      inventory: { equipped: ["Healer's Kit", "Thieves' Tools"], backpack: [] },
      abilityBonuses: { Dexterity: -2 },
    });
    delete stats.toolProficiencies;
    render(ui(stats, 8));

    await screen.findByText("Healer's Kit (-6)");
    expect(abilityRow('Wisdom').getByText("Healer's Kit (-6)")).toBeInTheDocument();
    expect(abilityRow('Dexterity').getByText("Thieves' Tools (-10)")).toBeInTheDocument();
  });

  it('renders no tool entries when the inventory field is missing', async () => {
    const { rerender } = render(ui(statsWith({
      inventory: { equipped: ["Healer's Kit"], backpack: [] },
    })));
    // Anchor: confirms the async equipment load has rendered the tool.
    await screen.findByText("Healer's Kit (+2)");

    // Inventory field ABSENT ENTIRELY => the source's `inventory?.equipped || []`
    // guard yields no items (empty lanes take the same path, so one rerender
    // covers both).
    const noInventory = statsWith({});
    delete noInventory.inventory;
    rerender(ui(noInventory));
    await waitFor(() => {
      expect(screen.queryByText(/Healer's Kit/)).not.toBeInTheDocument();
    });
  });
});
