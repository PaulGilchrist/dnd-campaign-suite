#!/usr/bin/env python3
"""Line-replacement applier for playbook condensation with token-loss reporting.

Usage: python3 apply.py <tmpdir>
Reads <tmpdir>/mapping.json — {"<lineno>": "<path-to-new-content-file>"}.
Replaces those lines in docs/test-setup-playbook.md (line count preserved),
then reports per-line byte deltas and any backtick/quoted tokens present in
the OLD line but absent from the NEW line (deliberate drops must be reviewed).
"""
import json
import re
import sys
import os

PLAYBOOK = 'docs/test-setup-playbook.md'


def backtick_spans(text):
    return set(re.findall(r'`([^`]+)`', text))


def quoted_spans(text):
    straight = set(m for m in re.findall(r'"([^"]{5,})"', text))
    curly = set(re.findall(r'\u201c([^\u201d]{5,})\u201d', text))
    return straight | curly


def main():
    tmp = sys.argv[1]
    with open(os.path.join(tmp, 'mapping.json'), encoding='utf-8') as f:
        mapping = json.load(f)
    with open(PLAYBOOK, encoding='utf-8') as f:
        src = f.read()
    lines = src.split('\n')
    before_total = len(src.encode('utf-8'))

    report = []
    replaced = 0
    for lineno_str, newpath in sorted(mapping.items(), key=lambda kv: int(kv[0])):
        lineno = int(lineno_str)
        old = lines[lineno - 1]
        with open(newpath, encoding='utf-8') as f:
            new = f.read()
        if new.endswith('\n'):
            new = new[:-1]
        old_b = len(old.encode('utf-8'))
        new_b = len(new.encode('utf-8'))
        lost_bt = set()
        for t in backtick_spans(old):
            if t not in new:
                lost_bt.add(t)
        lost_q = set(t for t in quoted_spans(old) if t not in new)
        if lost_bt or lost_q:
            report.append((lineno, old_b, new_b, sorted(lost_bt), sorted(lost_q)))
        lines[lineno - 1] = new
        replaced += 1

    out = '\n'.join(lines)
    after_total = len(out.encode('utf-8'))
    with open(PLAYBOOK, 'w', encoding='utf-8') as f:
        f.write(out)

    print(f'replaced {replaced} lines: {before_total} -> {after_total} bytes '
          f'(saved {before_total - after_total})')
    if report:
        print('\n=== TOKEN-LOSS REPORT (review each drop) ===')
        for lineno, ob, nb, bt, q in report:
            print(f'\nline {lineno} ({ob} -> {nb} bytes):')
            for t in bt:
                print(f'  [backtick LOST] `{t}`')
            for t in q:
                print(f'  [quoted LOST] "{t}"')
    else:
        print('\nno token losses')


if __name__ == '__main__':
    main()
