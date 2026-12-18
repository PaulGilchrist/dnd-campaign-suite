// @maintained-by-ai 2026-11-28
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import WarMagicSpellModal from './WarMagicSpellModal.jsx'
import { confirmWarMagicSpell } from '../../../services/automation/handlers/class-fighter-rogue/warMagicSpellHandler.js'

vi.mock('../../../services/automation/handlers/class-fighter-rogue/warMagicSpellHandler.js', () => ({
    confirmWarMagicSpell: vi.fn(),
}))

const mockAction = { name: 'Improved War Magic', automation: { type: 'war_magic_spell' } }
const mockPlayerStats = { name: 'TestFighter', rules: '2024' }
const mockCampaignName = 'test-campaign'
const mockOnClose = vi.fn()

// Real candidates: spells the handler would offer for Improved War Magic.
// The only production supplier (warMagicSpellHandler.handle) always emits every
// option with a truthy level and casting_time, so tests pin that full-detail shape.
const mockOptions = ['Burning Hands', 'Magic Missile', 'Web']
const mockOptionDetails = {
    'Burning Hands': { level: 1, casting_time: '1 action' },
    'Magic Missile': { level: 1, casting_time: '1 action' },
    'Web': { level: 2, casting_time: '1 action' },
}

function makeProps(overrides) {
    return {
        action: mockAction,
        playerStats: mockPlayerStats,
        campaignName: mockCampaignName,
        options: mockOptions,
        optionDetails: mockOptionDetails,
        maxSpellLevel: 2,
        onClose: mockOnClose,
        ...(overrides || {}),
    }
}

const replaceButton = () => screen.getByRole('button', { name: /replace attack/i })

