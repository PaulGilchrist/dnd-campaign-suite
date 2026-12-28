// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:36:07
// Item 4 monster print card contract: the printed face is the monsters.json
// row verbatim — standard 5e stat-block lines (each a lead/value pair), the
// ability grid, CR/XP, and the traits/actions/reactions/legendary sections —
// with live-combat overlays absent BY CONSTRUCTION (the card reads no runtime
// store). The fixture is the TRIMMED REAL /data/monsters.json Goblin row,
// keeping the fields the real row leaves null (armor_class_details,
// initiative_details) and the canonical { modifier } skill key, so the tests
// pin the shapes production rows actually carry.
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import MonsterStatCard from './MonsterStatCard.jsx';

const goblin = {
  index: 'goblin',
  name: 'Goblin',
  size: 'Small',
  type: 'humanoid',
  subtype: 'goblinoid',
  alignment: 'neutral evil',
  armor_class: 15,
  armor_class_details: null, // real goblin row: null -> bare-AC fallback (434/636 rows)
  hit_points: 7,
  hit_dice: '2d6',
  initiative_details: null, // real goblin row: null -> no Initiative line (420/636 rows author one)
  speed: { walk: '30 ft.' },
  ability_scores: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 },
  ability_score_modifiers: { str: -1, dex: 2, con: 0, int: 0, wis: -1, cha: -1 },
  saving_throws: {},
  skills: { Stealth: { modifier: 6 } }, // canonical monsters.json skill key
  senses: { darkvision: '60 ft.', passive_perception: 9 },
  languages: 'Common, Goblin',
  challenge_rating: '0.25',
  xp: 50,
  legendary_resistance: null,
  traits: [
    { name: 'Nimble Escape', description: 'The goblin can take the Disengage or Hide action as a bonus action on each of its turns.' },
  ],
  actions: [
    { name: 'Scimitar', description: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target.' },
    { name: 'Shortbow', description: 'Ranged Weapon Attack: +4 to hit, range 80/320 ft.' },
  ],
  reactions: [],
  legendary_actions: [],
};

// Rule rows render as <lead>&nbsp;<value>; normalize the nbsp so a whole row
// can be asserted as ONE paired string (the lead AND its value together).
const paperText = container => container.textContent.replace(/\u00a0/g, ' ');

describe('MonsterStatCard', () => {
  afterEach(cleanup);

  it('prints the identity block: name, size/type/subtype, alignment', () => {
    render(<MonsterStatCard monster={goblin} />);
    expect(screen.getByText('Goblin')).toBeInTheDocument();
    expect(screen.getByText('Small humanoid (goblinoid), neutral evil')).toBeInTheDocument();
  });

  it('prints each authored rule line as one lead/value pair; unauthored and empty lines stay off the page', () => {
    const first = render(<MonsterStatCard monster={goblin} />);
    const text = paperText(first.container);
    expect(text).toContain('Armor Class 15'); // details null on the real row -> bare AC
    expect(text).toContain('Hit Points 7 (2d6)');
    expect(text).toContain('Speed 30 ft.');
    expect(text).toContain('Skills Stealth +6');
    expect(text).toContain('Senses darkvision 60 ft., passive Perception 9');
    expect(text).toContain('Languages Common, Goblin');
    expect(text).toContain('Challenge 1/4 (50 XP)');
    expect(text).not.toContain('Initiative'); // unauthored initiative_details: no line
    expect(text).not.toContain('Saving Throws'); // empty saves map: no line
    cleanup();

    // The two details fields are null on the real goblin but authored on many
    // real rows — when present they replace the bare values verbatim.
    const second = render(<MonsterStatCard monster={{ ...goblin, armor_class_details: '15 (studded leather, shield)', initiative_details: '+2' }} />);
    const detailText = paperText(second.container);
    expect(detailText).toContain('Armor Class 15 (studded leather, shield)');
    expect(detailText).toContain('Initiative +2');
  });

  it('prints the six-cell ability grid, each score paired with its signed modifier', () => {
    const { container } = render(<MonsterStatCard monster={goblin} />);
    const cells = [...container.querySelectorAll('.handout-ability')];
    expect(cells).toHaveLength(6);
    const expected = [
      ['STR', '8', '-1'],
      ['DEX', '14', '+2'],
      ['CON', '10', '+0'],
      ['INT', '10', '+0'],
      ['WIS', '8', '-1'],
      ['CHA', '8', '-1'],
    ];
    for (const [label, score, mod] of expected) {
      const cell = cells.find(c => c.textContent.includes(label));
      expect(cell, `${label} cell`).toBeTruthy();
      expect(cell.textContent).toContain(score);
      expect(cell.textContent).toContain(mod);
    }
  });

  it('trait/action sections and legendary resistance earn their place only when the row authors them', () => {
    const first = render(<MonsterStatCard monster={goblin} />);
    const firstText = first.container.textContent;
    expect(firstText).toContain('Nimble Escape');
    expect(firstText).toContain('Scimitar');
    expect(firstText).toContain('Shortbow');
    expect(firstText).not.toContain('Reactions');
    expect(firstText).not.toContain('Legendary Actions');
    expect(firstText).not.toContain('Legendary Resistance'); // null on the real row
    cleanup();

    const second = render(<MonsterStatCard monster={{
      ...goblin,
      legendary_actions: [{ name: 'Fury', description: 'One rush.' }],
      legendary_resistance: 3,
    }} />);
    expect(second.container.textContent).toContain('Legendary Actions');
    expect(second.container.textContent).toContain('Fury');
    expect(paperText(second.container)).toContain('Legendary Resistance 3/Day');
  });

  it('unknown monster prints an honest empty face', () => {
    const { container } = render(<MonsterStatCard monster={null} />);
    expect(container.textContent).toContain('No monster data to print');
  });
});