import { lazy, Suspense, useState, useEffect, useRef, useCallback } from 'react';
import DiceTray from './DiceTray.jsx';
import { ToolbeltSettings } from './ToolbeltSettings.jsx';
import { addEntry } from '../../services/ui/logService.js';
import { CAMPAIGN_TYPE_BADGES } from '../../services/campaign/campaignMetaService.js';
import { VIEW_LABELS, NAV_ITEMS, getViewLabel } from '../../services/ui/sidebarNav.js';
import { canCreateCharacter } from '../../services/ui/characterPermissions.js';
import { useSmallScreen } from '../../hooks/ui/useSmallScreen.js';
import useJourneyChoices from '../../hooks/management/useJourneyChoices.js';
import './Sidebar.css';

// The 3D dice stage (three.js + the GLB models) only loads on the first roll,
// so the sidebar stays cheap on every page — same lazy-seam dnd-tools shipped.
const DiceStage = lazy(() => import('../dice-roller/DiceStage.jsx'));

const RULES_URL = 'https://paulgilchrist.github.io/dnd-tools/rules/general';

// Popup-blocked feedback for the Rules launchpad (backlog 2026-11-12 TE):
// window.open returns null when the browser blocks the popup, leaving the
// click otherwise silent. One short sentence naming the failure and the fix.
const RULES_POPUP_BLOCKED_MESSAGE =
    'Popup blocked — allow popups for this site to open the Rules reference';
// Mirrors the .sessions-toast/.encounter-toast/.music-toast auto-hide window.
const RULES_TOAST_AUTO_HIDE_MS = 2500;

function openRules(showBlockedToast) {
    // Carry the current theme across so dnd-tools opens matching the GM's
    // choice (dnd-tools reads ?theme= on load). Defaults to dark when unset.
    let theme = 'dark';
    try {
        if (localStorage.getItem('theme') === 'light') theme = 'light';
    } catch { /* storage unavailable — keep dark */ }
    const popup = window.open(`${RULES_URL}?theme=${theme}`, '_blank');
    // Blocked popups return falsy — without this the click looked dead
    // (no toast, no view change; live-simulated with window.open→null).
    if (!popup) showBlockedToast(RULES_POPUP_BLOCKED_MESSAGE);
}

function activeClass(activeView, view) {
    return `sidebar-section-header${activeView === view ? ' active' : ''}`;
}

// Dice-tray author stamp (log-honesty standard: no characterName → the log's
// empty author slot, never a fabricated identity — the LogGeneric.test.jsx
// header-honesty pin). Active character → that character's name (the same
// stamp every other log lane gives the acting character); no character on the
// GM machine → 'GM' (documented existing behavior); no character on a visitor
// → NO key at all, so a LAN player's roll is never misattributed to the GM.
function diceAuthorStamp(activeCharacter, isLocalhost) {
    if (activeCharacter) return { characterName: activeCharacter.name };
    return isLocalhost ? { characterName: 'GM' } : {};
}

function getActiveInfo(activeView, activeCharacter, isLocalhost) {
    if (activeView === 'charSheet' && activeCharacter) {
        return { label: activeCharacter.name, icon: 'fa-user' };
    }
    // F13 (Item 7): the nav drawer's active-view banner honors the visitor
    // playerLabel too ("Map"), so it never names the view differently from the
    // nav button that opened it.
    return { label: getViewLabel(activeView, isLocalhost), icon: VIEW_LABELS[activeView]?.icon || '' };
}

function NavButton({ item, activeView, handlers, isLocalhost, hiddenViews = [], rulesToast, showRulesToast, onNavigate }) {
    if (item.localhostOnly && !isLocalhost) return null;
    // Toolbelt (Item 1): a GM-hidden view disappears for EVERY device in the
    // campaign. localhostOnly runs FIRST — a visitor never sees GM views
    // whatever the toolbelt says, and hiding never un-hides anything.
    if (item.view && hiddenViews.includes(item.view)) return null;

    const { label, icon } = VIEW_LABELS[item.view] || item;
    const displayLabel = !isLocalhost && item.playerLabel ? item.playerLabel : label;

    if (item.external) {
        return (
            <>
                {/* onNavigate lets the small-screen drawer close on this pick too —
                    the Rules popup opens in a new tab, so the drawer would
                    otherwise linger over the unchanged view. */}
                <button className="sidebar-section-header" onClick={() => { openRules(showRulesToast); onNavigate(); }}>
                    <i className={`fa-solid ${icon}`}></i> {displayLabel} <i className="fa-solid fa-external-link-alt fa-xs"></i>
                </button>
                {/* Popup-blocked feedback rides the app's toast lane (role=status,
                    local state + auto-hide — mirrors MusicToast/SessionsToast). */}
                {rulesToast && (
                    <div className="sidebar-toast" role="status">
                        <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
                        <span className="sidebar-toast-text">{rulesToast}</span>
                    </div>
                )}
            </>
        );
    }

    // In-app help drawer opener (Phase 3): an overlay, not a view — no
    // activeView highlight applies.
    if (item.help) {
        return (
            <button className="sidebar-section-header" onClick={handlers.onHelpClick}>
                <i className={`fa-solid ${icon}`}></i> {displayLabel}
            </button>
        );
    }

    return (
        <button className={activeClass(activeView, item.view)} onClick={handlers[item.onClick]}>
            <i className={`fa-solid ${icon}`}></i> {displayLabel}
        </button>
    );
}

