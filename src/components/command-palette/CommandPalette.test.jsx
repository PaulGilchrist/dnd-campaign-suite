// Command palette component (P4-01) — the overlay contract: the Ctrl/Cmd+K
// toggle, the search-and-jump activation lanes (view/entity → onNavigate,
// character → onCharacterSelect, monster/spell → reference-card overlay),
// the OWNER GATING LAW live at the component boundary (a player client fires
// NO GM-only lane GET and sees NO monster hits; spells ride for everyone),
// the monster card → spell card chain (the <em> delegation over the paper
// sheet — the P3-03 honest-match pattern), and the keyboard idiom (arrows +
// Enter + Esc, focus in on open / restored on close). Lane services and
// dataLoader are mocked at the module boundary; the REAL card components
// (MonsterStatCard via the real markdown sink, SpellCard) drive the chain
// assertions. Fixture rows are mutable module state read at call time (the
// vi.mock hoisting law — no top-level dereference inside a factory).
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CommandPalette from './CommandPalette.jsx';

// Mutable lane state read at call time.
const lanes = {
    quests: [], npcs: [], factions: [], settlements: [], dungeons: [],
    encounters: [], maps: [], sessions: [],
};
vi.mock('../../services/campaign/questsService.js', () => ({ loadQuests: vi.fn(async () => ({ quests: lanes.quests })) }));
vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn(async () => ({ npcs: lanes.npcs })) }));
vi.mock('../../services/campaign/factionsService.js', () => ({ loadFactions: vi.fn(async () => ({ factions: lanes.factions })) }));
vi.mock('../../services/campaign/settlementsService.js', () => ({ loadSettlements: vi.fn(async () => ({ settlements: lanes.settlements })) }));
vi.mock('../../services/campaign/dungeonsService.js', () => ({ loadDungeons: vi.fn(async () => ({ dungeons: lanes.dungeons })) }));
vi.mock('../../services/encounters/encountersService.js', () => ({ loadEncounters: vi.fn(async () => ({ encounters: lanes.encounters })) }));
vi.mock('../../services/maps/mapsService.js', () => ({ loadMaps: vi.fn(async () => ({ maps: lanes.maps })) }));
vi.mock('../../services/campaign/sessionsService.js', () => ({ loadSessions: vi.fn(async () => ({ sessions: lanes.sessions })) }));

// Mutable rule-data rows (monsters/spells) read at call time.
const ruleData = { monsters: [], spells: [] };
const monsterLoader = vi.fn(async () => ruleData.monsters);
const spellLoader = vi.fn(async () => ruleData.spells);
vi.mock('../../services/ui/dataLoader.js', () => ({
    loadMonsters: (...args) => monsterLoader(...args),
    loadSpells: (...args) => spellLoader(...args),
}));

import { loadQuests } from '../../services/campaign/questsService.js';
import { loadMaps } from '../../services/maps/mapsService.js';

// Trimmed REAL-row shapes (the MonsterStatCard.test.jsx fixture idiom) so the
// chain test renders the card through the REAL markdown sink.
const goblinMonster = {
    index: 'goblin', name: 'Goblin', size: 'Small', type: 'humanoid', subtype: 'goblinoid',
    alignment: 'neutral evil', armor_class: 15, armor_class_details: null, hit_points: 7,
    hit_dice: '2d6', initiative_details: null, speed: { walk: '30 ft.' },
    ability_scores: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 },
    ability_score_modifiers: { str: -1, dex: 2, con: 0, int: 0, wis: -1, cha: -1 },
    saving_throws: {}, skills: { Stealth: { modifier: 6 } },
    senses: { darkvision: '60 ft.', passive_perception: 9 }, languages: 'Common, Goblin',
    challenge_rating: '0.25', xp: 50, legendary_resistance: null,
    traits: [{ name: 'Nimble Escape', description: 'Disengage or Hide as a bonus action.' }],
    actions: [{ name: 'Scimitar', description: 'Melee Weapon Attack: +4 to hit.' }],
    reactions: [], legendary_actions: [],
};

