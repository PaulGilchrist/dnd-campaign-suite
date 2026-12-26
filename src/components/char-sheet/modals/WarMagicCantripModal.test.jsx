// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import WarMagicCantripModal from './WarMagicCantripModal.jsx'
import { confirmWarMagicCantrip } from '../../../services/automation/handlers/class-fighter-rogue/warMagicCantripHandler.js'

vi.mock('../../../services/automation/handlers/class-fighter-rogue/warMagicCantripHandler.js', () => ({
    confirmWarMagicCantrip: vi.fn(),
}))

const mockAction = { name: 'Improved War Magic', automation: { type: 'war_magic_cantrip' } }
const mockPlayerStats = { name: 'TestFighter', rules: '2024' }
const mockCampaignName = 'test-campaign'
const mockOnClose = vi.fn()

const mockOptions = ['Ray of Frost', 'Shocking Grasp']
// Component only reads optionDetails[name]?.casting_time — keep the mock to that.
const mockOptionDetails = {
    'Ray of Frost': { casting_time: '1 action' },
    'Shocking Grasp': { casting_time: '1 action' },
}

function makeProps(overrides) {
    return {
        action: mockAction,
        playerStats: mockPlayerStats,
        campaignName: mockCampaignName,
        options: mockOptions,
        optionDetails: mockOptionDetails,
        onClose: mockOnClose,
        ...(overrides || {}),
    }
}

const replaceButton = () => screen.getByRole('button', { name: /replace attack/i })

