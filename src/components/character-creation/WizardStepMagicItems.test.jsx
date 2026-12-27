// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:06:02
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import WizardStepMagicItems from './WizardStepMagicItems.jsx';

// Item fixtures: verbatim values from public/data/magic-items.json, trimmed to
// the fields this step reads. Only Amulet of Health's description is asserted
// (by the expand test); the others are trimmed at paragraph boundaries.
const AMULET_OF_HEALTH = {
  index: 'amulet_of_health',
  name: 'Amulet of Health',
  type: 'Amulet',
  rarity: 'rare',
  price: 2500,
  requiresAttunement: true,
  description:
    '<p>Wondrous item, Rare (requires attunement), 1 lb.</p><p>Your Constitution score is 19 while you wear this amulet. It has no effect on you if your Constitution is already 19 or higher without it.</p>',
};
const BAG_OF_HOLDING = {
  index: 'bag_of_holding',
  name: 'Bag of Holding',
  type: 'Wondrous Item',
  rarity: 'uncommon',
  price: 300,
  requiresAttunement: false,
  description:
    '<p>Wondrous item, Uncommon</p><p>This bag has an interior space considerably larger than its outside dimensions.</p>',
};
const BOOTS_OF_SPEED = {
  index: 'boots_of_speed',
  name: 'Boots of Speed',
  type: 'Wondrous Item',
  rarity: 'rare',
  price: 2500,
  requiresAttunement: true,
  description:
    "<p>Wondrous item, rare (requires attunement)</p><p>While you wear these boots, you can take a Bonus Action to click the boots' heels together.</p>",
};
const CLOAK_OF_PROTECTION = {
  index: 'cloak_of_protection',
  name: 'Cloak of Protection',
  type: 'Wondrous Item',
  rarity: 'uncommon',
  price: 300,
  requiresAttunement: true,
  description:
    '<p>Wondrous item, uncommon (requires attunement)</p><p>You gain a +1 bonus to Armor Class and saving throws while you wear this cloak.</p>',
};
const RING_OF_SPELL_STORING = {
  index: 'ring_of_spell_storing',
  name: 'Ring of Spell Storing',
  type: 'Ring',
  rarity: 'rare',
  price: 2500,
  requiresAttunement: true,
  description:
    'This ring stores spells cast into it, holding them until the attuned wearer uses them.',
};
const RING_OF_PROTECTION = {
  index: 'ring_of_protection',
  name: 'Ring of Protection',
  type: 'Ring',
  rarity: 'rare',
  price: 2500,
  requiresAttunement: true,
  description:
    'You gain a +1 bonus to Armor Class and saving throws while wearing this ring.',
};
const WAND_OF_MAGIC_MISSILES = {
  index: 'wand_of_magic_missiles',
  name: 'Wand of Magic Missiles',
  type: 'Wand',
  rarity: 'uncommon',
  price: 300,
  requiresAttunement: false,
  description:
    "This wand has 7 charges. While holding it, you can expend no more than 3 charges to cast Magic Missile from it.",
};

// Every attuned fixture on disk that the base-limit tests need.
const FOUR_ATTUNED = [AMULET_OF_HEALTH, BOOTS_OF_SPEED, CLOAK_OF_PROTECTION, RING_OF_SPELL_STORING];
const FIVE_ATTUNED = [...FOUR_ATTUNED, RING_OF_PROTECTION];
const ALL_FIXTURE_ITEMS = [...FIVE_ATTUNED, BAG_OF_HOLDING, WAND_OF_MAGIC_MISSILES];

// A stored custom entry: inventory.magicItems holds full objects (no index, no
// price key) alongside catalog name strings.
const STORMCALLER = {
  name: 'Stormcaller Blade',
  type: 'Weapon',
  rarity: 'rare',
  requiresAttunement: true,
  description: 'A sentient longsword that hums before a storm.',
  custom: true,
};

const names = (items) => items.map((i) => i.name);
const indexes = (items) => items.map((i) => i.index);