// The chain fixture: a Spellcasting action whose description wraps Fireball
// in <em> — the 5e data's own spell-name encoding (verified against the real
// Archmage row: "<em>Fireball</em>, <em>Lightning Bolt</em> (level 7 version)").
const archmageMonster = {
    index: 'archmage', name: 'Archmage', size: 'Medium', type: 'humanoid', subtype: 'human',
    alignment: 'any evil', armor_class: 12, armor_class_details: null, hit_points: 90,
    hit_dice: '20d8', initiative_details: null, speed: { walk: '30 ft.' },
    ability_scores: { str: 6, dex: 12, con: 12, int: 20, wis: 12, cha: 12 },
    ability_score_modifiers: { str: -2, dex: 1, con: 1, int: 5, wis: 1, cha: 1 },
    saving_throws: {}, skills: { Arcana: { modifier: 9 }, History: { modifier: 9 } },
    senses: { passive_perception: 1 }, languages: 'any two',
    challenge_rating: '12', xp: 8400, legendary_resistance: 3,
    traits: [{ name: 'Archmagic', description: 'Spells ignore verbal and somatic components.' }],
    actions: [
        {
            name: 'Spellcasting',
            description: 'The archmage casts one of the following spells: <em>Fireball</em>, <em>Lightning Bolt</em> (level 7 version), and <em>Mage Hand</em>.',
            save_dc: 18, save_type: ' Intelligence',
        },
    ],
    reactions: [], legendary_actions: [],
};

const fireballSpell = {
    index: 'fireball', name: 'Fireball', level: 3, school: 'Evocation',
    casting_time: '1 action', range: '150 feet', components: ['V', 'S', 'M'],
    duration: 'Instantaneous', concentration: false, ritual: false,
    description: ['A bright streak flashes.'], higher_level: [], classes: ['Wizard'],
};
const cureWoundsSpell = {
    index: 'cure-wounds', name: 'Cure Wounds', level: 1, school: 'Evocation',
    casting_time: '1 action', range: 'Touch', components: ['V', 'S'],
    duration: 'Instantaneous', concentration: false, ritual: false,
    description: ['A creature you touch regains hit points.'], higher_level: [], classes: ['Bard', 'Cleric'],
};

const characters = [{ name: 'FeyRanger' }, { name: 'Aarakocra' }];

function renderPalette(overrides = {}) {
    const props = {
        campaignName: 'test-campaign',
        characters,
        activeCharacter: null,
        isLocalhost: true,
        campaignType: 'standard',
        onNavigate: vi.fn(),
        onCharacterSelect: vi.fn(),
        ...overrides,
    };
    const view = render(<CommandPalette {...props} />);
    return { ...view, props };
}

const ctrlK = () => fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
const searchBox = () => screen.getByRole('textbox', { name: /search the command palette/i });
const search = (value) => fireEvent.change(searchBox(), { target: { value } });

beforeEach(() => {
    vi.clearAllMocks();
    lanes.quests = []; lanes.npcs = []; lanes.factions = []; lanes.settlements = [];
    lanes.dungeons = []; lanes.encounters = []; lanes.maps = []; lanes.sessions = [];
    lanes.quests = [{ name: 'The Lost Artifact' }];
    lanes.maps = [{ name: 'POI Showcase' }];
    ruleData.monsters = [goblinMonster, archmageMonster];
    ruleData.spells = [fireballSpell, cureWoundsSpell];
});

afterEach(cleanup);

describe('open / close', () => {
    it('Ctrl+K opens from anywhere; Escape closes with no side effects', async () => {
        const { props } = renderPalette();
        expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument();
        ctrlK();
        const dialog = await screen.findByRole('dialog', { name: 'Command palette' });
        expect(dialog).toBeInTheDocument();
        // The input takes focus on open (the app modal law).
        expect(searchBox()).toHaveFocus();
        // The default digest is the go-to set: views + characters.
        expect(await screen.findByText('Sessions')).toBeInTheDocument();
        expect(screen.getByText('FeyRanger')).toBeInTheDocument();
        fireEvent.keyDown(searchBox(), { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument());
        expect(props.onNavigate).not.toHaveBeenCalled();
    });

    it('Ctrl+K toggles closed; a backdrop click closes too', async () => {
        renderPalette();
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        ctrlK();
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument());
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        fireEvent.click(document.querySelector('.palette-backdrop'));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument());
    });
});

