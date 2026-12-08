#!/usr/bin/env python3
"""Saga-density scorer: for each bullet line, estimate the bytes held in
SAGA-marked clauses (witness narratives, dead-face retellings, run
attributions, superseded-face retellings) vs protected law bytes.
Outputs lines ranked by estimated saga bytes."""
import re

SAGA_MARKERS = re.compile(
    r'(lived|witness|DEAD|supersed|retired?\b|historic|old |re-lived|'
    r'first ride|first live|first read|first witness|was fiction|no longer|'
    r'anymore|pre-fix|pre-compaction|era\b|saga|chronicle|re-derived|'
    r're-proved|re-proven|re-verified|re-lived|corrected in place|'
    r'\brun [A-Z]{2}\b|\brun-[A-Z]{2}\b|improve 2026|fix 2026|'
    r'was the|used to|earlier|previous face|stale-on|'
    r'filed a|false-negative|false negative|scare|phantom)',
    re.IGNORECASE)

DATE_ATTR = re.compile(r'\(?(?:lived |improve |fix )?2026-\d{2}-\d{2}\)?')


def clause_is_saga(clause):
    if SAGA_MARKERS.search(clause):
        return True
    return False


def main():
    with open('docs/test-setup-playbook.md', encoding='utf-8') as f:
        lines = f.read().split('\n')
    results = []
    for idx, line in enumerate(lines):
        if not line.startswith('- **'):
            continue
        total = len(line.encode('utf-8'))
        # split into clauses on ; . — : but keep it coarse
        clauses = re.split(r'(?<=[;])\s|(?<=\))\s—\s', line)
        saga_bytes = 0
        for cl in clauses:
            if clause_is_saga(cl):
                saga_bytes += len(cl.encode('utf-8'))
        results.append((saga_bytes, total, idx + 1, line[:100]))
    results.sort(reverse=True)
    total_saga = sum(s for s, _, _, _ in results)
    total_all = sum(t for _, t, _, _ in results)
    print(f'bullets: {len(results)}  total: {total_all}  saga-marked: {total_saga}')
    print('\n=== TOP 60 BY SAGA-MARKED BYTES (saga, total, line, head) ===')
    for s, t, ln, head in results[:60]:
        print(f'{s:6d} /{t:6d}  L{ln:4d}  {head}')


if __name__ == '__main__':
    main()
