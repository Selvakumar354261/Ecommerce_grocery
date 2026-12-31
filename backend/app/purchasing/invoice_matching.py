"""Finds the shop product for a supplier's item name. Pure functions, no database access."""
import re
import unicodedata
from collections import defaultdict

SIZES = (('kg', 'kgs|kilo|kilos|kilogram|kilograms|kg'), ('g', 'gms|gm|grams|gram|grm|gr|g'),
         ('ml', 'mls|milliliter|millilitre|ml'), ('l', 'litres|litre|liters|liter|ltrs|ltr|lt|l'))
SIZE = re.compile(r'(\d+(?:\.\d+)?)\s*(' + '|'.join(words for _, words in SIZES) + r')\b')
UNIT = {word: unit for unit, words in SIZES for word in words.split('|')}


def _size(found):
    value, unit = float(found.group(1)), UNIT[found.group(2)]
    if unit in ('kg', 'l'):
        value, unit = value * 1000, {'kg': 'g', 'l': 'ml'}[unit]
    return f' {value:g}{unit} ' if value % 1 else f' {int(value)}{unit} '


def normalise(*parts):
    """'Aachi Sambar Powder', '50 gms' -> 'aachi sambar powder 50g'; 1 kg and 1000 g are equal."""
    text = unicodedata.normalize('NFKC', ' '.join(str(p or '') for p in parts)).lower()
    text = re.sub(r"['’`´]", '', text)
    text = SIZE.sub(_size, text)
    return ' '.join(re.sub(r'[^\w.]+|(?<!\d)\.|\.(?!\d)|_', ' ', text).split())


def item_key(description, pack):
    return normalise(description, pack)[:400]


def _sizes(tokens):
    return {t for t in tokens if re.fullmatch(r'[\d.]+(g|ml)', t)}


class Matcher:
    def __init__(self, options, remembered=None, own=()):
        """options: dicts with variant_id, product_id, sku, name, label. remembered: item key -> variant id. own: the supplier's products."""
        self.remembered, self.own = remembered or {}, set(own)
        self.ids = {o['variant_id'] for o in options}
        self.codes, self.names = {}, defaultdict(set)
        self.tokens, self.by_token = {}, defaultdict(set)
        for option in options:
            ident = option['variant_id']
            self.codes[option['sku'].strip().lower()] = ident
            name = normalise(option['name'], option['label'])
            self.names[name].add(ident)
            # Bills print '26kg LG Brand', not '26kg LG Brand bag'.
            self.names[normalise(option['name'])].add(ident)
            self.tokens[ident] = set(name.split())
            for token in self.tokens[ident]:
                self.by_token[token].add(ident)

    def match(self, description, pack='', code=''):
        """(variant id or None, how it was found, suggested variant ids)"""
        key, code = item_key(description, pack), code.strip().lower()
        if self.remembered.get(key) in self.ids:
            return self.remembered[key], 'remembered', []
        if code and code in self.codes:
            return self.codes[code], 'sku', []
        found = self.names.get(key, set())
        for choice in (found, found & self.own):
            if len(choice) == 1:
                return next(iter(choice)), 'name', []
        return None, 'none', self.suggest(key)

    def suggest(self, key, limit=3):
        wanted = set(key.split())
        sizes, scored = _sizes(wanted), []
        for ident in {i for token in wanted for i in self.by_token.get(token, ())}:
            tokens = self.tokens[ident]
            theirs = _sizes(tokens)
            if sizes and theirs and sizes.isdisjoint(theirs):
                continue  # Never offer the 100 g pack for a 50 g line.
            score = 2 * len(wanted & tokens) / (len(wanted) + len(tokens))
            score += .1 * (ident in self.own)
            if score >= .45:
                scored.append((-score, ident))
        return [ident for _, ident in sorted(scored)[:limit]]
