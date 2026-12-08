#!/usr/bin/env python3
"""Validate staged condensation files against the CURRENT playbook lines.

Usage: python3 check_staged.py <lineno> [<lineno> ...]
For each lineno, compares docs/test-setup-playbook.md line <lineno> (the
CURRENT content) against logs/playbook-condense/stage2/new/<lineno>.txt
(the staged condensation). Prints PASS/FAIL per line:
  - every backtick span in the current line must survive in the staged file
  - every quoted copy string (outside backticks) must survive
  - no new punctuation artifacts (',;', '(;', ' ;', double spaces, ' )')
  - staged file must be >= 12% smaller than the current line (else WARN —
    acceptable only with a REPORT justification for dense law bullets)
Exit code 0 if all PASS (WARN allowed), 1 if any FAIL.
"""
import re
import sys

PLAYBOOK = 'docs/test-setup-playbook.md'
# Staged condensation files live in <staged-dir>/<lineno>.txt — pass the
# directory as argv[2] (default: the scratch layout used by staged waves).
STAGED = sys.argv[2] if len(sys.argv) > 2 else 'logs/playbook-condense/stage2/new'


def bt_spans(t):
    return re.findall(r'`([^`]+)`', t)


def quoted_outside(t):
    out = set()
    for seg in re.split(r'`[^`]*`', t):
        out.update(re.findall(r'"([^"]{5,})"', seg))
        out.update(re.findall(r'\u201c([^\u201d]{5,})\u201d', seg))
    return out


def norms(t):
    return [p for i, p in enumerate(
        re.split(r'(`[^`]*`|"[^"]*"|\u201c[^\u201d]*\u201d)', t)) if i % 2 == 0]


def main():
    with open(PLAYBOOK, encoding='utf-8') as f:
        lines = f.read().split('\n')
    fails = 0
    for lineno in sys.argv[1:]:
        ln = int(lineno)
        if ln < 1 or ln > len(lines):
            print(f'L{ln}: FAIL — line number out of range (file has {len(lines)} lines)')
            fails += 1
            continue
        old = lines[ln - 1]
        try:
            with open(f'{STAGED}/{lineno}.txt', encoding='utf-8') as f:
                new = f.read()
            if new.endswith('\n'):
                new = new[:-1]
        except FileNotFoundError:
            print(f'L{ln}: FAIL — staged file missing')
            fails += 1
            continue
        problems = []
        lost_bt = [t for t in bt_spans(old) if t not in new]
        if lost_bt:
            problems.append(f'backtick losses: {lost_bt[:5]}')
        nn = new  # quote survival is a raw-substring test — norms() strips
        # quoted spans and would report every surviving quote as lost
        lost_q = [t for t in quoted_outside(old) if t not in nn]
        if lost_q:
            problems.append(f'quote losses: {[t[:50] for t in lost_q[:5]]}')
        on = ' '.join(norms(old))
        for art in ('(;', '; :', ',;', ' )', '  '):
            if nn.count(art) > on.count(art):
                problems.append(f'artifact introduced: {art!r}')
        if not new.startswith('- **'):
            problems.append('must start with "- **"')
        ob, nb = len(old.encode()), len(new.encode())
        shrink = (ob - nb) / ob if ob else 0
        status = 'PASS'
        if problems:
            status = 'FAIL'
            fails += 1
        elif shrink < 0.12:
            status = f'WARN (only {shrink:.0%} smaller — justify in REPORT)'
        print(f'L{ln}: {status}  {ob} -> {nb} bytes ({shrink:.0%})'
              + ('' if not problems else '  ' + '; '.join(problems)))
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
