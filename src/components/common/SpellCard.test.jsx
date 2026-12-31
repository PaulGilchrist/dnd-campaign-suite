// SpellCard (P4-01) — the shared read-only spell reference card. Pins the
// field contract (the spells.json row verbatim, honest em-dashes for missing
// fields), the level-badge law (level 0 = Cantrip; ordinals with the
// 11th/12th/13th exceptions), the description sink (the 5e description
// carries inline <br/> markup that survives sanitizeHtml; an attack vector
// goes inert — the ONE-sink law), and the higher-levels/classes blocks.
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import SpellCard from './SpellCard.jsx';

// A trimmed REAL /data/spells.json Fireball row — the shapes production rows
// actually carry (description as a list of HTML fragments, components as a
// letter list, higher_level as a paragraph list).
const fireball = {
    index: 'fireball',
    name: 'Fireball',
    level: 3,
    school: 'Evocation',
    casting_time: '1 action',
    range: '150 feet',
    components: ['V', 'S', 'M'],
    material: 'A tiny ball of bat guano and sulfur.',
    duration: 'Instantaneous',
    concentration: false,
    ritual: false,
    description: [
        'A bright streak flashes from your pointing finger.',
        '<br/><br/>The fire spreads around corners.',
    ],
    higher_level: ['When you cast this spell using a spell slot of 4th level or higher, the damage increases by 1d6 for each slot level above 3rd.'],
    classes: ['Sorcerer', 'Wizard'],
};

function renderCard(overrides = {}) {
    return render(<SpellCard spell={{ ...fireball, ...overrides }} />);
}

afterEach(cleanup);

describe('SpellCard fields', () => {
    it('renders the name, school, and every meta line verbatim', () => {
        renderCard();
        expect(screen.getByRole('heading', { name: 'Fireball' })).toBeInTheDocument();
        expect(screen.getByText('Evocation')).toBeInTheDocument();
        expect(screen.getByText('1 action')).toBeInTheDocument();
        expect(screen.getByText('150 feet')).toBeInTheDocument();
        expect(screen.getByText('Instantaneous')).toBeInTheDocument();
        expect(screen.getByText('V, S, M')).toBeInTheDocument();
        expect(screen.getByText('(A tiny ball of bat guano and sulfur.)')).toBeInTheDocument();
    });

    it('level 0 reads Cantrip; other levels read as ordinals', () => {
        const { unmount } = render(<SpellCard spell={{ ...fireball, level: 0, name: 'Fire Bolt' }} />);
        expect(screen.getByText('Cantrip')).toBeInTheDocument();
        unmount();
        cleanup();
        renderCard({ level: 1, name: 'Magic Missile' });
        expect(screen.getByText('1st-level')).toBeInTheDocument();
        unmount();
        cleanup();
        renderCard({ level: 2, name: 'Scorching Ray' });
        expect(screen.getByText('2nd-level')).toBeInTheDocument();
        unmount();
        cleanup();
        renderCard({ level: 3 });
        expect(screen.getByText('3rd-level')).toBeInTheDocument();
    });

    it('the ordinal exceptions: 11th/12th/13th (encoded for a card that outlives this data)', () => {
        // Spell levels stop at 9 — the helper is exercised directly through
        // the badge rather than fabricated data shapes.
        const { unmount } = render(<SpellCard spell={{ ...fireball, level: 11, name: 'Probe' }} />);
        expect(screen.getByText('11th-level')).toBeInTheDocument();
        unmount();
        cleanup();
        renderCard({ level: 12, name: 'Probe' });
        expect(screen.getByText('12th-level')).toBeInTheDocument();
        unmount();
        cleanup();
        renderCard({ level: 13, name: 'Probe' });
        expect(screen.getByText('13th-level')).toBeInTheDocument();
    });

    it('concentration and ritual ride as badges only when true', () => {
        const { unmount } = render(<SpellCard spell={{ ...fireball, name: 'Haste', concentration: true, ritual: false }} />);
        expect(screen.getByText('Concentration')).toBeInTheDocument();
        expect(screen.queryByText('Ritual')).not.toBeInTheDocument();
        unmount();
        cleanup();
        renderCard({ name: 'Detect Magic', ritual: true, concentration: false });
        expect(screen.getByText('Ritual')).toBeInTheDocument();
        expect(screen.queryByText('Concentration')).not.toBeInTheDocument();
    });

    it('missing fields read an honest em-dash, never a blank line', () => {
        renderCard({ casting_time: '', range: null, duration: undefined, components: [] });
        const dashes = screen.queryAllByText('—');
        // Casting Time, Range, Duration, Components — four honest dashes.
        expect(dashes).toHaveLength(4);
    });

    it('the classes footer lists the casting classes', () => {
        renderCard();
        expect(screen.getByText(/Sorcerer, Wizard/)).toBeInTheDocument();
    });

    it('higher-level paragraphs render under their heading', () => {
        renderCard();
        expect(screen.getByRole('heading', { name: 'At Higher Levels' })).toBeInTheDocument();
        expect(screen.getByText(/damage increases by 1d6/)).toBeInTheDocument();
    });

    it('no higher_level list = no heading (an empty section is noise)', () => {
        renderCard({ higher_level: [] });
        expect(screen.queryByRole('heading', { name: 'At Higher Levels' })).not.toBeInTheDocument();
    });
});