// classSubtypes shape produced by useWizardData.js:
// 5e   → subtypes: cls.subclasses (Use Magic Device nested under class_levels[])
// 2024 → subtypes: cls.subclasses || cls.majors (features[] flat) — CLA-374.
// Feature entries verbatim from public/data/classes.json + public/data/2024/classes.json.
const thief5e = {
  name: 'Thief',
  class_levels: [
    {
      level: 13,
      features: [
        {
          name: 'Use Magic Device',
          level: 13,
          prerequisites: [],
          description:
            'You have learned enough about the workings of magic that you can improvise the use of items even when they are not intended for you.',
          automation: { type: 'use_magic_device', attunementLimit: 4 },
        },
      ],
    },
  ],
};
const thief2024 = {
  name: 'Thief',
  subtitle: 'Hunt for Treasure as a Classic Adventurer',
  features: [
    {
      name: 'Use Magic Device',
      level: 13,
      description:
        'Attunement: attune to up to 4 magic items at once.',
      automation: { type: 'use_magic_device', attunementLimit: 4 },
    },
  ],
};
const assassin5e = {
  name: 'Assassin',
  class_levels: [
    {
      level: 3,
      features: [
        {
          name: 'Assassinate',
          level: 3,
          prerequisites: [],
          description:
            "You are at your deadliest when you get the drop on your enemies.",
        },
      ],
    },
  ],
};
const rogueSubtypes = (subclass) => [{ className: 'Rogue', subtypes: [subclass] }];

// Fresh props per test (#362).
const magicItemsProps = ({
  selected = [],
  allItems = [BAG_OF_HOLDING, AMULET_OF_HEALTH],
  classData,
  classSubtypes,
  level,
} = {}) => ({
  stepNumber: 15,
  formData: {
    ...(classData ? { class: classData } : {}),
    ...(level ? { level } : {}),
    inventory: { magicItems: selected },
  },
  allMagicItems: allItems,
  ruleset: '5e',
  classSubtypes,
  onArrayFieldChange: vi.fn(),
});