describe('activation lanes', () => {
    it('a view hit navigates (Enter on the first match)', async () => {
        const { props } = renderPalette();
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        search('session');
        await screen.findByRole('option', { name: /Sessions/ });
        fireEvent.keyDown(searchBox(), { key: 'Enter' });
        expect(props.onNavigate).toHaveBeenCalledTimes(1);
        expect(props.onNavigate).toHaveBeenCalledWith('sessions');
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument());
    });

    it('an entity hit opens the SAME view-level door the Chronicle links open', async () => {
        const { props } = renderPalette();
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        search('Lost Artifact');
        await screen.findByRole('option', { name: /The Lost Artifact/ });
        fireEvent.click(screen.getByRole('option', { name: /The Lost Artifact/ }));
        expect(props.onNavigate).toHaveBeenCalledWith('quests');
    });

    it('a character hit rides the App select-and-open lane', async () => {
        const { props } = renderPalette();
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        search('FeyRanger');
        await screen.findByRole('option', { name: /FeyRanger/ });
        fireEvent.click(screen.getByRole('option', { name: /FeyRanger/ }));
        expect(props.onCharacterSelect).toHaveBeenCalledTimes(1);
        expect(props.onCharacterSelect).toHaveBeenCalledWith(characters[0]);
    });

    it('arrow keys move the highlight (down, up, and the wrap-around)', async () => {
        renderPalette();
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        // 'ra' matches several rows (characters + views) — enough for navigation.
        search('ra');
        const options = await screen.findAllByRole('option');
        expect(options.length).toBeGreaterThan(1);
        expect(options[0]).toHaveAttribute('aria-selected', 'true');
        fireEvent.keyDown(searchBox(), { key: 'ArrowDown' });
        await waitFor(() => {
            expect(options[0]).toHaveAttribute('aria-selected', 'false');
            expect(options[1]).toHaveAttribute('aria-selected', 'true');
        });
        fireEvent.keyDown(searchBox(), { key: 'ArrowUp' });
        await waitFor(() => expect(options[0]).toHaveAttribute('aria-selected', 'true'));
        // Wrap-around: up from the first lands on the last.
        fireEvent.keyDown(searchBox(), { key: 'ArrowUp' });
        await waitFor(() => expect(options[options.length - 1]).toHaveAttribute('aria-selected', 'true'));
    });
});

describe('the owner gating law (2027-01-01)', () => {
    it('a PLAYER client fires only the maps lane — never a GM-only GET', async () => {
        renderPalette({ isLocalhost: false });
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        await waitFor(() => expect(loadMaps).toHaveBeenCalledWith('test-campaign'));
        expect(loadQuests).not.toHaveBeenCalled();
        // GM-only views are absent from the digest.
        expect(screen.queryByText('Sessions')).not.toBeInTheDocument();
        expect(screen.queryByText('NPCs')).not.toBeInTheDocument();
        // Player-visible views ride.
        expect(screen.getByText('Chronicle')).toBeInTheDocument();
    });

    it('a PLAYER sees spell hits but NEVER monster hits', async () => {
        renderPalette({ isLocalhost: false });
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        search('Fireball');
        await screen.findByRole('option', { name: /Fireball/ });
        search('Goblin');
        // The no-matches face is honest (no monster source exists at all).
        expect(screen.getByText(/No matches/)).toBeInTheDocument();
        expect(screen.queryByRole('option', { name: /Goblin/ })).not.toBeInTheDocument();
    });

    it('a GM sees monster hits and the paper card opens read-only', async () => {
        const { props } = renderPalette();
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        search('Goblin');
        await screen.findByRole('option', { name: /Goblin/ });
        fireEvent.click(screen.getByRole('option', { name: /Goblin/ }));
        const card = await screen.findByRole('dialog', { name: /Monster reference: Goblin/ });
        expect(card).toBeInTheDocument();
        // The paper card renders the real row (name + a stat lead).
        expect(within(card).getByText('Goblin')).toBeInTheDocument();
        expect(within(card).getByText(/Armor Class/)).toBeInTheDocument();
        // Read-only: no navigation side effect.
        expect(props.onNavigate).not.toHaveBeenCalled();
        // Escape pops the card (the capture law).
        fireEvent.keyDown(document, { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('dialog', { name: /Monster reference/ })).not.toBeInTheDocument());
    });
});

