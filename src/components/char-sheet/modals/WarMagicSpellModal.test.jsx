// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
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
        // Rows are real <button>s (semantic upgrade, fix pin pass #271) — the
        // getByRole('button') queries above already pin that; per-option detail
        // spans render from optionDetails.
        expect(screen.getByText('Level 2')).toBeInTheDocument()
        expect(screen.getAllByText('(1 action)')).toHaveLength(3)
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

    it('submits the last-clicked spell with exact args, shows the result view, and Done closes once', async () => {
        confirmWarMagicSpell.mockResolvedValue({
            type: 'popup',
            payload: { description: '<b>Improved War Magic</b>: Cast <b>Web</b>.<br/>Weapon attack: Hit' },
        })

        render(<WarMagicSpellModal {...makeProps()} />)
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

        // The choice view (and its row buttons) is gone; 'Web' here is the
        // description text in the result body. Markup survival is pinned by
        // the sanitization test below.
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

    // ── Sanitization routing (fixpass⚠#11 Wave A #4): the result body is an
    // INTENTIONAL dangerouslySetInnerHTML surface — buildWarMagicPopupDescription
    // deliberately wraps action.name/selectedSpellName/GM-authored targetName in
    // <b> — so the sink must route the description through the real sanitizeHtml
    // (src/services/ui/sanitize.js, UNMOCKED here; the allowlist itself is
    // exhaustively covered by sanitize.test.js). This test pins the modal-specific
    // contract only: hostile bytes around the targetName never mount as elements,
    // while the intentional wrappers survive as markup (not escaped to text).
    it('routes the result description through sanitizeHtml — hostile targetName is stripped, intentional <b> wrappers survive as markup', async () => {
        const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>';
        confirmWarMagicSpell.mockResolvedValue({
            type: 'popup',
            payload: { description: `<b>Improved War Magic</b>: Cast <b>Web</b> (level 2 spell slot expended) at <b>${hostile}</b>.<br/>Weapon attack: Hit` },
        });
        const { container } = render(<WarMagicSpellModal {...makeProps()} />)
        fireEvent.click(screen.getByRole('button', { name: /Burning Hands/ }))
        fireEvent.click(screen.getByRole('button', { name: /Web/ }))
        fireEvent.click(replaceButton())
        await screen.findByRole('button', { name: 'Done' })

        const body = container.querySelector('.sp-body')
        expect(body).not.toBeNull()
        // Hostile tags never become elements and their raw bytes never survive —
        // mutant-discriminating against a raw (unsanitized) sink.
        expect(body.querySelector('script')).toBeNull()
        expect(body.querySelector('img')).toBeNull()
        expect(body.innerHTML).not.toContain('<script')
        expect(body.innerHTML).not.toContain('<img')
        // Intentional wrappers remain as elements — mutant-discriminating against
        // a whole-body plain-escape "fix" (TacticalMasterModal.test idiom).
        expect(body.querySelectorAll('b')).toHaveLength(3)
        expect(body.innerHTML).not.toContain('&lt;b&gt;')
        expect(body).toHaveTextContent('Weapon attack: Hit')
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
