#!/usr/bin/env python3
"""
Writes the words Kokoro's lexicon leaves out because Kokoro's own front end
(misaki) works them out with suffix rules: "minutes" from "minute", "asked"
from "ask", "that's" from "that". sherpa-onnx 2.x only looks words up, so
without these it skips them.

    python3 kokoro-extra-lexicon.py <kokoro lexicon> <word list> <us|gb> <output>

<kokoro lexicon> is lexicon-us-en.txt or lexicon-gb-en.txt from a Kokoro v1.x
bundle. <word list> is any lexicon whose first column lists real words, such as
sherpa-onnx's lexicon-en-us.txt for KittenTTS: only those words are written, so
the rules never make up words. The rules are misaki's stem_s, stem_ed and
stem_ing (https://github.com/hexgrad/misaki/blob/main/misaki/en.py, Apache-2.0).
"""
import re
import sys

# Names the showcase says that no rule can derive: two of its voices.
NAMES = {
    'us': {'nicole': 'nɪkˈOl', 'fenrir': 'fˈɛnɹɪɹ'},
    'gb': {'nicole': 'nɪkˈQl', 'fenrir': 'fˈɛnɹɪə'},
}

US_TAUS = frozenset('AIOWYiuæɑəɛɪɹʊʌ')
VOWELS = frozenset('AIOQWYaiuæɑɒɔəɘɚɛɜɪʊʌᵻ')
STRESSES = 'ˌˈ'


def load(path):
    words = {}
    for line in open(path, encoding='utf-8'):
        if line.startswith('#') or not line.strip():
            continue
        if '||' in line:
            word, phones = line.split('||', 1)
        else:
            word, _, phones = line.partition(' ')
        words.setdefault(word.strip().lower(), ''.join(phones.split()))
    return words


def add_secondary_stress(ps):
    """misaki's apply_stress(ps, 0.5): a word without stress gets a secondary one on its first vowel."""
    if any(s in ps for s in STRESSES) or not any(v in ps for v in VOWELS):
        return ps
    i = next(i for i, p in enumerate(ps) if p in VOWELS)
    return ps[:i] + 'ˌ' + ps[i:]


def main(lexicon_path, words_path, accent, out_path):
    british = accent == 'gb'
    lexicon = load(lexicon_path)
    known = lambda w: w in lexicon

    def s(stem):
        if stem[-1] in 'ptkfθ':
            return stem + 's'
        if stem[-1] in 'szʃʒʧʤ':
            return stem + ('ɪ' if british else 'ᵻ') + 'z'
        return stem + 'z'

    def ed(stem):
        if stem[-1] in 'pkfθʃsʧ':
            return stem + 't'
        if stem[-1] == 'd':
            return stem + ('ɪ' if british else 'ᵻ') + 'd'
        if stem[-1] != 't':
            return stem + 'd'
        if british or len(stem) < 2:
            return stem + 'ɪd'
        if stem[-2] in US_TAUS:
            return stem[:-1] + 'ɾᵻd'
        return stem + 'ᵻd'

    def ing(stem):
        if british:
            return None if stem[-1] in 'əː' else stem + 'ɪŋ'
        if len(stem) > 1 and stem[-1] == 't' and stem[-2] in US_TAUS:
            return stem[:-1] + 'ɾɪŋ'
        return stem + 'ɪŋ'

    def derive(w):
        if w.endswith("s'") and known(w[:-2] + "'s"):
            return lexicon[w[:-2] + "'s"]
        if len(w) >= 3 and w.endswith('s'):
            stem = None
            if not w.endswith('ss') and known(w[:-1]):
                stem = w[:-1]
            elif (w.endswith("'s") or (len(w) > 4 and w.endswith('es') and not w.endswith('ies'))) and known(w[:-2]):
                stem = w[:-2]
            elif len(w) > 4 and w.endswith('ies') and known(w[:-3] + 'y'):
                stem = w[:-3] + 'y'
            if stem and lexicon[stem]:
                return s(lexicon[stem])
        if len(w) >= 4 and w.endswith('d'):
            stem = None
            if not w.endswith('dd') and known(w[:-1]):
                stem = w[:-1]
            elif len(w) > 4 and w.endswith('ed') and not w.endswith('eed') and known(w[:-2]):
                stem = w[:-2]
            if stem and lexicon[stem]:
                return ed(lexicon[stem])
        if len(w) >= 5 and w.endswith('ing'):
            stem = None
            if len(w) > 5 and known(w[:-3]):
                stem = w[:-3]
            elif known(w[:-3] + 'e'):
                stem = w[:-3] + 'e'
            elif len(w) > 5 and re.search(r'([bcdgklmnprstvxz])\1ing$|cking$', w) and known(w[:-4]):
                stem = w[:-4]
            if stem and lexicon[stem]:
                return ing(add_secondary_stress(lexicon[stem]))
        return None

    entries = {}
    for w in sorted(load(words_path)):
        if ' ' in w or w in lexicon or not re.fullmatch(r"[a-z]+(?:'[a-z]+)?'?", w):
            continue
        ps = derive(w)
        if ps:
            entries[w] = ps
    entries.update({w: ps for w, ps in NAMES[accent].items() if w not in lexicon})
    with open(out_path, 'w', encoding='utf-8') as out:
        for w in sorted(entries):
            out.write(f"{w} {' '.join(entries[w])}\n")
    print(f'{out_path}: {len(entries)} words')


if __name__ == '__main__':
    if len(sys.argv) != 5 or sys.argv[3] not in ('us', 'gb'):
        sys.exit(__doc__)
    main(*sys.argv[1:])