describe('the monster card → spell card chain (owner 2027-01-01)', () => {
    it('clicking an <em> spell name on the paper card opens the SpellCard on top; Escape peels back', async () => {
        renderPalette();
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        search('Archmage');
        await screen.findByRole('option', { name: /Archmage/ });
        fireEvent.click(screen.getByRole('option', { name: /Archmage/ }));
        const monsterCard = await screen.findByRole('dialog', { name: /Monster reference: Archmage/ });

        // The real markdown sink rendered the Spellcasting prose — find the
        // <em>Fireball</em> node inside the paper sheet.
        const em = await waitFor(() => {
            const node = within(monsterCard).getByText('Fireball');
            expect(node.tagName).toBe('EM');
            return node;
        });
        fireEvent.click(em);

        // The SpellCard stacks on top.
        const spellCard = await screen.findByRole('dialog', { name: /Spell reference: Fireball/ });
        expect(within(spellCard).getByRole('heading', { name: 'Fireball' })).toBeInTheDocument();
        expect(within(spellCard).getByText('Evocation')).toBeInTheDocument();

        // Escape peels the spell card — the monster card is still there.
        fireEvent.keyDown(document, { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('dialog', { name: /Spell reference/ })).not.toBeInTheDocument());
        expect(screen.getByRole('dialog', { name: /Monster reference: Archmage/ })).toBeInTheDocument();

        // Escape again closes the stack.
        fireEvent.keyDown(document, { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('dialog', { name: /Monster reference/ })).not.toBeInTheDocument());
    });

    it('an <em> that is NOT a known spell stays plain ink — never a dead door', async () => {
        ruleData.monsters = [{
            ...archmageMonster,
            index: 'unknown-caster',
            name: 'Unknown Caster',
            actions: [{ name: 'Spellcasting', description: 'It casts <em>Not A Real Spell</em> somehow.' }],
        }];
        renderPalette();
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        search('Unknown Caster');
        await screen.findByRole('option', { name: /Unknown Caster/ });
        fireEvent.click(screen.getByRole('option', { name: /Unknown Caster/ }));
        const card = await screen.findByRole('dialog', { name: /Monster reference: Unknown Caster/ });
        const em = within(card).getByText('Not A Real Spell');
        expect(em.tagName).toBe('EM');
        fireEvent.click(em);
        expect(screen.queryByRole('dialog', { name: /Spell reference/ })).not.toBeInTheDocument();
    });
});

describe('fail-soft + caps at the component boundary', () => {
    it('a dead lane leg contributes no hits and never crashes the palette', async () => {
        loadQuests.mockRejectedValueOnce(new Error('boom'));
        renderPalette();
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        search('Lost Artifact');
        await waitFor(() => expect(screen.getByText(/No matches/)).toBeInTheDocument());
        // The other legs still work in the same session.
        search('POI Showcase');
        await screen.findByRole('option', { name: /POI Showcase/ });
    });

    it('the group cap bites with an honest "keep typing" note', async () => {
        // Ten same-group spell hits — the group cap (8) bounds the list and
        // the truncation note says so (a silent cut would hide hits).
        ruleData.spells = Array.from({ length: 10 }, (_, i) => ({
            index: `probe-${i}`, name: `Probe Spell ${i}`, level: 1, school: 'Evocation',
            casting_time: '1 action', range: 'Self', components: ['V'], duration: 'Instantaneous',
            description: [], higher_level: [], classes: [],
        }));
        renderPalette();
        ctrlK();
        await screen.findByRole('dialog', { name: 'Command palette' });
        search('Probe Spell');
        const options = await screen.findAllByRole('option');
        expect(options).toHaveLength(8);
        expect(screen.getByText(/Showing the top 8 of 10/)).toBeInTheDocument();
    });
});