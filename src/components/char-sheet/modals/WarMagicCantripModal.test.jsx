// @maintained-by-ai 2026-10-18
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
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

    it('renders title, prompt, one option per cantrip, and keeps Replace Attack inert until a selection', () => {
        render(<WarMagicCantripModal {...makeProps()} />)

        expect(screen.getByText('Improved War Magic')).toBeInTheDocument()
        expect(screen.getByText(/Replace one attack with a Wizard cantrip/)).toBeInTheDocument()
        expect(screen.getByText('Ray of Frost')).toBeInTheDocument()
        expect(screen.getByText('Shocking Grasp')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()

        const confirm = replaceButton()
        expect(confirm).toBeDisabled()
        fireEvent.click(confirm)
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
    })

    it('Cancel closes without dispatching the handler', () => {
        render(<WarMagicCantripModal {...makeProps()} />)
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
        expect(mockOnClose).toHaveBeenCalledTimes(1)
        expect(confirmWarMagicCantrip).not.toHaveBeenCalled()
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
})
