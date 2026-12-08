#!/usr/bin/env python3
"""Cross-bullet duplicate-phrase scan: find long phrases (>=80 chars) that
appear in 2+ different bullets — candidates for dedup (keep canonical, replace
others with a short pointer)."""
import re
from collections import defaultdict

with open('docs/test-setup-playbook.md', encoding='utf-8') as f:
    lines = f.read().split('\n')

# index 12-grams of words per bullet line
N = 12
occ = defaultdict(set)
line_of = {}
for idx, line in enumerate(lines):
    if not line.startswith('- **'):
        continue
    words = re.findall(r'\S+', line)
    for i in range(len(words) - N + 1):
        gram = ' '.join(words[i:i + N])
        if len(gram) < 80:
            continue
        occ[gram].add(idx)

# merge overlapping grams per line-pair into maximal runs
pair_spans = defaultdict(list)
for gram, lses in occ.items():
    if len(lses) >= 2:
        lses = sorted(lses)
        for a in range(len(lses)):
            for b in range(a + 1, len(lses)):
                pair_spans[(lses[a], lses[b])].append(gram)

# report the biggest shared blocks per pair (greedy: count grams, show sample)
results = []
for (a, b), grams in pair_spans.items():
    # estimate block size by merging grams that are suffix/prefix adjacent —
    # cheap proxy: max gram length * coverage
    results.append((len(grams), a, b, max(grams, key=len)))
results.sort(reverse=True)
seen_pairs = set()
shown = 0
for count, a, b, sample in results:
    if (a, b) in seen_pairs:
        continue
    seen_pairs.add((a, b))
    shown += 1
    ta = lines[a].split(':**')[0][:60]
    tb = lines[b].split(':**')[0][:60]
    print(f'L{a+1} <-> L{b+1}  shared-grams:{count}')
    print(f'   A: {ta}')
    print(f'   B: {tb}')
    print(f'   sample: {sample[:120]}')
    if shown >= 25:
        break
print(f'\ntotal duplicated pairs: {len(pair_spans)}')