describe('WarMagicCantripModal', () => {
    beforeEach(() => {
        vi.resetAllMocks()
    })

    it('renders title, prompt and one option per cantrip; Replace Attack stays inert until a selection; Cancel closes without dispatching', () => {
        render(<WarMagicCantripModal {...makeProps()} />)

        expect(screen.getByText('Improved War Magic')).toBeInTheDocument()
        expect(screen.getByText(/Replace one attack with a Wizard cantrip/)).toBeInTheDocument()
        expect(screen.getByText('Ray of Frost')).toBeInTheDocument()
        expect(screen.getByText('Shocking Grasp')).toBeInTheDocument()

        const confirm = replaceButton()
        expect(confirm).toBeDisabled()
        // jsdom fires onClick even on disabled buttons — the guard must hold.
        fireEvent.click(confirm)
        expect(confirmWarMagicCantrip).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
        expect(mockOnClose).toHaveBeenCalledTimes(1)
        expect(confirmWarMagicCantrip).not.toHaveBeenCalled()
    })

    it('shows casting time beside options that have details and omits it where details are missing', () => {
        render(<WarMagicCantripModal {...makeProps({ optionDetails: { 'Ray of Frost': { casting_time: '1 action' } } })} />)

        expect(screen.getByText('Ray of Frost')).toBeInTheDocument()
        expect(screen.getByText('Shocking Grasp')).toBeInTheDocument()
        expect(screen.queryAllByText('(1 action)')).toHaveLength(1)
    })

    it('submits the last-clicked cantrip with exact args, swaps to a result view, and Done closes once', async () => {
        confirmWarMagicCantrip.mockResolvedValue({
            type: 'popup',
            payload: { description: 'Replaced one attack with the cantrip Shocking Grasp.' },
        })

        render(<WarMagicCantripModal {...makeProps()} />)
        fireEvent.click(screen.getByText('Ray of Frost'))
        fireEvent.click(screen.getByText('Shocking Grasp'))
        expect(replaceButton()).toBeEnabled()
        fireEvent.click(replaceButton())

        await waitFor(() => {
            expect(confirmWarMagicCantrip).toHaveBeenCalledTimes(1)
        })
        expect(confirmWarMagicCantrip).toHaveBeenCalledWith(
            mockAction,
            mockPlayerStats,
            mockCampaignName,
            'Shocking Grasp'
        )

        expect(screen.getByText('Replaced one attack with the cantrip Shocking Grasp.')).toBeInTheDocument()
        expect(screen.queryByText(/Replace one attack with a Wizard cantrip/)).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Done' }))
        expect(mockOnClose).toHaveBeenCalledTimes(1)
    })

    it('stays in the selection view when the handler returns no result', async () => {
        confirmWarMagicCantrip.mockResolvedValue(null)

        render(<WarMagicCantripModal {...makeProps()} />)
        fireEvent.click(screen.getByText('Ray of Frost'))
        fireEvent.click(replaceButton())

        await waitFor(() => {
            expect(confirmWarMagicCantrip).toHaveBeenCalledTimes(1)
        })
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument()
        expect(screen.getByText(/Replace one attack with a Wizard cantrip/)).toBeInTheDocument()
        expect(screen.getByText('Shocking Grasp')).toBeInTheDocument()
        expect(mockOnClose).not.toHaveBeenCalled()
        // Latch holds through the null settle (#519 HOLD): the selection view
        // stays but BOTH footer faces are inert + the committed-note up — the
        // committed dispatch is terminal truth; no re-arm behind a null anomaly.
        expect(replaceButton()).toBeDisabled()
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument()
    })

    // ── Cat-1 injection face (fixpass⚠#11 Wave A #5): the result body is an
    // INTENTIONAL dangerouslySetInnerHTML surface — warMagicCantripHandler
    // deliberately wraps action.name/selectedSpellName/targetName in <b> — so the
    // sink routes the description through the real sanitizeHtml
    // (src/services/ui/sanitize.js), NOT plain JSX text. sanitize.js runs
    // UNMOCKED here, so the allowlist contract is exercised live: the intentional
    // <b> survives, hostile tags strip with their content. The hostile fixtures
    // mirror the producer template around a hostile targetName — exactly the
    // bytes the real handler would interpolate.
    describe('hostile targetName sanitization', () => {
        async function applyWithDescription(description) {
            confirmWarMagicCantrip.mockResolvedValue({ type: 'popup', payload: { description } })
            const { container } = render(<WarMagicCantripModal {...makeProps()} />)
            fireEvent.click(screen.getByText('Ray of Frost'))
            fireEvent.click(screen.getByText('Shocking Grasp'))
            fireEvent.click(replaceButton())
            await screen.findByRole('button', { name: 'Done' })
            return container.querySelector('.sp-body')
        }

        it.each([
            { label: '<script>', name: '<script>alert(1)</script>', tag: 'script' },
            { label: '<img src=x onerror=...>', name: '<img src=x onerror=alert(1)>', tag: 'img' },
        ])('a hostile target name carrying $label injects zero elements into the intentional markup', async ({ name, tag }) => {
            // Mirrors warMagicCantripHandler's `at <b>${targetName}</b>` leg.
            const body = await applyWithDescription(`<b>Improved War Magic</b>: Cast <b>Shocking Grasp</b> at <b>${name}</b>. <br/>No spell slot consumed (cantrip).`)
            expect(body).not.toBeNull()
            // Census: the hostile tag never becomes an element, and its raw bytes
            // never survive. Mutant-discriminating against the unsanitized wrap:
            // under the raw sink both bite.
            expect(body.querySelector(tag)).toBeNull()
            expect(body.innerHTML).not.toContain(`<${tag}`)
            // The intentional wrappers still surround the inert copy.
            expect(body.querySelector('b')).not.toBeNull()
            expect(body).toHaveTextContent('No spell slot consumed (cantrip).')
        })

        it('keeps the intentional <b> wrappers as markup after sanitization, not escaped to literal text', async () => {
            const body = await applyWithDescription('<b>Improved War Magic</b>: Cast <b>Shocking Grasp</b> at <b>Goblin</b>.<br/>No spell slot consumed (cantrip).')
            // Mutant-discriminating against a whole-body plain-escape "fix": the
            // wrappers must remain elements (TacticalMasterModal.test idiom).
            expect(body.querySelectorAll('b')).toHaveLength(3)
            expect(body.innerHTML).not.toContain('&lt;b&gt;')
        })
    })

    // ── Committed latch (fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A;
    // ShieldBash #481 / #511 / #519 / #521 / #524 / #528 idiom) ──
    // handleConfirm awaits confirmWarMagicCantrip INLINE (self-apply — the result
    // face swaps the view only post-resolve). The handler's CLA-381 round-keyed
    // latch (sync mirror stamp before resolution) catches a second same-round press
    // ONLY with a FALSE 'Once per turn' refusal popup + refusal row over the
    // successful cast — the modal-side ref closes that window at the source.
    // Raw-dispatchEvent shape (#511/#521 mutant-discriminating): jsdom fires
    // onClick on programmatically disabled buttons, so the ref latch is the only
    // guard in the window — WITHOUT it the second press re-enters the handler. The
    // hanging first settle holds the await window open so the committed face is
    // observable mid-window; the post-flush re-click leg proves the held latch
    // survives. HOLD verdict (#519 discipline): the only rejection exposure is
    // applyDamageToTarget's corrupt-data guards (not a production-props path), no
    // retry face exists, the result view is terminal. See component comment.
    it('same-tick double-press replaces ONCE — the second press stands down on the latch (committed face inert)', async () => {
        let resolveConfirm;
        confirmWarMagicCantrip.mockReturnValueOnce(new Promise(r => { resolveConfirm = r; }))
        render(<WarMagicCantripModal {...makeProps()} />)
        fireEvent.click(screen.getByText('Shocking Grasp'))

        act(() => {
            const confirm = replaceButton()
            confirm.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            confirm.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        })

        // ONE dispatch with the exact args.
        expect(confirmWarMagicCantrip).toHaveBeenCalledTimes(1)
        expect(confirmWarMagicCantrip).toHaveBeenCalledWith(mockAction, mockPlayerStats, mockCampaignName, 'Shocking Grasp')

        // Committed face: both footer faces inert for the whole pending window
        // plus the family committed-note.
        expect(replaceButton()).toBeDisabled()
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument()

        // User-face re-click during the pending window — still no second dispatch.
        fireEvent.click(replaceButton())
        expect(confirmWarMagicCantrip).toHaveBeenCalledTimes(1)

        // The wait ends: the replacement completes EXACTLY ONCE — result view,
        // one dispatch for the whole cycle, latch still held.
        await act(async () => {
            resolveConfirm({ type: 'popup', payload: { description: '<b>Improved War Magic</b>: Cast <b>Shocking Grasp</b> at <b>Goblin</b>. 12 + 2 = 14 vs AC 13 — HIT. Dealt <b>5</b> Lightning damage. <br/>No spell slot consumed (cantrip).' } })
        })
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument()
        expect(confirmWarMagicCantrip).toHaveBeenCalledTimes(1)
        expect(mockOnClose).not.toHaveBeenCalled()
    })
})
