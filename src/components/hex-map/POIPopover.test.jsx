// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// POI story popover (map-campaign-weave §2) — the read-only card's render
// contract: settlement face (playerDescription with the atmosphere fallback,
// services count, rumor teaser, GM-only deep link), quest section with live
// status pills, NPC/faction chips, the GM-only encounter section with its
// host-gated Start button (encounter-map-bindings Phase 2), the enter lane
// for enterable bound POIs, the honest empty face for bound-but-dangling
// POIs, and the dismiss laws (× button + Escape). The anchor math itself is
// pinned in hexViewMath's own suite (popoverScreenAnchor is pure there);
// jsdom's zero-size rect answers the container-corner fallback, which this
// file asserts as a style presence.
import { createRef } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import POIPopover from './POIPopover.jsx';

// The POI label deliberately DIFFERS from the settlement name — a bound POI
// may be authored under any label; the card's header shows the POI label and
// the settlement section shows the settlement's own name.
const POI = { id: 'poi-1', type: 'settlement', label: 'The Hold', col: 4, row: 4, visible: true, linkedMap: null };

const SETTLEMENT = {
    name: 'Ironhaven',
    size: 'town',
    playerDescription: 'Smoke and forge-light rise from the cliff face.',
    atmosphere: 'Gritty but friendly',
    government: 'Merchant council',
    population: '5,000 souls',
    services: [{ type: 'inn', name: 'The Rusty Anchor' }],
    rumors: ['The wards need a sacrifice.', 'Second rumor stays off the card.'],
};

const QUEST = { id: 'q-1', name: 'The Lost Artifact', status: 'active', description: 'Find the relic.\nThe hidden second line stays off the card.', rewards: '500 gp' };
const NPC = { name: 'Marta Copperkettle', attitude: 'positive' };
const NPC_NEGATIVE = { name: 'Bronn the Grim', attitude: 'negative' };
const NPC_NO_ATTITUDE = { name: 'The Quiet Stranger' };
const FACTION = { id: 'f-1', name: 'The Iron Consortium' };
// The encounters LANE row shape (server listRowOf): the raw kebab-case name
// is the binding key; the card displays formatEncounterName(name).
const ENCOUNTER = { name: 'goblin-ambush', savedAt: '2026-12-27T00:00:00.000Z', effectiveXP: 300 };

const story = (overrides = {}) => ({
    settlement: null, quests: [], npcs: [], factions: [],
    ...overrides,
});

// Production wires a LIVE svgRef (HexMap.jsx) — the helper attaches a real
// ref to the rendered svg so the measure lane runs as it does in the field
// (jsdom's zero-size rect then answers the container corner, per
// hexViewMath's pinned popoverScreenAnchor contract).
const renderPopover = (props = {}) => {
    const svgRef = createRef();
    return render(
        <div style={{ position: 'relative', width: 800, height: 600 }}>
            <svg ref={svgRef} width="800" height="600" />
            <POIPopover
                poi={POI}
                story={story()}
                view={{ panX: 0, panY: 0, zoom: 2, svgWidth: 600, svgHeight: 400 }}
                svgRef={svgRef}
                isLocalhost={false}
                onClose={vi.fn()}
                {...props}
            />
        </div>,
    );
};

describe('POIPopover — settlement section', () => {
    it('renders the settlement face: header type + POI label, name, size badge, playerDescription blurb, government, population, services count, rumor teaser', () => {
        renderPopover({ story: story({ settlement: SETTLEMENT }) });

        expect(screen.getByTestId('poi-popover')).toBeInTheDocument();
        // Header: the POI's own type and label — NOT the settlement name.
        expect(screen.getByText('Settlement')).toBeInTheDocument();
        expect(screen.getByText('The Hold')).toBeInTheDocument();
        expect(screen.getByTestId('poi-popover-settlement')).toBeInTheDocument();
        expect(screen.getByText('Ironhaven')).toBeInTheDocument();
        expect(screen.getByText('Town')).toBeInTheDocument();
        expect(screen.getByText('Smoke and forge-light rise from the cliff face.')).toBeInTheDocument();
        expect(screen.getByText(/Merchant council/)).toBeInTheDocument();
        expect(screen.getByText(/5,000 souls/)).toBeInTheDocument();
        expect(screen.getByText(/1 service$/)).toBeInTheDocument();
        // Rumor teaser = the FIRST rumor only (one line).
        expect(screen.getByText(/The wards need a sacrifice\./)).toBeInTheDocument();
        expect(screen.queryByText(/Second rumor/)).not.toBeInTheDocument();
    });

    it('falls back to the atmosphere line when playerDescription is absent (owner ruling: no backfill, no empty card)', () => {
        const settlement = { ...SETTLEMENT };
        delete settlement.playerDescription;
        renderPopover({ story: story({ settlement }) });

        expect(screen.getByText('Gritty but friendly')).toBeInTheDocument();
    });

    it('the deep-link button is GM-only (visitors never see it; GMs do and it fires)', () => {
        const onOpenSettlements = vi.fn();
        const { unmount } = renderPopover({ story: story({ settlement: SETTLEMENT }), isLocalhost: false });
        expect(screen.queryByTestId('poi-popover-open-settlement')).not.toBeInTheDocument();
        unmount();

        renderPopover({ story: story({ settlement: SETTLEMENT }), isLocalhost: true, onOpenSettlements });
        fireEvent.click(screen.getByTestId('poi-popover-open-settlement'));
        expect(onOpenSettlements).toHaveBeenCalledTimes(1);
    });
});

