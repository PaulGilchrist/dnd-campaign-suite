// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Rules-launchpad popup-block feedback lane (backlog 2026-11-12 TE): openRules
// used to ignore window.open's return, so a browser-blocked popup left the
// click silent. Blocked face (falsy return) must fire the app's existing toast
// idiom (role=status div, local state + auto-hide — there is no shared toast
// utility to spy, so the lane is asserted on its a11y role, not its CSS class).
// Allowed face (truthy return) must launch the external URL in a new tab
// exactly as before with NO toast. openRules appends ?theme= so dnd-tools
// opens matching the GM's choice; jsdom has no stored theme, so the carried
// value defaults to dark.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import Sidebar from './Sidebar.jsx';

const RULES_URL_THEMED = 'https://paulgilchrist.github.io/dnd-tools/rules/general?theme=dark';
const BLOCKED_COPY = 'Popup blocked — allow popups for this site to open the Rules reference';
// Mirrors RULES_TOAST_AUTO_HIDE_MS in Sidebar.jsx — the display-only auto-hide
// window (benign UI timer; asserted with fake timers, not real waits).
const TOAST_AUTO_HIDE_MS = 2500;

function renderSidebar() {
  return render(<Sidebar
    campaignName="test-campaign"
    characters={[]}
    activeCharacter={null}
    isLocalhost
    activeView="charSheet"
    onBackToCampaigns={vi.fn()}
    onAddCharacter={vi.fn()}
    onCharacterClick={vi.fn()}
  />);
}

const clickRules = () => fireEvent.click(screen.getByRole('button', { name: /Rules/ }));

// DOM cleanup is handled by src/test/setup.js's global afterEach.
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Sidebar Rules launchpad popup-block feedback', () => {
  it('blocked popup: window.open returning null shows the popup-blocked toast with exact copy', () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    renderSidebar();
    clickRules();

    expect(openSpy).toHaveBeenCalledWith(RULES_URL_THEMED, '_blank');
    expect(screen.getByRole('status')).toHaveTextContent(BLOCKED_COPY);
  });

  it('allowed popup: a tab handle launches the URL exactly once with NO toast before or after the click', () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({ focus: () => {} });
    renderSidebar();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    clickRules();

    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('the blocked toast auto-hides on its own after the display window, without interaction', () => {
    vi.useFakeTimers();
    vi.spyOn(window, 'open').mockReturnValue(null);
    renderSidebar();
    clickRules();
    expect(screen.getByRole('status')).toBeInTheDocument();

    act(() => { vi.advanceTimersByTime(TOAST_AUTO_HIDE_MS); });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});