// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:17:11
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
import { popoverScreenAnchor } from '../../services/maps/hexViewMath.js';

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
    it('a GM with a resolved encounter sees the formatted name + XP fact, and Start hands the RAW lane name to the host', () => {
        const onStartEncounter = vi.fn();
        renderPopover({ story: story({ encounter: ENCOUNTER }), isLocalhost: true, onStartEncounter });

        expect(screen.getByTestId('poi-popover-encounter')).toBeInTheDocument();
        // The display name is formatEncounterName(raw lane name) — not the raw key.
        expect(screen.getByText('Goblin Ambush')).toBeInTheDocument();
        expect(screen.getByText(/300/)).toBeInTheDocument();

        // The Start contract: the host receives the encounter's raw name (the
        // lane index key) — the host owns confirm + service + toast.
        fireEvent.click(screen.getByTestId('poi-popover-start-encounter'));
        expect(onStartEncounter).toHaveBeenCalledTimes(1);
        expect(onStartEncounter).toHaveBeenCalledWith('goblin-ambush');
    });

    it('the encounter gate matrix: a visitor never sees the section; a GM without the host handler sees the section but no Start button; a dangling binding leaves no ghost', () => {
        // Visitor with a resolved encounter in hand — the render-side gate
        // keeps the GM-only face off the player card.
        const { unmount } = renderPopover({
            story: story({ encounter: ENCOUNTER }),
            isLocalhost: false,
            onStartEncounter: vi.fn(),
        });
        expect(screen.queryByTestId('poi-popover-encounter')).not.toBeInTheDocument();
        expect(screen.queryByTestId('poi-popover-start-encounter')).not.toBeInTheDocument();
        unmount();

        // GM without the host handler — the section renders, the Start door
        // does not (the host owns the door).
        const gmView = renderPopover({ story: story({ encounter: ENCOUNTER }), isLocalhost: true });
        expect(screen.getByTestId('poi-popover-encounter')).toBeInTheDocument();
        expect(screen.queryByTestId('poi-popover-start-encounter')).not.toBeInTheDocument();
        gmView.unmount();

        // GM with a dangling encounter binding (nothing resolved) — the
        // section is omitted entirely, no ghost.
        renderPopover({ story: story(), isLocalhost: true, onStartEncounter: vi.fn() });
        expect(screen.queryByTestId('poi-popover-encounter')).not.toBeInTheDocument();
    });
});

describe('POIPopover — enter lane + dismiss laws', () => {
    it('renders the Enter button only for enterable bound POIs — naming the linked map — and fires the enter lane', () => {
        const onEnter = vi.fn();
        const { unmount } = renderPopover({ story: story({ settlement: SETTLEMENT }), enterable: false });
        expect(screen.queryByTestId('poi-popover-enter')).not.toBeInTheDocument();
        unmount();

        renderPopover({
            poi: { ...POI, linkedMap: 'the-rusty-anchor' },
            story: story({ settlement: SETTLEMENT }),
            enterable: true,
            onEnter,
        });
        const enter = screen.getByTestId('poi-popover-enter');
        expect(enter).toHaveTextContent('the-rusty-anchor');
        fireEvent.click(enter);
        expect(onEnter).toHaveBeenCalledTimes(1);
    });

    it('both dismiss routes land on the plain close handler — × button and Escape (the modal-family dismiss law, zero writes)', () => {
        const onClose = vi.fn();
        renderPopover({ onClose });
        fireEvent.click(screen.getByTestId('poi-popover-close'));
        expect(onClose).toHaveBeenCalledTimes(1);
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(2);
    });

    it('the live svg ref drives the measure lane — the card renders positioned with finite dynamic left/top (the anchor math itself is pinned in hexViewMath)', () => {
        const { container } = renderPopover({ story: story({ settlement: SETTLEMENT }) });
        const card = container.querySelector('.poi-popover');
        expect(card).toBeInTheDocument();
        // Live ref → the measure lane runs → the pure function's answer lands
        // as the component's one dynamic inline style. The exact
        // container-corner value for jsdom's zero rect ({left: 8, top: 8}) is
        // pinned in hexViewMath's suite — this test pins the WIRING only: the
        // style is present and numeric, never NaN/undefined (which would mean
        // the measure lane never ran).
        expect(card.style.left).toMatch(/^-?\d+(\.\d+)?px$/);
        expect(card.style.top).toMatch(/^-?\d+(\.\d+)?px$/);
    });
});