describe('SpellCard description sink', () => {
    it('inline <br/> markup survives the sink (the 5e description encoding)', () => {
        const { container } = renderCard();
        const prose = container.querySelector('.spell-card-description');
        expect(prose).toBeInTheDocument();
        expect(prose.querySelectorAll('br').length).toBeGreaterThanOrEqual(2);
        expect(prose.textContent).toContain('A bright streak flashes');
        expect(prose.textContent).toContain('The fire spreads around corners.');
    });

    it('an attack vector in the description goes inert (the ONE-sink law)', () => {
        const { container } = renderCard({
            name: 'Evil Spell',
            description: ['<img src=x onerror="alert(1)"> <script>alert(1)</script> harmless text'],
        });
        const prose = container.querySelector('.spell-card-description');
        // The sink strips the executable nodes AND the inline handler with
        // them — the harmless text survives (DOM-only assertions; the
        // server-first law keeps tests off window state).
        expect(prose.querySelector('script')).toBeNull();
        expect(prose.querySelector('img')).toBeNull();
        expect(prose.textContent).toContain('harmless text');
    });
});

describe('SpellCard guards', () => {
    it('a null spell renders nothing (never a crash face)', () => {
        const { container } = render(<SpellCard spell={null} />);
        expect(container).toBeEmptyDOMElement();
    });
});

describe('SpellCard merge contract (P4-01b)', () => {
    it('overrides replace the DISPLAYED value without touching the row', () => {
        const { container } = render(
            <SpellCard spell={fireball} overrides={{ castingTime: 'Bonus Action', school: 'Illusion (spectral)' }} />,
        );
        expect(screen.getByText('Bonus Action')).toBeInTheDocument();
        expect(screen.getByText('Illusion (spectral)')).toBeInTheDocument();
        // The base values are gone from the card (the override replaces, never
        // appends) — and the row itself is untouched by construction (the
        // card is pure presentation; nothing here writes).
        expect(screen.queryByText('1 action')).not.toBeInTheDocument();
        expect(screen.queryByText('Evocation')).not.toBeInTheDocument();
        expect(fireball.casting_time).toBe('1 action');
        expect(container).toBeInTheDocument();
    });

    it('the casting-ability row rides only when the spell carries the override', () => {
        const { unmount } = render(<SpellCard spell={{ ...fireball, name: 'Entropy Shield', spellCastingAbility: 'Wisdom' }} />);
        expect(screen.getByText('Casting Ability')).toBeInTheDocument();
        expect(screen.getByText('Wisdom')).toBeInTheDocument();
        unmount();
        cleanup();
        renderCard();
        expect(screen.queryByText('Casting Ability')).not.toBeInTheDocument();
    });

    it('the area row renders type/shape plus size, or shape alone', () => {
        const { unmount } = render(<SpellCard spell={{ ...fireball, name: 'Cone of Cold', area_of_effect: { type: 'Cone', size: '60-foot' } }} />);
        expect(screen.getByText('Cone - 60-foot')).toBeInTheDocument();
        unmount();
        cleanup();
        render(<SpellCard spell={{ ...fireball, name: 'Sphere', area_of_effect: { shape: 'sphere', size: '5-foot-radius' } }} />);
        expect(screen.getByText('sphere - 5-foot-radius')).toBeInTheDocument();
        unmount();
        cleanup();
        renderCard();
        expect(screen.queryByText('Area')).not.toBeInTheDocument();
    });
});