describe('WarMagicSpellModal', () => {
    beforeEach(() => {
        vi.resetAllMocks()
    })

    it('renders title, level/casting-time prompt, option rows, and keeps Replace Attack inert until a selection', () => {
        const { rerender } = render(<WarMagicSpellModal {...makeProps()} />)

        expect(screen.getByText('Improved War Magic')).toBeInTheDocument()
        expect(screen.getByText(/Replace one attack with a Wizard spell of level 1–2/)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /Burning Hands/ })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /Magic Missile/ })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /Web/ })).toBeInTheDocument()
        // Rows are real <button>s (semantic upgrade, fix pin pass #271): 3 spell rows + confirm + Cancel.
        expect(screen.getAllByRole('button')).toHaveLength(5)
        expect(screen.queryAllByText('Level 1')).toHaveLength(2)
        expect(screen.queryAllByText('Level 2')).toHaveLength(1)
        expect(screen.queryAllByText('(1 action)')).toHaveLength(3)
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()

        const confirm = replaceButton()
        expect(confirm).toBeDisabled()
        fireEvent.click(confirm)
        expect(confirmWarMagicSpell).not.toHaveBeenCalled()

        // Prompt interpolates the maxSpellLevel prop — distinct copy, not hardcoded.
        rerender(<WarMagicSpellModal {...makeProps({ maxSpellLevel: 3 })} />)
        expect(screen.getByText(/Replace one attack with a Wizard spell of level 1–3/)).toBeInTheDocument()
        expect(screen.queryByText(/level 1–2/)).not.toBeInTheDocument()
    })

    it('submits the last-clicked spell with exact args, renders the HTML description unescaped, and Done closes once', async () => {
        confirmWarMagicSpell.mockResolvedValue({
            type: 'popup',
            payload: { description: '<b>Improved War Magic</b>: Cast <b>Web</b>.<br/>Weapon attack: Hit' },
        })

        const { container } = render(<WarMagicSpellModal {...makeProps()} />)
        fireEvent.click(screen.getByRole('button', { name: /Burning Hands/ }))
        fireEvent.click(screen.getByRole('button', { name: /Web/ }))
        expect(replaceButton()).toBeEnabled()
        fireEvent.click(replaceButton())

        await waitFor(() => {
            expect(confirmWarMagicSpell).toHaveBeenCalledTimes(1)
        })
        expect(confirmWarMagicSpell).toHaveBeenCalledWith(
            mockAction,
            mockPlayerStats,
            mockCampaignName,
            'Web'
        )

        // MIGRATED at the Wave A sanitize fix (fixpass⚠#11 triage #4): the handler
        // description's intentional <b>/<br/> markup (warMagicSpellHandler
        // buildWarMagicPopupDescription) still renders as HTML — the sink now routes
        // through sanitizeHtml, and <b> is allowlisted (sanitize.js:19), so the
        // innerHTML assertion below SURVIVES byte-identically. .sp-body is the
        // contract class the modal uses for dangerouslySetInnerHTML.
        expect(container.querySelector('.sp-body').innerHTML).toContain('<b>Web</b>')
        // Kept as a text query on purpose: this is the <b>Web</b> inside the result body,
        // not an option row — the choice view (and its row buttons) is already gone here.
        expect(screen.getByText('Web')).toBeInTheDocument()
        expect(screen.queryByText(/Replace one attack with a Wizard spell/)).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Done' }))
        expect(mockOnClose).toHaveBeenCalledTimes(1)
    })

    it('Cancel closes without dispatching the handler', () => {
        render(<WarMagicSpellModal {...makeProps()} />)
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
        expect(mockOnClose).toHaveBeenCalledTimes(1)
        expect(confirmWarMagicSpell).not.toHaveBeenCalled()
    })

    // ── Cat-1 injection face (fixpass⚠#11 Wave A #4): the result body is an
    // INTENTIONAL dangerouslySetInnerHTML surface — buildWarMagicPopupDescription
    // deliberately wraps action.name/selectedSpellName/targetName in <b> — so the
    // sink routes the description through the real sanitizeHtml
    // (src/services/ui/sanitize.js), NOT plain JSX text. sanitize.js runs
    // UNMOCKED here, so the allowlist contract is exercised live: the intentional
    // <b> survives, hostile tags strip with their content. The hostile fixtures
    // mirror the producer template around a hostile targetName — exactly the
    // bytes the real handler would interpolate.
    describe('hostile targetName sanitization', () => {
        async function applyWithDescription(description) {
            confirmWarMagicSpell.mockResolvedValue({ type: 'popup', payload: { description } })
            const { container } = render(<WarMagicSpellModal {...makeProps()} />)
            fireEvent.click(screen.getByRole('button', { name: /Burning Hands/ }))
            fireEvent.click(screen.getByRole('button', { name: /Web/ }))
            fireEvent.click(replaceButton())
            await screen.findByRole('button', { name: 'Done' })
            return container.querySelector('.sp-body')
        }

        it.each([
            { label: '<script>', name: '<script>alert(1)</script>', tag: 'script' },
            { label: '<img src=x onerror=...>', name: '<img src=x onerror=alert(1)>', tag: 'img' },
        ])('a hostile target name carrying $label injects zero elements into the intentional markup', async ({ name, tag }) => {
            // Mirrors buildWarMagicPopupDescription's `at <b>${targetName}</b>` leg.
            const body = await applyWithDescription(`<b>Improved War Magic</b>: Cast <b>Web</b> (level 2 spell slot expended) at <b>${name}</b>.<br/>Weapon attack: Hit`)
            expect(body).not.toBeNull()
            // Census: the hostile tag never becomes an element, and its raw bytes
            // never survive. Mutant-discriminating against the unsanitized wrap:
            // under the raw sink both bite.
            expect(body.querySelector(tag)).toBeNull()
            expect(body.innerHTML).not.toContain(`<${tag}`)
            // The intentional wrappers still surround the inert copy.
            expect(body.querySelector('b')).not.toBeNull()
            expect(body).toHaveTextContent('Weapon attack: Hit')
        })

        it('keeps the intentional <b> wrappers as markup after sanitization, not escaped to literal text', async () => {
            const body = await applyWithDescription('<b>Improved War Magic</b>: Cast <b>Web</b> at <b>Goblin</b>.<br/>Weapon attack: Hit')
            // Mutant-discriminating against a whole-body plain-escape "fix": the
            // wrappers must remain elements (TacticalMasterModal.test idiom).
            expect(body.querySelectorAll('b')).toHaveLength(3)
            expect(body.innerHTML).not.toContain('&lt;b&gt;')
        })
    })

    // ── Committed latch (fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A;
    // ShieldBash #481 / #511 / #519 / #521 / #524 / #528 idiom) ──
    // handleConfirm awaits confirmWarMagicSpell INLINE (self-apply — the result
    // face swaps the view only post-resolve), so a same-tick double-press re-fires
    // the chain over the window: the slot read is the sync mirror, so with ≥2 slots
    // the second press SPENDS A SECOND SLOT (second save listener + second weapon
    // attack + double rows); with 1 slot it renders a FALSE 'no spell slots' refusal
    // row over the successful cast. Raw-dispatchEvent shape (#511/#521
    // mutant-discriminating): jsdom fires onClick on programmatically disabled
    // buttons, so the ref latch is the only guard in the window — WITHOUT it the
    // second press re-enters the handler. The hanging first settle holds the await
    // window open so the committed face is observable mid-window; the post-flush
    // re-click leg proves the held latch survives. HOLD verdict (#519 discipline):
    // the only rejection exposure is applyDamageToTarget's corrupt-data guards (not
    // a production-props path), no retry face exists, and the slot is spent BEFORE
    // the damage leg — catch-release would re-arm a second spend. See component comment.
    it('same-tick double-press replaces ONCE — the second press stands down on the latch (committed face inert)', async () => {
        let resolveConfirm;
        confirmWarMagicSpell.mockReturnValueOnce(new Promise(r => { resolveConfirm = r; }))
        render(<WarMagicSpellModal {...makeProps()} />)
        fireEvent.click(screen.getByRole('button', { name: /Web/ }))

        act(() => {
            const confirm = replaceButton()
            confirm.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            confirm.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        })

        // ONE dispatch with the exact args.
        expect(confirmWarMagicSpell).toHaveBeenCalledTimes(1)
        expect(confirmWarMagicSpell).toHaveBeenCalledWith(mockAction, mockPlayerStats, mockCampaignName, 'Web')

        // Committed face: both footer faces inert for the whole pending window
        // plus the family committed-note.
        expect(replaceButton()).toBeDisabled()
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument()

        // User-face re-click during the pending window — still no second dispatch.
        fireEvent.click(replaceButton())
        expect(confirmWarMagicSpell).toHaveBeenCalledTimes(1)

        // The wait ends: the replacement completes EXACTLY ONCE — result view,
        // one dispatch for the whole cycle, latch still held.
        await act(async () => {
            resolveConfirm({ type: 'popup', payload: { description: '<b>Improved War Magic</b>: Cast <b>Web</b>.<br/>Weapon attack: Hit' } })
        })
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument()
        expect(confirmWarMagicSpell).toHaveBeenCalledTimes(1)
        expect(mockOnClose).not.toHaveBeenCalled()
    })
})