describe('POIPopover — quest / npc / faction sections', () => {
    it('renders the quest section with the status pill, the objective FIRST LINE only and reward', () => {
        renderPopover({ story: story({ quests: [QUEST] }) });

        expect(screen.getByTestId('poi-popover-quests')).toBeInTheDocument();
        expect(screen.getByText('The Lost Artifact')).toBeInTheDocument();
        expect(screen.getByText('active')).toBeInTheDocument();
        expect(screen.getByText('Find the relic.')).toBeInTheDocument();
        expect(screen.queryByText(/second line/)).not.toBeInTheDocument();
        expect(screen.getByText(/500 gp/)).toBeInTheDocument();
    });

    it('renders NPC chips covering the full attitude class table (buff/debuff/neutral fallback) and faction chips', () => {
        renderPopover({ story: story({ npcs: [NPC, NPC_NEGATIVE, NPC_NO_ATTITUDE], factions: [FACTION] }) });

        expect(screen.getByTestId('poi-popover-npcs')).toBeInTheDocument();
        const badgeCls = (name) => screen.getByText(name).closest('.creature-badge').className;
        expect(badgeCls('Marta Copperkettle')).toContain('effect-buff');
        expect(badgeCls('Bronn the Grim')).toContain('effect-debuff');
        expect(badgeCls('The Quiet Stranger')).toContain('effect-neutral');
        expect(screen.getByTestId('poi-popover-factions')).toBeInTheDocument();
        expect(screen.getByText('The Iron Consortium')).toBeInTheDocument();
    });

    it('shows the honest empty face when every binding dangles (bound row, nothing resolved)', () => {
        renderPopover({ story: story() });

        expect(screen.getByTestId('poi-popover')).toBeInTheDocument();
        expect(screen.getByText('No published details here yet.')).toBeInTheDocument();
        expect(screen.queryByTestId('poi-popover-settlement')).not.toBeInTheDocument();
    });
});

describe('POIPopover — encounter section (GM-only face, encounter-map-bindings Phase 2)', () => {
    it('renders the formatted encounter name + the XP fact for a GM with the host handler', () => {
        const onStartEncounter = vi.fn();
        renderPopover({ story: story({ encounter: ENCOUNTER }), isLocalhost: true, onStartEncounter });

        expect(screen.getByTestId('poi-popover-encounter')).toBeInTheDocument();
        // The display name is formatEncounterName(raw lane name) — not the raw key.
        expect(screen.getByText('Goblin Ambush')).toBeInTheDocument();
        expect(screen.getByText(/300/)).toBeInTheDocument();
    });

    it('the Start button renders ONLY for GM + host handler and hands the RAW lane name over', () => {
        const onStartEncounter = vi.fn();
        renderPopover({ story: story({ encounter: ENCOUNTER }), isLocalhost: true, onStartEncounter });
        fireEvent.click(screen.getByTestId('poi-popover-start-encounter'));
        expect(onStartEncounter).toHaveBeenCalledTimes(1);
        // The contract: the host receives the encounter's raw name (the lane
        // index key) — the host owns confirm + service + toast.
        expect(onStartEncounter).toHaveBeenCalledWith('goblin-ambush');
    });

    it('a visitor never sees the section — even with a resolved encounter in hand (empty-lane law + prop gate)', () => {
        renderPopover({
            story: story({ encounter: ENCOUNTER }),
            isLocalhost: false,
            onStartEncounter: vi.fn(),
        });

        expect(screen.queryByTestId('poi-popover-encounter')).not.toBeInTheDocument();
        expect(screen.queryByTestId('poi-popover-start-encounter')).not.toBeInTheDocument();
    });

    it('GM without the host handler sees the section but NO Start button (the host owns the door)', () => {
        renderPopover({ story: story({ encounter: ENCOUNTER }), isLocalhost: true });

        expect(screen.getByTestId('poi-popover-encounter')).toBeInTheDocument();
        expect(screen.queryByTestId('poi-popover-start-encounter')).not.toBeInTheDocument();
    });

    it('a dangling encounter binding (nothing resolved) omits the section entirely — no ghost', () => {
        renderPopover({ story: story(), isLocalhost: true, onStartEncounter: vi.fn() });

        expect(screen.queryByTestId('poi-popover-encounter')).not.toBeInTheDocument();
    });
});

describe('POIPopover — enter lane + dismiss laws', () => {
    it('renders the Enter button only for enterable bound POIs and fires the enter lane', () => {
        const onEnter = vi.fn();
        const { unmount } = renderPopover({ story: story({ settlement: SETTLEMENT }), enterable: false });
        expect(screen.queryByTestId('poi-popover-enter')).not.toBeInTheDocument();
        unmount();

        renderPopover({
            story: story({ settlement: SETTLEMENT }),
            enterable: true,
            onEnter,
        });
        fireEvent.click(screen.getByTestId('poi-popover-enter'));
        expect(onEnter).toHaveBeenCalledTimes(1);
    });

    it('the × button routes to the plain close handler (zero writes)', () => {
        const onClose = vi.fn();
        renderPopover({ onClose });
        fireEvent.click(screen.getByTestId('poi-popover-close'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('Escape routes to the plain close handler (the modal-family dismiss law)', () => {
        const onClose = vi.fn();
        renderPopover({ onClose });
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('anchors through the live svg ref — jsdom\'s zero-size rect answers the container corner and the card renders positioned (never NaN)', () => {
        const { container } = renderPopover({ story: story({ settlement: SETTLEMENT }) });
        const card = container.querySelector('.poi-popover');
        expect(card).toBeInTheDocument();
        // Live ref → the measure lane runs → the pure function's
        // container-corner answer ({ left: 8, top: 8 }) lands as the
        // component's one dynamic inline style. The math itself is pinned
        // in hexViewMath's own suite.
        expect(card.style.left).toBe('8px');
        expect(card.style.top).toBe('8px');
    });
});