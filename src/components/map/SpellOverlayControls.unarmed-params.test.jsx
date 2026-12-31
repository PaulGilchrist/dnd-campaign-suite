// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Pins the manage-only vs placement face contract (backlog 2026-11-09 ER) in
// ONE unarmed→armed flip: with the spell tool NOT armed (isActive=false)
// nothing may invite a placement click — the shape picker and param inputs
// render DISABLED (visible, not hidden) and both placement-inviting hints are
// absent; arming the tool re-enables the same controls. DOM-state assertions
// only: fireEvent dispatches even on disabled elements, so interaction-based
// "does nothing while disabled" checks would be unsound.
// Complementary coverage lives in the sibling files: active-mode hints, the
// Cancel button, and remove/Clear-All wiring on the active list are pinned in
// SpellOverlayControls.test.jsx; chip identity and per-chip id binding in
// SpellOverlayControls.chip-label.test.jsx. The enabled/disabled face is
// unique to this file — no sibling asserts it.
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import SpellOverlayControls from './SpellOverlayControls.jsx';
import { OverlayShape } from '../../models/SpellOverlay.js';

const sphereAt = (id, x, y) => ({
    id,
    shape: OverlayShape.SPHERE,
    startGridX: x,
    startGridY: y,
    radiusFt: 20,
    color: 'rgba(255,80,60,0.07)',
    mapName: 'test-map',
});

const renderControls = (props = {}) => render(<SpellOverlayControls
    selectedShape={OverlayShape.SPHERE}
    overlays={[sphereAt('o1', 3, 4), sphereAt('o2', 12, 8)]}
    shapeParams={{}}
    setSelectedShape={vi.fn()}
    setShapeParams={vi.fn()}
    onRemoveOverlay={vi.fn()}
    onClearAll={vi.fn()}
    onCancelMode={vi.fn()}
    isActive={false}
    {...props}
/>);

describe('SpellOverlayControls unarmed param face', () => {
    it('unarmed shows a disabled manage-only face with no placement copy; arming re-enables the same controls', () => {
        const unarmed = renderControls();
        expect(unarmed.getByRole('combobox')).toBeDisabled();
        const inputs = unarmed.getAllByRole('spinbutton');
        expect(inputs).toHaveLength(2); // sphere → radiusFt + heightFt; disabled, not hidden
        inputs.forEach((input) => expect(input).toBeDisabled());
        expect(unarmed.queryByText(/Click map to place/)).not.toBeInTheDocument();
        expect(unarmed.queryByText('Params apply to the next placement only')).not.toBeInTheDocument();
        unarmed.unmount();

        const armed = renderControls({ isActive: true });
        expect(armed.getByRole('combobox')).toBeEnabled();
        expect(armed.getAllByRole('spinbutton')).toHaveLength(2);
        armed.getAllByRole('spinbutton').forEach((input) => expect(input).toBeEnabled());
    });
});
