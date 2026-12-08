#!/usr/bin/env python3
"""Mechanical decoration-removal pass with PREVIEW mode.

Removes (conservatively):
  B1  title/inline provenance parentheticals whose ENTIRE content is
      decoration markers (lived/improve/fix/shipped/first ride/corrections)
      AND contain no backtick, quote, semicolon, or colon-content.
  B2  inline " lived 2026-XX-XX[ run XX][ fix|improve|sweep]" tails.
  B3  bare " run XX" / " run-XX" attribution tokens and ", all honest".

Usage:
  python3 mech-pass.py preview   # print every match with context, no writes
  python3 mech-pass.py apply     # apply + report byte delta
"""
import re
import sys

PATH = 'docs/test-setup-playbook.md'

DECO_WORD = (r'(?:lived|improve|fix|shipped|first|face|CROSS-TAB|corrected|'
             r'CORRECTED|fields-living|QUIET|model|hex|thin-bucket|re-derived|'
             r'owner|MANDATORY|see|per|same|both|no|CLEAN|live|VERIFIED|'
             r'fix-VERIFY|improve-run|run)')

# B1: parenthetical that is pure decoration
B1 = re.compile(
    r'\s*\(((?:' + DECO_WORD + r')|2026-\d{2}-\d{2}|[A-Z]{2}|'
    r'[a-z][a-z-]*|\d+)\)'
    r'(?!.*`)',  # placeholder; real check done in code
)


def b1_safe(inner):
    if '`' in inner or '"' in inner or "'" in inner or '\u201c' in inner:
        return False
    if ';' in inner or ':' in inner:
        return False
    if not re.search(r'(\blived\b|\bimprove\b|\bfix\b|\bshipped\b|run [A-Z]{2}|'
                     r'run-[A-Z]{2}|'
                     r'2026-\d{2}-\d{2}|first ride|first descent|first live|'
                     r'\bCORRECTED\b|\bcorrected\b|\bCLEAN\b|\bVERIFIED\b|'
                     r'\bextension\b|\bupdated\b|same day)', inner):
        return False
    # owner/ruling/mandatory parentheticals carry authority — never remove
    if re.search(r'(owner|ruling|MANDATORY|feedback)', inner, re.IGNORECASE):
        return False
    # never remove a parenthetical carrying locators/copy/numbers-of-law
    if re.search(r'\d+\s*(px|s|ms|KB|MB|rounds?|hp|AC|dc)\b', inner):
        return False
    return True


B1_FULL = re.compile(r'\s*\(([^()]*)\)')
B2 = re.compile(r'(?:\s*[—,])?\s*\b(?:re-)?lived 2026-\d{2}-\d{2}'
                r'(?:[,\s]+run [A-Z]{2})?'
                r'(?: (?:fix|improve|sweep|re-derive[a-z]*))?')
B3A = re.compile(r'\brun [A-Z]{2}\b')
B3B = re.compile(r'\brun-[A-Z]{2}-(?:style|era|filing|backlog|observation|'
                 r'armed|metaKey|sourceName|handle|read|trip|census|fixed|'
                 r'fix|ride|tear|descent)\b ?')
B3B2 = re.compile(r'\brun-[A-Z]{2}\b ?')
B3C = re.compile(r', all honest')
B3D = re.compile(r'\(run [A-Z]{2}\b ?')


def process_line(line):
    # B1 runs on the whole line; b1_safe() rejects parentheticals carrying
    # backticks/quotes/semicolons, so protected content is never touched.
    line = B1_FULL.sub(lambda m: '' if b1_safe(m.group(1)) else m.group(0),
                       line)
    line = line.replace(' :**', ':**')
    # B2/B3 and punctuation tidy run ONLY outside backtick AND quoted spans —
    # copy bytes (CSS selectors `.a .b`, `"Bandit 1  "` trailing-space copy,
    # `" ,"` inside aria copy) are sacred.
    parts = re.split(r'(`[^`]*`|"[^"]*"|\u201c[^\u201d]*\u201d)', line)
    for i in range(0, len(parts), 2):
        p = parts[i]
        p = B2.sub('', p)
        p = B3A.sub('', p)
        p = B3B.sub('', p)
        p = B3B2.sub('', p)
        p = B3C.sub('', p)
        p = B3D.sub('', p)
        p = p.replace('(; ', '(').replace('( ,', '(')
        p = re.sub(r'\(\s*[;,]\s*', '(', p)
        p = p.replace('; :', ';').replace(' ;', ';')
        p = p.replace('(,', ',').replace(' ,', ',').replace(' )', ')')
        p = re.sub(r'  +', ' ', p)
        parts[i] = p
    return ''.join(parts)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'preview'
    with open(PATH, encoding='utf-8') as f:
        lines = f.read().split('\n')
    out = []
    changes = 0
    saved = 0
    shown = 0
    for idx, line in enumerate(lines):
        new = process_line(line) if line.startswith('- ') else line
        if new != line:
            changes += 1
            saved += len(line.encode('utf-8')) - len(new.encode('utf-8'))
            if mode == 'preview' and shown < 60:
                shown += 1
                # show only the diffs contextually: print removed chunks
                print(f'L{idx + 1}:')
                print(f'  OLD-HEAD: {line[:110]}')
                print(f'  NEW-HEAD: {new[:110]}')
        out.append(new)
    total_saved = saved
    print(f'\nlines changed: {changes}  bytes saved: {total_saved}')
    if mode == 'apply':
        with open(PATH, 'w', encoding='utf-8') as f:
            f.write('\n'.join(out))
        print('APPLIED')


if __name__ == '__main__':
    main()
