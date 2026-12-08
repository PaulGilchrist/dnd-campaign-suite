# Playbook condensation tooling

Reusable tools for condensing `docs/test-setup-playbook.md` when it outgrows its
soft size target. Built for the 2026-12-08 purpose-criterion condensation
(owner ruling: the playbook exists to onboard NEW AI sessions quickly — data
that does not serve that can be removed; the frozen archives + git retain it).

Run everything from the repo root. Python 3, no dependencies.

## The workflow (read this first)

1. **FREEZE FIRST.** Append the full pre-condensation file as a new freeze-point
   snapshot to `docs/test-setup-playbook-archive-2026-12.md` (precedent: freeze
   points at 2026-12-04 and 2026-12-08). Every removal must stay grep-recoverable.
   ```sh
   { printf '\n\n---\n\n# PRE-COMPACTION SNAPSHOT — <date> (freeze point N)\n\n...\n\n'; \
     git show <head>:docs/test-setup-playbook.md; } >> docs/test-setup-playbook-archive-2026-12.md
   ```
2. **MECHANICAL PASS** (`mech-pass.py preview` → review → `apply`): strips
   decorations only (run-letter attributions, `lived/improve/fix` tails,
   provenance parentheticals). PREVIEW FIRST and review the match list — the
   pass is backtick/quote-aware (copy bytes like CSS selectors `.a .b` and
   `"Bandit 1  "` trailing spaces are sacred) but always verify before apply.
3. **EDITORIAL PASS**, either by hand or via staged subagent waves:
   - Hand rewrites: read a bullet, write the condensed line to a temp file,
     apply with `apply.py` (line-number replacement, line count PRESERVED).
   - Staged waves: a subagent stages condensed lines to `<dir>/new/<lineno>.txt`
     (it must NOT edit the playbook), you validate with `check_staged.py`,
     review its REPORT, then apply. 9 of 25 lines in the 2026-12-08 wave were
     verbatim pure-law dumps — that is a PASS, not a failure.
4. **VERIFY** every apply: `apply.py` prints a TOKEN-LOSS REPORT (backtick spans
   and quoted copy strings present in the old line but absent from the new).
   Review EVERY drop; only saga/dead-face removals are acceptable.
5. **TARGET SELECTION**: `saga-score.py` ranks bullets by saga-marked clause
   density; `dup-scan.py` finds verbatim cross-bullet duplicates (the 2026-12-08
   run found ZERO — the Dec-4 pass had already deduped).
6. **COMMIT** as `docs(playbook): condense ...` with the byte delta in the
   subject.

## Hard-won invariants

- **Line count is preserved by every tool here** (line-number replacement).
  Any edit that CHANGES line count (e.g. a charter insertion) shifts every
  subsequent line number — re-key staged files by title-grep before applying,
  or finish structural edits before dispatching waves. This bit the 2026-12-08
  run: a +4-line charter edit landed mid-wave.
- **Backtick spans and quoted copy are sacred.** Locators, selectors, class
  names, aria-labels, commit hashes, exact UI/error copy (including trailing
  spaces inside quotes) must survive every condensation. The harnesses enforce
  this mechanically.
- **Quote-check pitfall**: testing quote survival against backtick-stripped
  text reports every surviving quote as lost (the strips remove the quotes'
  context). Test quotes as raw substrings of the new line. (`check_staged.py`
  had this bug on 2026-12-08; fixed.)
- **Marker substring pitfall**: decoration markers need word boundaries —
  "unsu**ffix**ed" contains "fix" and once caused a meaningful parenthetical
  to be deleted.
- **`check_staged.py` quote check** compares against the raw new line; the
  `norms()` helper (backtick/quote span stripper) is for artifact scans only.
- **Expected yields** (2026-12-08 measurements): chronicle-style bullets
  36–90%, dense-law bullets 2–20%, saga-picked bullets 3–9%. If a "saga-dense"
  pick yields ~0%, it is dense law — do not invent cuts to hit a percentage.
- **The ~650 KB cap is a SOFT target** (owner ruling 2026-12-08): the purpose
  criterion is primary. The 2026-12-08 condensation landed at ~768 KB because
  the remaining mass is live law. Never cut protected content to hit a byte
  number.

## Tools

| Tool | Purpose |
|---|---|
| `mech-pass.py preview\|apply` | Decoration-removal pass (B1 provenance parentheticals, B2 lived-tails, B3 run attributions). Preview prints matches; apply rewrites in place. |
| `apply.py <tmpdir>` | Line-number replacement from `<tmpdir>/mapping.json` (`{"<lineno>": "<path-to-new-line-file>"}`); prints byte delta + TOKEN-LOSS REPORT. |
| `check_staged.py <lineno>... [staged-dir]` | Validates `<staged-dir>/<lineno>.txt` against the current playbook line: backtick/quote survival, artifact introduction, `- **` prefix, minimum-shrink WARN. Exit 1 on FAIL. |
| `saga-score.py` | Ranks bullets by saga-marked clause bytes (target selection for editorial waves). |
| `dup-scan.py` | Cross-bullet verbatim duplicate-phrase scan (12-gram index). |

## What is NOT here

Run-specific analysis scripts (worklist builders, growth-vs-commit comparators)
lived in `logs/playbook-condense/` (gitignored scratch, deleted after the run) —
their targets change every run and were not worth promoting.