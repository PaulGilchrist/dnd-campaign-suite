// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EffectAdder from './EffectAdder.jsx';

// Lane: CREATURES-selection UI — how the `creatures` prop composes the
// effects-tab "Source (who caused this)" dropdown (exact census BY NAME).
// NOT owned here: tab/overlay machinery (rendering.test.jsx), config field
// defaults + onApply payload flow incl. source byte mapping and custom
// "Other…" input (effects-config.test.jsx), conditions dispatch (#856),
// concentration dispatch (#855), handler write-side landing (#839).
// Old -> new: sort + filter-nullish + dedupe + special-chars censuses ->
// single exact-option census (#1); empty/undefined/null honesty kept (#2,
// modal-open tripwire now reads the accessible header, not the .ea-modal
// class); whitespace-name truthiness characterization removed (impl detail of
// `.filter(Boolean)`, not authored game data).

const sourceSelect = () =>
  // Name-scoped query also pins that the select is labelled by its field text.
  screen.getByRole('combobox', { name: /Source \(who caused this\)/ });

const openGoadSourceConfig = () => {
  // 'Goad' declares fields: ['source'] — the only combobox in the config view.
  fireEvent.click(screen.getByRole('button', { name: 'Goad' }));
};

const sourceOptionValues = () => Array.from(sourceSelect().options).map(o => o.value);

describe('EffectAdder - creatures populate the source dropdown', () => {
  let props;

  beforeEach(() => {
    props = {
      targetName: 'Goblin',
      initialTab: 'effects',
      onCancel: vi.fn(),
      onApply: vi.fn(),
    };
  });

  it('lists unique creature names alphabetically, dropping nameless entries, with no source preselected', () => {
    render(
      <EffectAdder
        {...props}
        creatures={[
          { name: 'Zombie' },
          { name: 'Bob' },
          { name: 'Alice' },
          { name: 'Alice' }, // duplicate collapses to one option
          { name: null }, // nameless entries are dropped
          { name: undefined },
          { name: '' },
          { name: "Dreadnought's Bane" }, // special characters pass through
          { name: 'Elf-Prince' },
        ]}
      />
    );
    openGoadSourceConfig();

    const select = sourceSelect();
    expect(sourceOptionValues()).toEqual([
      '',
      'Alice',
      'Bob',
      "Dreadnought's Bane",
      'Elf-Prince',
      'Zombie',
      '__other__',
    ]);
    // Option labels show the creature name byte-for-byte.
    expect(Array.from(select.options).map(o => o.textContent)).toEqual([
      'Select source…',
      'Alice',
      'Bob',
      "Dreadnought's Bane",
      'Elf-Prince',
      'Zombie',
      'Other…',
    ]);
    // No authored default source for Goad — nothing preselected.
    expect(select).toHaveValue('');
  });

  it.each([
    ['an empty array', []],
    ['undefined', undefined],
    ['null', null],
  ])('renders the modal and offers only placeholder options when creatures is %s', (_label, creatures) => {
    render(<EffectAdder {...props} creatures={creatures} />);
    openGoadSourceConfig();
    // Positive tripwire: the modal header still names the target (crash-guard).
    expect(screen.getByRole('heading', { name: 'Goblin' })).toBeInTheDocument();
    expect(sourceOptionValues()).toEqual(['', '__other__']);
  });

  // Owner ruling 2026-11-10 (improve gate-away-condition-add): AWAY creatures
  // are excluded from every GM manual-add candidate list — the modal reuses the
  // automated lanes' presence predicate (isCreaturePresent, playbook §13 law).
  // The filter lives in EffectAdder itself, so every opener inherits it.
  it('drops AWAY player rows from the source candidates (presence law)', () => {
    render(
      <EffectAdder
        {...props}
        creatures={[
          { name: 'Alice', type: 'player' },
          { name: 'Bo', type: 'player', away: false },
          { name: 'Bob', type: 'player', away: true },
          { name: 'Bob (Second Turn)', type: 'player', away: true, secondTurn: true, holderName: 'Bob' },
          { name: 'Goblin', type: 'npc' }, // NPCs are always present (flag is player-only)
        ]}
      />
    );
    openGoadSourceConfig();

    expect(sourceOptionValues()).toEqual(['', 'Alice', 'Bo', 'Goblin', '__other__']);
  });
});