function CharacterList({ characters, activeView, activeCharacter, onAddCharacter, onCharacterClick, deleteErrorName, onDismissDeleteError }) {
    // Roster collapse is per-client display state (no localStorage lane — the
    // header is a keyboard-focusable disclosure button, same tag tier as every
    // other sidebar-section-header; defaults to expanded, matching the
    // always-expanded mount behaviour of commit 9c3f99481).
    const [rosterExpanded, setRosterExpanded] = useState(true);
    return (
        <div className="sidebar-section">
            <button
                className="sidebar-section-header"
                onClick={() => setRosterExpanded((prev) => !prev)}
            >
                Characters
            </button>
            {rosterExpanded && (
                <div className="sidebar-submenu">
                    {/* Players create their own characters (owner ruling
                        2026-12-07): the door is open on every device, so a
                        newcomer can join a table and build their sheet. The
                        server create lane answers every origin too. */}
                    {canCreateCharacter() && (
                        <button className="sidebar-link add-character" onClick={onAddCharacter}>
                            <i className="fa-solid fa-plus"></i> Add Character
                        </button>
                    )}
                    {characters.map((char, index) => (
                        <button
                            key={`${char.name}-${index}`}
                            className={`sidebar-link${activeView === 'charSheet' && activeCharacter && activeCharacter.name === char.name ? ' active' : ''}`}
                            onClick={() => onCharacterClick(char)}
                        >
                            {char.name}
                        </button>
                    ))}
                    {/* Persistent counterpart to the transient delete-failure alert:
                        a failed DELETE never broadcasts SSE, so nothing else heals
                        the view — surface it here until dismissed or a later delete
                        succeeds. The roster link itself stays live (char NOT deleted). */}
                    {deleteErrorName && (
                        <div className="sidebar-delete-error" role="alert">
                            <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
                            <span className="sidebar-delete-error-text">
                                Delete failed: {deleteErrorName} — server error; the character is still in the roster.
                            </span>
                            <button
                                className="sidebar-delete-error-dismiss"
                                aria-label={`Dismiss delete error for "${deleteErrorName}"`}
                                onClick={onDismissDeleteError}
                            >
                                <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// GM-only sidebar footer (Admin row + the toolbelt opener/dialog). Extracted
// as a module-level renderer (NavButton/CharacterList precedent) so the
// toolbelt's conditional rows live HERE and Sidebar stays inside its
// complexity budget. The dialog open flag is per-client UI state.
function SidebarFooter({ campaignName, isLocalhost, activeView, hiddenViews = [], onRepairClick, onSaveHiddenViews }) {
    const [toolbeltOpen, setToolbeltOpen] = useState(false);
    // Journey-choices gate (travel-route-choices plan): the campaign-meta
    // toggle rides the same hook HexMap's picker gate reads, so the dialog
    // and the map lane converge on the same live byte.
    const { journeyChoices, saveJourneyChoices } = useJourneyChoices(campaignName);
    if (!isLocalhost) return null;
    return (
        <>
            <div className="sidebar-footer">
                {/* Admin stays a nav row (honors the toolbelt); the "Sidebar"
                    gear is the toolbelt opener itself — always present on GM,
                    never hideable, or a GM could lock themselves out of the
                    settings. */}
                {!hiddenViews.includes('campaignRepair') && (
                    <button
                        className={activeClass(activeView, 'campaignRepair')}
                        onClick={onRepairClick}
                    >
                        <i className="fa-solid fa-gears"></i> Admin
                    </button>
                )}
                {onSaveHiddenViews && (
                    <button
                        className="sidebar-section-header"
                        onClick={() => setToolbeltOpen(true)}
                        title="Choose which views appear in the sidebar for this campaign"
                    >
                        <i className="fa-solid fa-pen-to-square"></i> Sidebar
                    </button>
                )}
            </div>
            {toolbeltOpen && (
                <ToolbeltSettings
                    hiddenViews={hiddenViews}
                    onClose={() => setToolbeltOpen(false)}
                    onSave={onSaveHiddenViews}
                    journeyChoices={journeyChoices}
                    onSaveJourneyChoices={saveJourneyChoices}
                />
            )}
        </>
    );
}

function Sidebar({ campaignName, characters, activeCharacter, onBackToCampaigns, onAddCharacter, onCharacterClick, onInitiativeClick, onEncounterClick, onFactionsClick, onGMScreenClick, onMapsClick, onMusicClick, onNotesClick, onQuestsClick, onQuestBoardClick, onNPCsClick, onSessionsClick, onInventoryClick, onSettlementsClick, onDungeonsClick, onCampaignBuilderClick, onLogClick, onChronicleClick, onRepairClick, onHelpClick, onRenameCampaign: _onRenameCampaign, onDeleteCampaign: _onDeleteCampaign, isLocalhost, activeView, deleteErrorName, onDismissDeleteError, campaignType = 'standard', hiddenViews, onSaveHiddenViews }) {
    // The die currently on stage (null = no die). The 3D stage rolls the face
    // itself and reports the settled value; there is NO auto-hide — the die
    // stays until the player clicks it (dnd-tools' DiceStage law). Pure
    // per-client UI state: never the runtime store.
    const [activeDie, setActiveDie] = useState(null);
    // Collapsible small-screen nav (backlog 2026-11-23 collapsible-sidebar):
    // below SMALL_SCREEN_MAX_PX the fixed sidebar docks off-canvas (Sidebar.css
    // 768px media block) behind a toggle, and .app-body releases its 180px
    // gutter to a slim toggle column. `navOpen` is per-client local UI state
    // (plain useState — never the runtime store), default collapsed; two tabs
    // collapse independently. Desktop never renders the toggle and keeps the
    // always-visible sidebar (the drawer classes/attr stay off at ≥ breakpoint).
    const smallScreen = useSmallScreen();
    const [navOpen, setNavOpen] = useState(false);
    const drawerOpen = smallScreen && navOpen;
    const navRef = useRef(null);
    const toggleRef = useRef(null);
    const closeNav = useCallback(() => {
        setNavOpen(false);
        // Close-restore twin of the app's modal law (useModalDismiss/Popup
        // precedent): focus returns to the toggle, which unmounts nothing it
        // still needs — on desktop the toggle ref is simply null (no-op).
        toggleRef.current?.focus();
    }, []);
    // Escape closes, matching the HelpDrawer/app-wide modal idiom.
    useEffect(() => {
        if (!drawerOpen) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') closeNav(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [drawerOpen, closeNav]);
    // Opening the drawer focuses the nav (the toggle "opens/focuses
    // navigation"); tabIndex={-1} makes the container programmable-focusable
    // so screen readers announce the region and Tab continues into the links.
    useEffect(() => {
        if (drawerOpen) navRef.current?.focus();
    }, [drawerOpen]);
    // Crossing back to desktop must not leave a latent open flag behind — a
    // later resize down would otherwise pop the drawer open unbidden.
    useEffect(() => {
        if (!smallScreen) setNavOpen(false);
    }, [smallScreen]);
    // Display-only Rules-launchpad feedback (popup blocked) — mirrors the
    // sessions/encounter/music toast idiom (auto-hide timer is a benign UI
    // category, display only, no game state).
    const [rulesToast, setRulesToast] = useState(null);
    const showRulesToast = (message) => {
        setRulesToast(message);
        setTimeout(() => setRulesToast(null), RULES_TOAST_AUTO_HIDE_MS); // toast auto-hide (display only, no game state)
    };

    // The tray names the die; the 3D stage rolls the face and reports the
    // settled value through onResult — the log row is stamped THERE, so the
    // logged value is always the face the table just saw. The small-screen
    // drawer closes on the roll too (selectAndClose idiom): the die flies at
    // z-900 and the open drawer (z-1000+) would cover it — on desktop
    // closeNav is an observable no-op.
    const handleDiceRoll = ({ label }) => {
        setActiveDie({ type: label, token: Date.now() });
        closeNav();
    };

    const handleDiceResult = (label, value) => {
        addEntry(campaignName, {
            type: 'roll',
            rollType: 'dice',
            ...diceAuthorStamp(activeCharacter, isLocalhost),
            name: `Dice Tray ${label}`,
            rolls: [value],
            total: value,
            formula: label,
        }).catch((e) => { console.error('[Sidebar] Failed to log dice tray roll:', e); });
    };

    const { label: activeLabel, icon: activeIcon } = getActiveInfo(activeView, activeCharacter, isLocalhost);
    // Every destination pick (nav header, roster link, Add Character, Rules,
    // Help, Campaigns exit, Admin) also closes the small-screen drawer, so
    // selecting a view returns the content area to full width. On desktop
    // closeNav is an observable no-op (no toggle mounted, navOpen already
    // false), so one wrapper covers both tiers.
    const selectAndClose = (fn) => (...args) => { fn(...args); closeNav(); };
    const navHandlers = {
        onEncounterClick, onFactionsClick, onGMScreenClick, onInitiativeClick, onLogClick,
        onMapsClick, onMusicClick, onNPCsClick, onNotesClick, onQuestsClick, onQuestBoardClick,
        onSessionsClick, onInventoryClick, onSettlementsClick, onDungeonsClick, onCampaignBuilderClick,
        onChronicleClick, onHelpClick,
    };
    for (const key of Object.keys(navHandlers)) navHandlers[key] = selectAndClose(navHandlers[key]);
    const typeBadge = CAMPAIGN_TYPE_BADGES[campaignType];
    const navItems = campaignType === 'arena'
        ? NAV_ITEMS.filter(item => !item.arenaHidden)
        : NAV_ITEMS;

    return (
        <>
            {/* Small-screen-only toggle (never rendered at desktop widths —
                the sidebar is permanent there). Doubles as the drawer's close
                (×) while open: it outranks the backdrop/drawer z-tiers so it
                stays clickable; keyboard-native (Enter/Space on a button). */}
            {smallScreen && (
                <button
                    ref={toggleRef}
                    className="sidebar-nav-toggle no-print"
                    onClick={() => (navOpen ? closeNav() : setNavOpen(true))}
                    aria-expanded={navOpen}
                    aria-controls="sidebar-nav"
                    aria-label={navOpen ? 'Close navigation' : 'Open navigation'}
                >
                    <i className={`fa-solid ${navOpen ? 'fa-xmark' : 'fa-bars'}`} aria-hidden="true"></i>
                </button>
            )}
            {/* Backdrop mirrors HelpDrawer: pure-click dismiss over the
                dimmed page while the nav drawer is open. */}
            {drawerOpen && <div className="sidebar-nav-backdrop" onClick={closeNav}></div>}
            <nav
                id="sidebar-nav"
                ref={navRef}
                tabIndex={-1}
                inert={smallScreen && !navOpen}
                className={`sidebar no-print${drawerOpen ? ' sidebar--drawer-open' : ''}`}
            >
                <div className="sidebar-header">
                    <div className="campaign-name">{campaignName}</div>
                    {typeBadge && (
                        <div className={`sidebar-campaign-badge sidebar-campaign-badge--${typeBadge.cls}`}>
                            <i className={typeBadge.icon}></i> {typeBadge.label}
                        </div>
                    )}
                </div>
                {activeView && (
                    <div className="sidebar-active-indicator">
                        <i className={`fa-solid ${activeIcon}`}></i>
                        <span>{activeLabel}</span>
                    </div>
                )}

                <button className="sidebar-section-header" onClick={selectAndClose(onBackToCampaigns)}>
                    <i className="fa-solid fa-arrow-left"></i> Campaigns
                </button>

                <CharacterList
                    characters={characters}
                    activeView={activeView}
                    activeCharacter={activeCharacter}
                    onAddCharacter={selectAndClose(onAddCharacter)}
                    onCharacterClick={selectAndClose(onCharacterClick)}
                    deleteErrorName={deleteErrorName}
                    onDismissDeleteError={onDismissDeleteError}
                />

                {navItems.map((item) => (
                    <NavButton
                        key={item.view || (item.help ? 'help' : 'rules')}
                        item={item}
                        activeView={activeView}
                        handlers={navHandlers}
                        isLocalhost={isLocalhost}
                        hiddenViews={hiddenViews}
                        rulesToast={rulesToast}
                        showRulesToast={showRulesToast}
                        onNavigate={closeNav}
                    />
                ))}
                <SidebarFooter
                    campaignName={campaignName}
                    isLocalhost={isLocalhost}
                    activeView={activeView}
                    hiddenViews={hiddenViews}
                    onRepairClick={selectAndClose(onRepairClick)}
                    onSaveHiddenViews={onSaveHiddenViews}
                />
                <DiceTray onRoll={handleDiceRoll} />
            </nav>
            {/* The stage renders OUTSIDE the nav: the sidebar is a fixed
                z-index:100 stacking context, and the die must fly over the
                whole app (DiceStage.css pins the 900 band). */}
            {activeDie && (
                <Suspense fallback={null}>
                    <DiceStage
                        dieType={activeDie.type}
                        rollToken={activeDie.token}
                        onResult={(value) => handleDiceResult(activeDie.type, value)}
                        onDismiss={() => setActiveDie(null)}
                    />
                </Suspense>
            )}
        </>
    );
}

export default Sidebar;
