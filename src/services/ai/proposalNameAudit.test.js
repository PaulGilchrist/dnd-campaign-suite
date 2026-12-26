// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Backlog 2026-11-01 (AV) — quest_draft accept-scrutiny scrubbing lane:
// unknown proper names are named by the advisory, ledger-known names stay
// silent, and an empty/missing ledger degrades gracefully (never guesses).
// Component rendering of the chip is AiWorldConsole.name-scrutiny.test.jsx.
import { extractProperNameCandidates, findUnknownLedgerNames, ledgerNameList } from './proposalNameAudit.js';

const LEDGERS = {
    npcNames: ['Marta Copperkettle'],
    settlementNames: ['Bravor'],
};

const quest = (description, rewards) => ({ kind: 'quest_draft', name: 'The Sunken Vault', description, rewards });

// Scrub-lane glue: the extractor returns { run, sentenceStart } candidates;
// the describes below pin the PHRASES. sentenceStart rides on the candidate
// objects and is pinned through the grounding face (findUnknownLedgerNames).
const runs = text => extractProperNameCandidates(text).map(candidate => candidate.run);

describe('extractProperNameCandidates — the prose scrub', () => {
    it('finds multi-word and hyphenated candidates, joined as phrases', () => {
        expect(runs('Deliver the seal to Nobody McFakeface beneath Nowhere-on-Sea.'))
            .toEqual(['Nobody McFakeface', 'Nowhere-on-Sea']);
    });

    it('skips sentence-initial single words (verbs capitalise too) but not sentence-initial phrases', () => {
        expect(runs('Recover the ledger.')).toEqual([]);
        expect(runs('Nobody McFakeface wants it back.')).toEqual(['Nobody McFakeface']);
        expect(runs('Nowhere-on-Sea lies below.')).toEqual(['Nowhere-on-Sea']); // hyphen = name signal
    });

    it('skips acronyms/Roman numerals and lone tokens (I, A)', () => {
        expect(runs('Pay II at DC 15 for I and A.')).toEqual([]);
    });

    it('non-string / empty input is graceful', () => {
        expect(runs(null)).toEqual([]);
        expect(runs('')).toEqual([]);
        expect(runs(42)).toEqual([]);
    });
});

describe('findUnknownLedgerNames — advisory names only the unknowns', () => {
    // The exact-array expectation also pins that the quest TITLE ('The Sunken
    // Vault', ungrounded in the ledger) never enters the prose — a title is a
    // title, never an unrecognised reference.
    it('unknown names surface in order, deduped; ledger-known names stay out of mixed prose', () => {
        expect(findUnknownLedgerNames(
            quest('Deliver it to Marta on behalf of Nobody McFakeface, then warn Nobody McFakeface beneath Nowhere-on-Sea.'),
            LEDGERS,
        )).toEqual(['Nobody McFakeface', 'Nowhere-on-Sea']);
    });

    it('ledger-known name → no advisory (case-insensitive, partial-name counts)', () => {
        expect(findUnknownLedgerNames(quest('Deliver it to Marta Copperkettle in Bravor.'), LEDGERS)).toEqual([]);
        expect(findUnknownLedgerNames(quest('Report to MARTA copperkettle at dusk in Bravor.'), LEDGERS)).toEqual([]);
        expect(findUnknownLedgerNames(quest("Deliver Marta's ledger quietly."), LEDGERS)).toEqual([]); // possessive folds
        expect(findUnknownLedgerNames(quest('Deliver it to Marta.'), LEDGERS)).toEqual([]); // first name still grounds
    });

    it('rewards prose is checked alongside the description', () => {
        expect(findUnknownLedgerNames(quest('A quiet errand.', 'A nod from Nobody McFakeface'), LEDGERS))
            .toEqual(['Nobody McFakeface']);
    });

    it('empty or missing ledger → graceful silence (nothing to check against)', () => {
        const fabricated = quest('Bring it to Nobody McFakeface beneath Nowhere-on-Sea.');
        expect(findUnknownLedgerNames(fabricated, { npcNames: [], settlementNames: [] })).toEqual([]);
        expect(findUnknownLedgerNames(fabricated, null)).toEqual([]);
        expect(findUnknownLedgerNames(fabricated, undefined)).toEqual([]);
    });

    it('only quest_draft is scrutinised — sibling kinds never query the ledgers', () => {
        // The fabrication rides in `description` — the field the audit reads —
        // so a dropped kind gate would surface it instead of staying silent.
        expect(findUnknownLedgerNames({ kind: 'npc_dialogue', npcName: 'Nobody McFakeface', description: 'Nobody McFakeface waits.' }, LEDGERS)).toEqual([]);
        expect(findUnknownLedgerNames({ kind: 'rumor', description: 'Nobody McFakeface lurks.' }, LEDGERS)).toEqual([]);
        expect(findUnknownLedgerNames(null, LEDGERS)).toEqual([]);
    });
});