// Phase-4 anchor lane (plan 3d-gameplay.md): the card moved to the always-
// mounted play lane OUTSIDE the 2D/3D swap — its offsetParent is now the
// .hex-map ROOT, not the canvas. The svg-projection anchor converts into
// root-space via anchorBaseRef (2D, pixel-identical to the old face); the 3D
// pick's click anchor (anchorPoint, already root-space) wins outright.
describe('POIPopover — Phase-4 anchor lane', () => {
    const VIEW = { panX: 0, panY: 0, zoom: 2, svgWidth: 600, svgHeight: 400 };

    it('anchorPoint (the 3D pick click anchor) wins over the measured svg projection', () => {
        const svgRef = createRef();
        render(
            <div style={{ position: 'relative', width: 800, height: 600 }}>
                <svg ref={svgRef} width="800" height="600" />
                <POIPopover
                    poi={POI}
                    story={story()}
                    view={VIEW}
                    svgRef={svgRef}
                    anchorPoint={{ left: 42, top: 99 }}
                    isLocalhost={false}
                    onClose={vi.fn()}
                />
            </div>,
        );
        const card = screen.getByTestId('poi-popover');
        // The measured lane would answer the jsdom corner ({8, 8}) — the
        // anchorPoint bytes win regardless.
        expect(card.style.left).toBe('42px');
        expect(card.style.top).toBe('99px');
    });

    it('anchorBaseRef converts the svg-space projection into the base element space (2D pixel parity across the mount move)', () => {
        const svgRef = createRef();
        const baseRef = createRef();
        const tree = (view) => (
            <div ref={baseRef} style={{ position: 'relative', width: 600, height: 560 }}>
                <svg ref={svgRef} width="800" height="600" />
                <POIPopover
                    poi={POI}
                    story={story()}
                    view={view}
                    svgRef={svgRef}
                    anchorBaseRef={baseRef}
                    isLocalhost={false}
                    onClose={vi.fn()}
                />
            </div>
        );
        const { container, rerender } = render(tree(VIEW));
        // Instance spies AFTER first render (jsdom zero rects answered the
        // corner fallback), then a fresh view identity re-runs the measure
        // lane against the mocked rects: svg at the viewport origin, base
        // offset (200, 40) — the conversion must subtract that offset.
        vi.spyOn(container.querySelector('svg'), 'getBoundingClientRect')
            .mockReturnValue({ left: 0, top: 0, width: 800, height: 600 });
        vi.spyOn(container.firstChild, 'getBoundingClientRect')
            .mockReturnValue({ left: 200, top: 40, width: 600, height: 560 });
        rerender(tree({ ...VIEW }));

        const svgRect = { left: 0, top: 0, width: 800, height: 600 };
        const projected = popoverScreenAnchor(POI, VIEW, svgRect, 300);
        const card = screen.getByTestId('poi-popover');
        expect(parseFloat(card.style.left)).toBeCloseTo(projected.left + svgRect.left - 200, 6);
        expect(parseFloat(card.style.top)).toBeCloseTo(projected.top + svgRect.top - 40, 6);
    });

    it('without anchorBaseRef the projection lands unconverted (the legacy harness face stays byte-identical)', () => {
        const { container } = renderPopover({ story: story({ settlement: SETTLEMENT }) });
        const card = container.querySelector('.poi-popover');
        // jsdom zero rects → the pure function's corner answer {8, 8} verbatim.
        expect(card.style.left).toBe('8px');
        expect(card.style.top).toBe('8px');
    });
});