describe('WizardStepMagicItems', () => {
  describe('attunement limit and warnings', () => {
    // The warning fires only when attunementItems.length > maxAttunement, so
    // the 'at the limit' row fails if > becomes >= (mutation-checked 2026-10-18).
    it.each([
      [
        'warns with exact count text when 4 attuned exceed the base limit of 3',
        names(FOUR_ATTUNED),
        FOUR_ATTUNED,
        'You have selected 4 items requiring attunement, but a character can only attune to a maximum of 3 items.',
      ],
      ['stays silent at exactly the limit of 3', names(FOUR_ATTUNED.slice(0, 3)), FOUR_ATTUNED, null],
      [
        'counts only attuned items (3 attuned + 1 non-attuned is silent)',
        [...names(FOUR_ATTUNED.slice(0, 3)), 'Bag of Holding'],
        [...FOUR_ATTUNED, BAG_OF_HOLDING],
        null,
      ],
    ])('base limit — %s', (_case, selected, allItems, warningText) => {
      render(<WizardStepMagicItems {...magicItemsProps({ selected, allItems })} />);
      if (warningText) {
        expect(screen.getByText(warningText)).toBeInTheDocument();
      } else {
        expect(screen.queryByText(/requiring attunement, but/)).not.toBeInTheDocument();
      }
    });

    // CLA-374: Use Magic Device (Thief lv13+) raises the cap 3 → 4. Distinct
    // branches: 5e nested class_levels gate, 2024 flat features gate,
    // class.subclass vs class.major naming, and each fall-through to base 3.
    it.each([
      [
        '5e nested class_levels raises cap to 4 (Thief lv13, 5 attuned)',
        { name: 'Rogue', subclass: { name: 'Thief' } },
        rogueSubtypes(thief5e),
        13,
        names(FIVE_ATTUNED),
        'You have selected 5 items requiring attunement, but a character can only attune to a maximum of 4 items.',
      ],
      [
        '5e nested below lv13 stays at 3',
        { name: 'Rogue', subclass: { name: 'Thief' } },
        rogueSubtypes(thief5e),
        12,
        names(FOUR_ATTUNED),
        'You have selected 4 items requiring attunement, but a character can only attune to a maximum of 3 items.',
      ],
      [
        '2024 flat features under class.subclass raises cap (lv20, 4 attuned silent)',
        { name: 'Rogue', subclass: { name: 'Thief' } },
        rogueSubtypes(thief2024),
        20,
        names(FOUR_ATTUNED),
        null,
      ],
      [
        '2024 flat features under class.major naming raises cap (lv13, 4 attuned silent)',
        { name: 'Rogue', major: { name: 'Thief' } },
        rogueSubtypes(thief2024),
        13,
        names(FOUR_ATTUNED),
        null,
      ],
      [
        '2024 flat below lv13 stays at 3',
        { name: 'Rogue', subclass: { name: 'Thief' } },
        rogueSubtypes(thief2024),
        12,
        names(FOUR_ATTUNED),
        'You have selected 4 items requiring attunement, but a character can only attune to a maximum of 3 items.',
      ],
      [
        'subclass without Use Magic Device stays at 3',
        { name: 'Rogue', subclass: { name: 'Assassin' } },
        rogueSubtypes(assassin5e),
        20,
        names(FOUR_ATTUNED),
        'You have selected 4 items requiring attunement, but a character can only attune to a maximum of 3 items.',
      ],
      [
        'class not present in classSubtypes stays at 3',
        { name: 'Wizard', subclass: { name: 'Thief' } },
        rogueSubtypes(thief5e),
        20,
        names(FOUR_ATTUNED),
        'You have selected 4 items requiring attunement, but a character can only attune to a maximum of 3 items.',
      ],
      [
        'classSubtypes not yet loaded stays at 3',
        { name: 'Rogue', subclass: { name: 'Thief' } },
        undefined,
        20,
        names(FOUR_ATTUNED),
        'You have selected 4 items requiring attunement, but a character can only attune to a maximum of 3 items.',
      ],
    ])(
      'Use Magic Device cap — %s',
      (_case, classData, classSubtypes, level, selected, warningText) => {
        render(
          <WizardStepMagicItems
            {...magicItemsProps({ selected, allItems: FIVE_ATTUNED, classData, level, classSubtypes })}
          />
        );
        if (warningText) {
          expect(screen.getByText(warningText)).toBeInTheDocument();
        } else {
          expect(screen.queryByText(/requiring attunement, but/)).not.toBeInTheDocument();
        }
      }
    );

    // Selections may store item indexes; the warning lookup matches either
    // `i.name === itemNameOrObj` or `i.index === itemNameOrObj`.
    it('counts selected items matched by index, not only by name', () => {
      render(
        <WizardStepMagicItems
          {...magicItemsProps({ selected: indexes(FOUR_ATTUNED), allItems: FOUR_ATTUNED })}
        />
      );
      expect(
        screen.getByText(
          'You have selected 4 items requiring attunement, but a character can only attune to a maximum of 3 items.'
        )
      ).toBeInTheDocument();
    });

    // Custom entries are stored as full objects in inventory.magicItems; the
    // attunement counter reads each object's OWN requiresAttunement flag, so
    // both directions must hold: an attuned custom object counts, a
    // non-attuned one does not.
    it('counts custom objects toward the attunement limit by their own attunement flag', () => {
      const NON_ATTUNED_CUSTOM = {
        name: 'Gloves of Some Sorting',
        type: 'Wondrous Item',
        rarity: 'uncommon',
        requiresAttunement: false,
        description: 'No attunement required.',
        custom: true,
      };

      const { unmount } = render(
        <WizardStepMagicItems
          {...magicItemsProps({
            selected: [...names(FOUR_ATTUNED.slice(0, 3)), STORMCALLER],
            allItems: FOUR_ATTUNED,
          })}
        />
      );
      // 3 catalog attuned + 1 attuned custom object = 4 → the custom entry counts.
      expect(
        screen.getByText(
          'You have selected 4 items requiring attunement, but a character can only attune to a maximum of 3 items.'
        )
      ).toBeInTheDocument();

      unmount();
      render(
        <WizardStepMagicItems
          {...magicItemsProps({
            selected: [...names(FOUR_ATTUNED.slice(0, 3)), NON_ATTUNED_CUSTOM],
            allItems: FOUR_ATTUNED,
          })}
        />
      );
      // 3 catalog attuned + 1 non-attuned custom object = 3 → at the limit, silent.
      expect(screen.queryByText(/requiring attunement, but/)).not.toBeInTheDocument();
    });
  });

  describe('step chrome', () => {
    // Locks the props this step wires into SelectableList (title, placeholder,
    // type filter field, result label, loading copy); SelectableList's own
    // generic behavior is locked in SelectableList.test.jsx.
    it('wires title, search box, Item Type filter options, result count, and loading message', () => {
      const { unmount } = render(
        <WizardStepMagicItems {...magicItemsProps({ allItems: ALL_FIXTURE_ITEMS })} />
      );
      expect(screen.getByRole('heading', { name: 'Step 15: Magic Items' })).toBeInTheDocument();
      expect(screen.getByPlaceholderText('Search magic items...')).toBeInTheDocument();
      const typeSelect = screen.getByLabelText('Item Type');
      expect(Array.from(typeSelect.options).map((o) => o.value)).toEqual([
        'All',
        'Amulet',
        'Ring',
        'Wand',
        'Wondrous Item',
      ]);
      expect(screen.getByText(`Showing ${ALL_FIXTURE_ITEMS.length} magic items`)).toBeInTheDocument();

      unmount();
      render(<WizardStepMagicItems {...magicItemsProps({ allItems: [] })} />);
      expect(screen.getByText('Magic item data not yet loaded. Please try again.')).toBeInTheDocument();
    });
  });

  describe('item row contract', () => {
    it('renders type/rarity/attunement badges, omits the badge for non-attuned items, and expands the description in place', () => {
      render(
        <WizardStepMagicItems
          {...magicItemsProps({ allItems: [AMULET_OF_HEALTH, BAG_OF_HOLDING] })}
        />
      );

      const amuletRow = screen.getByText('Amulet of Health').closest('.magic-item');
      expect(within(amuletRow).getByText('Amulet')).toBeInTheDocument();
      expect(within(amuletRow).getByText('rare')).toBeInTheDocument();
      expect(within(amuletRow).getByText('requires attunement')).toBeInTheDocument();

      const bagRow = screen.getByText('Bag of Holding').closest('.magic-item');
      expect(within(bagRow).getByText('Wondrous Item')).toBeInTheDocument();
      expect(within(bagRow).getByText('uncommon')).toBeInTheDocument();
      expect(within(bagRow).queryByText('requires attunement')).not.toBeInTheDocument();

      expect(document.querySelector('.magic-item-description')).not.toBeInTheDocument();
      fireEvent.click(within(amuletRow).getByRole('button', { name: 'Show More' }));
      expect(amuletRow.querySelector('.magic-item-description')).toHaveTextContent(
        'Your Constitution score is 19 while you wear this amulet.'
      );
      fireEvent.click(within(amuletRow).getByRole('button', { name: 'Show Less' }));
      expect(amuletRow.querySelector('.magic-item-description')).not.toBeInTheDocument();
    });
  });

  describe('price badge', () => {
    // Catalog items carry `price` from public/data/magic-items.json (DMG p.135
    // rarity pricing guidance). null = artifact -> "Priceless" (owner ruling:
    // the DMG gives artifacts no gp value). Custom items have no price key at
    // all -> no badge renders. All three branches in one render.
    const PRICED = {
      index: 'ring_of_prototyp',
      name: 'Ring of Prototyp',
      type: 'Ring',
      rarity: 'rare',
      price: 2500,
      requiresAttunement: false,
      description: 'A test ring with a numeric price.',
    };
    const PRICELESS = {
      index: 'hand_of_vecna_like',
      name: 'Hand of Vecna-like',
      type: 'Wondrous Item',
      rarity: 'artifact',
      price: null,
      requiresAttunement: true,
      description: 'A test artifact with no gp value.',
    };

    it('renders numeric gp, "Priceless" for a null price, and no badge when the item carries no price', () => {
      render(
        <WizardStepMagicItems
          {...magicItemsProps({ selected: [STORMCALLER], allItems: [PRICED, PRICELESS] })}
        />
      );

      const pricedRow = screen.getByText('Ring of Prototyp').closest('.magic-item');
      expect(within(pricedRow).getByText('2,500 gp')).toHaveClass('magic-item-price');

      const pricelessRow = screen.getByText('Hand of Vecna-like').closest('.magic-item');
      expect(within(pricelessRow).getByText('Priceless')).toHaveClass('magic-item-price');

      const customRow = screen.getByText('Stormcaller Blade').closest('.magic-item');
      expect(within(customRow).queryByText(/\d+ gp|Priceless/)).not.toBeInTheDocument();
    });
  });

  describe('selection', () => {
    // Exact onChange payload on the step's own fieldName. Checkbox identity via
    // row query, not bare checkboxes[i] (#289 lane). Catalog rows deselect
    // instantly; the custom-row confirm guard is locked in the sibling
    // custom-untick-guard test file.
    it.each([
      [
        'adds an unselected item to the end of the current selection',
        ['Bag of Holding'],
        'Amulet of Health',
        ['Bag of Holding', 'Amulet of Health'],
      ],
      [
        'removes a selected item, keeping the rest',
        ['Amulet of Health', 'Bag of Holding'],
        'Bag of Holding',
        ['Amulet of Health'],
      ],
    ])('checkbox toggle — %s', (_case, selected, clickedName, expectedPayload) => {
      const props = magicItemsProps({ selected, allItems: [AMULET_OF_HEALTH, BAG_OF_HOLDING] });
      render(<WizardStepMagicItems {...props} />);

      const checkbox = screen
        .getByText(clickedName)
        .closest('.magic-item')
        .querySelector('.list-item-checkbox-trigger');
      // 'list-item-checkbox' is a static class, so lock the state via 'checked'.
      expect(checkbox.classList.contains('checked')).toBe(selected.includes(clickedName));

      fireEvent.click(checkbox);
      expect(props.onArrayFieldChange).toHaveBeenCalledTimes(1);
      expect(props.onArrayFieldChange).toHaveBeenCalledWith('inventory.magicItems', expectedPayload);
    });
  });

  describe('custom magic items', () => {
    // CustomMagicItemModal has no test file of its own — its validation and
    // save flow is locked here through the step's wiring.
    it('opens the custom item modal from the Add button and writes a full custom object on save', () => {
      const props = magicItemsProps();
      render(<WizardStepMagicItems {...props} />);
      fireEvent.click(screen.getByRole('button', { name: /Add Custom Magic Item/ }));

      fireEvent.change(screen.getByLabelText(/Name \*/), { target: { value: 'Stormcaller Blade' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add Item' }));

      expect(props.onArrayFieldChange).toHaveBeenCalledWith('inventory.magicItems', [
        {
          name: 'Stormcaller Blade',
          type: 'Wondrous Item',
          rarity: 'uncommon',
          requiresAttunement: false,
          description: '',
          custom: true,
        },
      ]);
      expect(screen.queryByLabelText(/Name \*/)).not.toBeInTheDocument();
    });

    // Both collision copies come from the step's getNameConflict: catalog
    // collisions and custom-vs-custom collisions are distinct situations, and
    // none of them may write to the draft.
    it.each([
      ['an empty name', '', 'A name is required.'],
      [
        'a catalog name, case-insensitively',
        'bag of holding',
        /"Bag of Holding" is an official magic item and already exists in the item catalog/,
      ],
      [
        'another custom item name, case-insensitively',
        'stormcaller blade',
        'A custom item named "stormcaller blade" already exists.',
      ],
    ])('refuses to save with — %s', (_case, typedName, expectedError) => {
      const props = magicItemsProps({ selected: [STORMCALLER] });
      render(<WizardStepMagicItems {...props} />);
      fireEvent.click(screen.getByRole('button', { name: /Add Custom Magic Item/ }));

      if (typedName) {
        fireEvent.change(screen.getByLabelText(/Name \*/), { target: { value: typedName } });
      }
      fireEvent.click(screen.getByRole('button', { name: 'Add Item' }));

      expect(screen.getByText(expectedError)).toBeInTheDocument();
      expect(props.onArrayFieldChange).not.toHaveBeenCalled();
    });

    // Click behavior is locked elsewhere (catalog instant deselect in the
    // `selection` describe; custom confirm modal in the sibling
    // custom-untick-guard file) — this test only locks the affordance copy:
    // the summary fieldnote beside the Add button and each row kind's
    // checkbox title (QA improve 2026-11-08 EL).
    it('locks the custom-item affordance copy: summary fieldnote and per-row checkbox titles', () => {
      render(
        <WizardStepMagicItems
          {...magicItemsProps({ selected: ['Bag of Holding', STORMCALLER] })}
        />
      );

      const summary = document.querySelector('.magic-item-custom-summary');
      const note = within(summary).getByText(
        /Custom items live on this character only — they are not added to a campaign-wide item registry\./
      );
      expect(note).toHaveClass('field-description');
      expect(note.textContent).toMatch(/Untick a selected row's checkbox to remove it\./);
      expect(within(summary).getByRole('button', { name: /Add Custom Magic Item/ })).toBeInTheDocument();

      const titleOf = (name) =>
        screen
          .getByText(name)
          .closest('.magic-item')
          .querySelector('.list-item-checkbox-trigger')
          .getAttribute('title');

      expect(titleOf('Bag of Holding')).toBe('Un-tick to remove Bag of Holding');
      expect(titleOf('Stormcaller Blade')).toBe('Un-tick to remove Stormcaller Blade');
      expect(titleOf('Amulet of Health')).toBe('Select Amulet of Health');
    });

    it('Edit reopens the modal prefilled and saving replaces the entry in place', () => {
      const props = magicItemsProps({ selected: ['Bag of Holding', STORMCALLER], allItems: [BAG_OF_HOLDING] });
      render(<WizardStepMagicItems {...props} />);

      const row = screen.getByText('Stormcaller Blade').closest('.magic-item');
      fireEvent.click(within(row).getByRole('button', { name: /Edit/ }));
      expect(screen.getByLabelText(/Name \*/)).toHaveValue('Stormcaller Blade');
      expect(screen.getByLabelText(/Description/)).toHaveValue(STORMCALLER.description);

      fireEvent.change(screen.getByLabelText(/Description/), { target: { value: 'Revised text.' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
      expect(props.onArrayFieldChange).toHaveBeenCalledWith('inventory.magicItems', [
        'Bag of Holding',
        { ...STORMCALLER, description: 'Revised text.' },
      ]);
    });
  });
});