describe('findUnknownLedgerNames — possessive/plural face (YB 2026-11-13)', () => {
    // Documented rule: POSSESSIVE variants resolve stem-exact against the
    // ledger — a candidate is suppressed when its normalised phrase, minus a
    // trailing "'s" / "’s" (any possessive) or a plain plural "s" (ONLY when
    // the de-s stem IS an exact ledger name), equals a ledger name. Never
    // fuzzy: a typo sharing most words ("Iron Conshortium") stays flagged.
    const LEDGERS = {
        npcNames: ['Marta Copperkettle'],
        settlementNames: ['Ironhaven'],
        factionNames: ['The Iron Consortium'],
    };

    it('a ledger faction grounds verbatim and in straight-/curly-quote possessive form', () => {
        expect(findUnknownLedgerNames(quest('The Iron Consortium moved through Ironhaven quietly.'), LEDGERS)).toEqual([]);
        expect(findUnknownLedgerNames(quest("The Iron Consortium's agents watch the docks."), LEDGERS)).toEqual([]);
        expect(findUnknownLedgerNames(quest('The Iron Consortium’s agents watch the docks.'), LEDGERS)).toEqual([]);
    });

    it('plural-s candidate suppressed only when the de-s stem is an EXACT ledger name', () => {
        // Ledger "The Iron Consortium" → "The Iron Consortiums" stems to it exactly.
        expect(findUnknownLedgerNames(quest('The Iron Consortiums gather at the quay.'), LEDGERS)).toEqual([]);
        // Ledger "Iron Consortium" (no article): "Iron Consortiums" resolves…
        expect(findUnknownLedgerNames(quest('Iron Consortiums gather at the quay.'),
            { ...LEDGERS, factionNames: ['Iron Consortium'] })).toEqual([]);
        // …but a stem that is NOT a ledger name never resolves.
        expect(findUnknownLedgerNames(quest('Iron Consortiumii gather at the quay.'),
            { ...LEDGERS, factionNames: ['Iron Consortium'] })).toEqual(['Iron Consortiumii']);
    });

    it('a typo sharing most words stays flagged (never fuzzy)', () => {
        expect(findUnknownLedgerNames(quest('Spies from The Iron Conshortium gather at the quay.'), LEDGERS))
            .toEqual(['The Iron Conshortium']);
    });
});

