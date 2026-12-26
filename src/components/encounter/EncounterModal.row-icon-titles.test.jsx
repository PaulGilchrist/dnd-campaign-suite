// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/* Lane — Load-pool row tooltip affordance (2026-11-16 WK backlog): the icon-only
 * Rename (pen) / Delete (trash) row buttons historically carried an aria-label
 * but NO title, so hover gave zero tooltip. Pinned law: the tooltip tier is
 * COMPLETE — EVERY row action button except the text-bearing Load button
 * carries a title mirroring its aria-label (the `Verb "raw-name"` quoting
 * canon; Load's visible text is its own affordance, so it stays title-free).
 * This file owns the CENSUS plus the Print title verbatim: Rename/Delete
 * verbatim title bytes live in kit-chrome.test.jsx; pen → seeded rename form
 * and commit are owned by EncounterModal.test.jsx / rename-cancel-reset /
 * rename-flow; trash → shared DeleteConfirmModal (no native confirm,
 * zero-write cancel) is owned SOLELY by delete-confirm-modal.test.jsx. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import EncounterModal from './EncounterModal.jsx';

describe('EncounterModal load-pool row icon titles', () => {
    it('row census: every action button but the text-bearing Load carries a title mirroring its aria-label; Print title verbatim', () => {
        const { container } = render(
            <EncounterModal
                isOpen
                onClose={vi.fn()}
                mode="load"
                onSave={vi.fn()}
                onLoad={vi.fn()}
                onDelete={vi.fn()}
                onRename={vi.fn()}
                encounters={[
                    { name: 'test-encounter', savedAt: '2024-01-01T00:00:00Z' },
                    { name: 'dragon-lair', savedAt: '2024-01-01T00:00:00Z' },
                ]}
                loading={false}
            />
        );
        const rows = container.querySelectorAll('.encounter-list-item');
        expect(rows).toHaveLength(2); // the census runs on EVERY row, not a sample
        rows.forEach((row) => {
            const buttons = Array.from(row.querySelectorAll('button'));
            expect(buttons.length).toBeGreaterThan(0);
            buttons.forEach((btn) => {
                const aria = btn.getAttribute('aria-label');
                expect(aria).toBeTruthy(); // every row action has an accessible name
                if (/^Load "/.test(aria)) {
                    // Visible text is its own affordance — Load stays title-free.
                    expect(btn).not.toHaveAttribute('title');
                } else {
                    // Rename / Print / Delete: title mirrors the accessible name.
                    expect(btn).toHaveAttribute('title', aria);
                }
            });
        });
        // Verbatim bytes for the Print title — the one no sibling pins.
        expect(
            screen.getByRole('button', { name: 'Print sheet for "test-encounter"' })
        ).toHaveAttribute('title', 'Print sheet for "test-encounter"');
    });
});