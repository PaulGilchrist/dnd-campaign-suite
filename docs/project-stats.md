# Project Statistics

> Auto-generated on Sun, Dec 27, 2026 (UTC) — deterministic project-stats scan.

## Summary

| Metric | Production | Test | Total |
|---|---|---|---|
| Source files | 1,693 | 4,113 | 5,806 |
| Source lines | 365,998 | 978,575 | 1,344,573 |

| Test-to-code ratio | Value |
|---|---|
| Test files / production files | 242.9% |
| Test lines / production lines | 267.4% |

## Language Breakdown

Code files only (JSON excluded). `.jsx`/`.tsx` grouped into their parent language.

| Language | Files | Lines |
|---|---|---|
| JavaScript | 5,795 | 1,342,693 |
| Python | 11 | 1,880 |
| **Total** | **5,806** | **1,344,573** |

## JSON

| Category | Files | Lines |
|---|---|---|
| Config JSON (all .json except public/data) | 12 | 63,204 |
| Data JSON (public/data/**) | 41 | 184,753 |

Data JSON: **41** files, avg **4,506** lines/file, median **306** lines/file.

### Data JSON size distribution

| Bucket (lines/file) | Files |
|---|---|
| <20 | 6 |
| 20-100 | 8 |
| 100-500 | 7 |
| 500+ | 20 |

### Data JSON by subfolder under `public/data`

| Subfolder | Files | Lines |
|---|---|---|
| public/data/ | 29 | 133,795 |
| public/data/2024 | 8 | 33,539 |
| public/data/world-maps | 3 | 16,910 |
| public/data/homebrew | 1 | 509 |

## File Size Distribution (src/ production code)

Non-test source files under `src/`: **1,601** files, avg **216** lines/file, median **123** lines/file.

| Bucket (lines/file) | Files |
|---|---|
| <50 | 355 |
| 50-200 | 720 |
| 200-500 | 365 |
| 500+ | 161 |

## Largest Production Files (Top 10)

From `src/` and subfolders, excluding JSON and test files.

| # | File | Lines |
|---|---|---|
| 1 | `src/components/encounter/MonsterCardHelpers.js` | 3,980 |
| 2 | `src/components/encounter/MonsterCardModal.jsx` | 3,579 |
| 3 | `src/components/char-sheet/modals/shared/SaveAttackAoeModal.jsx` | 2,833 |
| 4 | `src/hooks/combat/saveProcessing.js` | 2,137 |
| 5 | `src/services/combat/conditions/targetEffectDefinitions.js` | 1,907 |
| 6 | `src/services/automation/handlers/reactions/reactionDamageHandler.js` | 1,852 |
| 7 | `src/services/rules/combat/applyDamage.js` | 1,837 |
| 8 | `src/services/rules/spells/spellPreparationService.js` | 1,796 |
| 9 | `src/hooks/combat/handlers/handlePlainDamage.js` | 1,675 |
| 10 | `src/App.jsx` | 1,650 |

## Largest Test Files (Top 10)

All test source files (repo-wide), excluding JSON.

| # | File | Lines |
|---|---|---|
| 1 | `src/services/automation/handlers/reactions/reactionDamageHandler.test.js` | 2,154 |
| 2 | `src/components/char-sheet/CharSheet.handlers4.test.jsx` | 1,571 |
| 3 | `src/services/automation/handlers/combat/bonusActionAttackHandler.test.js` | 1,470 |
| 4 | `server/routes/log.test.js` | 1,382 |
| 5 | `server/routes/maps.test.js` | 1,377 |
| 6 | `server/utils/changeData.test.js` | 1,349 |
| 7 | `src/services/automation/handlers/class-fighter-rogue/warMagicSpellHandler.test.js` | 1,327 |
| 8 | `server/routes/notes.test.js` | 1,278 |
| 9 | `src/services/automation/handlers/class-ranger/primalCompanionHandler.test.js` | 1,263 |
| 10 | `server/routes/spell-overlay.test.js` | 1,257 |

## Largest Data JSON Files (Top 10)

| # | File | Lines |
|---|---|---|
| 1 | `public/data/monsters.json` | 75,537 |
| 2 | `public/data/world-maps/faerun-overview.json` | 16,762 |
| 3 | `public/data/2024/spells.json` | 14,952 |
| 4 | `public/data/classes.json` | 14,002 |
| 5 | `public/data/2024/classes.json` | 13,548 |
| 6 | `public/data/spells.json` | 11,281 |
| 7 | `public/data/magic-items.json` | 9,294 |
| 8 | `public/data/equipment.json` | 5,106 |
| 9 | `public/data/travel-challenges.json` | 3,975 |
| 10 | `public/data/2024/feats.json` | 3,575 |

## Code Health

| Signal | Count |
|---|---|
| TODO | 0 |
| FIXME | 3 |
| HACK | 3 |

Comment density: **230,581** comment lines / **1,113,992** code lines = **0.207** (comment:code, using // and # line markers).

Total dependencies (package.json): **32** (13 runtime + 19 dev).

## Git Churn (last 90 days)

Most-frequently-modified files, excluding generated/binary/runtime dirs (includes `public/data`).

| # | File | Commits |
|---|---|---|
| 1 | `docs/test-setup-playbook.md` | 1,687 |
| 2 | `docs/app-exploration.md` | 1,291 |
| 3 | `docs/test-monster-registry.json` | 331 |
| 4 | `docs/test-character-registry.json` | 327 |
| 5 | `public/data/monsters.json` | 220 |
| 6 | `docs/monster-actions-manifest.json` | 208 |
| 7 | `docs/automations-manifest.json` | 179 |
| 8 | `.opencode/plans/test-maintain-bugs.md` | 122 |
| 9 | `src/App.jsx` | 100 |
| 10 | `src/components/initiative/Initiative.jsx` | 84 |

## Methodology & Notes

- Source file types counted: `.js .jsx .ts .tsx .py .go .rs .java .c .h .cpp .hpp .swift .rb .php .sh .yaml .yml`. JSON is tracked separately.
- Test file = path under `/test/ /tests/ /__tests__/ /spec/` or filename matching `*.test.* *.spec.* *_test.* test_*.*`.
- `Data JSON` = `public/data/**`; `Config JSON` = every other `.json`.
- Excluded dirs: built-in generated/vendored/binary dirs plus `public/campaigns, .playwright-mcp, playwright-report` from `--exclude`.
- File size distribution & largest production files are scoped to `src/`.