describe('extractProperNameCandidates — epithet-particle fusion (MMM 2026-11-21)', () => {
    it('a single lowercase the/of/son between capitalised tokens joins one candidate', () => {
        expect(runs('Bring it to Zorvath the Unminted quietly.'))
            .toEqual(['Zorvath the Unminted']);
        expect(runs('Pledge to the Legion of Doom first.'))
            .toEqual(['Legion of Doom']);
        expect(runs('Bring it to Aldric son Bard.'))
            .toEqual(['Aldric son Bard']);
    });

    it('two consecutive lowercase words never fuse', () => {
        expect(runs('kneel before Zorvath the great Unminted.'))
            .toEqual(['Zorvath', 'Unminted']);
    });

    it('a particle only fuses onto a following clean capitalised name token', () => {
        // run end with no tail, punctuation break, and an acronym tail all refuse
        expect(runs('Bring it to Zorvath the')).toEqual(['Zorvath']);
        expect(runs('Bend the knee to Zorvath the. Unminted watches.')).toEqual(['Zorvath']);
        expect(runs('Bring it to Zorvath the II.')).toEqual(['Zorvath']);
    });

    it('a sentence-initial fused phrase keeps its lead verb token in the phrase', () => {
        // The scrub keeps the phrase whole; the grounding face (pinned below)
        // is what drops the lead token.
        expect(runs('Find Zorvath the Unminted.'))
            .toEqual(['Find Zorvath the Unminted']);
    });
});

describe('findUnknownLedgerNames — epithet grounding (MMM 2026-11-21)', () => {
    const LEDGERS = {
        npcNames: ['Marta Copperkettle', 'Zorvath the Unminted'],
        settlementNames: ['Bravor'],
    };

    it('an epithet ledger name grounds as a whole phrase, mid-sentence or behind a fused lead verb', () => {
        // mid-sentence: stem-exact whole phrase
        expect(findUnknownLedgerNames(quest('Bring it to Zorvath the Unminted in Bravor.'), LEDGERS)).toEqual([]);
        // sentence-start: the scrubber fuses the lead verb ("Find …"), grounding drops it
        expect(findUnknownLedgerNames(quest('Find Zorvath the Unminted at dusk.'), LEDGERS)).toEqual([]);
    });

    it('an unknown epithet surfaces as ONE flagged name, never as fragments', () => {
        expect(findUnknownLedgerNames(quest('Bring it to Vexley the Unforged.'), LEDGERS))
            .toEqual(['Vexley the Unforged']);
    });
});

describe('findUnknownLedgerNames — quest titles join the ledger (2026-11-13 AD)', () => {
    // Quest_draft cards naturally cross-reference existing ledger quests, so
    // quest titles ground candidate names exactly like faction names — same
    // stem-exact / every-word machinery, no new matcher.
    const LEDGERS = {
        npcNames: ['Marta Copperkettle'],
        settlementNames: ['Bravor'],
        questNames: ['The Lost Artifact'],
    };

    it('a verbatim or partial quest-title mention is not flagged', () => {
        expect(findUnknownLedgerNames(quest('Follow up on The Lost Artifact.'), LEDGERS)).toEqual([]);
        // article-less partial ref — every word still lives in the title
        expect(findUnknownLedgerNames(quest('Pick up where the Lost Artifact quest left off in Bravor.'), LEDGERS)).toEqual([]);
        expect(findUnknownLedgerNames(quest('Ask about Artifact lore in Bravor.'), LEDGERS)).toEqual([]);
    });

    it('the quests ledger participates in the audit (quest-only ledger still checks)', () => {
        // Before this fix a quest-only ledger was empty-to-the-audit and the
        // invented name slipped through un-checked.
        expect(findUnknownLedgerNames(quest('Finish the Lost Artifact, then warn Nobody McFakeface.'),
            { questNames: ['The Lost Artifact'] })).toEqual(['Nobody McFakeface']);
    });
});

describe('ledgerNameList — payload shape tolerance', () => {
    it('reads {npcs:[…]} / {settlements:[…]} wrappers and bare arrays', () => {
        expect(ledgerNameList({ npcs: [{ name: 'Marta' }, { name: null }, {}] }, 'npcs')).toEqual(['Marta']);
        expect(ledgerNameList([{ name: 'Bravor' }], 'settlements')).toEqual(['Bravor']);
        expect(ledgerNameList(null, 'npcs')).toEqual([]);
        expect(ledgerNameList({ npcs: 'garbage' }, 'npcs')).toEqual([]);
    });
});