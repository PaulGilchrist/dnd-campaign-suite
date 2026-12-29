// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:34:01
// Lane: read-only map description panel (backlog 2026-10-26). Self-gates on
// empty/missing description so both editor roots (Map.jsx indoor, HexMap.jsx
// outdoor) mount it unconditionally. Markdown parsing and DOMPurify
// sanitization bytes are owned by MarkdownPreview.test.jsx and
// sanitize.test.js — pinned here is only the panel-level contract: the gate
// branch (every falsy shape in one test) and that a non-empty description
// routes through the sanitized markdown path (script check folded into the
// positive render, one execution path).

import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import MapDescriptionPanel from './MapDescriptionPanel.jsx';

const panel = () => document.querySelector('[data-testid="map-description-panel"]');

describe('MapDescriptionPanel', () => {
    it('renders nothing for null mapData, an empty description, a missing field, or an absent prop', () => {
        const { rerender } = render(<MapDescriptionPanel mapData={null} />);
        expect(panel()).toBeNull();

        rerender(<MapDescriptionPanel mapData={{ description: '' }} />);
        expect(panel()).toBeNull();

        rerender(<MapDescriptionPanel mapData={{ name: 'Test Map' }} />);
        expect(panel()).toBeNull();

        rerender(<MapDescriptionPanel />);
        expect(panel()).toBeNull();
    });

    it('renders a non-empty description through the sanitized markdown path (script tags stripped)', () => {
        render(
            <MapDescriptionPanel
                mapData={{ description: 'Safe **misty** ruins <script>alert(1)</script>' }}
            />
        );

        const root = panel();
        expect(root).toBeTruthy();
        const body = root.querySelector('.map-description-panel-body');
        expect(body).toBeTruthy();
        // Markdown parsed to markup — plain text would show the literal **
        expect(body.querySelector('strong')?.textContent).toBe('misty');
        // End-to-end contract at the panel level: safe text survives, the
        // script never reaches the DOM (sanitizer internals are pinned in
        // sanitize.test.js / MarkdownPreview.test.jsx, not here)
        expect(root.textContent).toContain('Safe');
        expect(root.querySelector('script')).toBeNull();
    });
});
