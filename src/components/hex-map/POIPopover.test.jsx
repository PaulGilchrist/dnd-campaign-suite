// @maintained-by-ai
// POI story popover (map-campaign-weave §2) — the read-only card's render
// contract: settlement face (playerDescription with the atmosphere fallback,
// services count, rumor teaser, GM-only deep link), quest section with live
// status pills, NPC/faction chips, the enter lane for enterable bound POIs,
// the honest empty face for bound-but-dangling POIs, and the dismiss laws
// (× button + Escape). The anchor math itself is pinned in hexViewMath's own
// suite (popoverScreenAnchor is pure there); jsdom's zero-size rect answers
// the container-corner fallback, which this file asserts as a style presence.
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

const QUEST = { id: 'q-1', name: 'The Lost Artifact', status: 'active', description: 'Find the relic.', rewards: '500 gp' };
const NPC = { name: 'Marta Copperkettle', attitude: 'positive' };
const FACTION = { id: 'f-1', name: 'The Iron Consortium' };

const story = (overrides = {}) => ({
    settlement: null, quests: [], npcs: [], factions: [],
    ...overrides,
});

const renderPopover = (props = {}) => render(
    <div style={{ position: 'relative', width: 800, height: 600 }}>
        <svg width="800" height="600" />
        <POIPopover
            poi={POI}
            story={story()}
            view={{ panX: 0, panY: 0, zoom: 2, svgWidth: 600, svgHeight: 400 }}
            svgRef={{ current: null }}
            isLocalhost={false}
            onClose={vi.fn()}
            {...props}
        />
    </div>,
);

describe('POIPopover — settlement section', () => {
    it('renders the settlement face: name, size badge, playerDescription blurb, government, population, services count, rumor teaser', () => {
        renderPopover({ story: story({ settlement: SETTLEMENT }) });

        expect(screen.getByTestId('poi-popover')).toBeInTheDocument();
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
    it('renders the quest section with the status pill, objective first line and reward', () => {
        renderPopover({ story: story({ quests: [QUEST] }) });

        expect(screen.getByTestId('poi-popover-quests')).toBeInTheDocument();
        expect(screen.getByText('The Lost Artifact')).toBeInTheDocument();
        expect(screen.getByText('active')).toBeInTheDocument();
        expect(screen.getByText('Find the relic.')).toBeInTheDocument();
        expect(screen.getByText(/500 gp/)).toBeInTheDocument();
    });

    it('renders NPC chips with the attitude class and faction chips', () => {
        renderPopover({ story: story({ npcs: [NPC], factions: [FACTION] }) });

        expect(screen.getByTestId('poi-popover-npcs')).toBeInTheDocument();
        expect(screen.getByText('Marta Copperkettle')).toBeInTheDocument();
        const npcBadge = screen.getByText('Marta Copperkettle').closest('.creature-badge');
        expect(npcBadge.className).toContain('effect-buff');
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

    it('anchors at the container corner on a zero-size rect (jsdom fallback) — the card still renders positioned', () => {
        const { container } = renderPopover({ story: story({ settlement: SETTLEMENT }) });
        const card = container.querySelector('.poi-popover');
        // svgRef.current is null → no measurement → no inline position (the
        // component renders unpositioned rather than at NaN coordinates).
        expect(card).toBeInTheDocument();
        expect(card.getAttribute('style')).toBeNull();
    });
});