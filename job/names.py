"""Dish names: the keys that say which names are one dish, and the name to show.

The cafeteria writes one dish many ways: "Zy.Taze Fasulye" and "Zy. Taze
Fasulye", "Krotonlu Domates Çorba" beside "Krutonlu Domates Çorba", "Zy.
Mantar" and "Zy. Mantar Yemeği". Three keys, from strict to loose:

- name_key: Turkish lower case, single spaces. The app stores a favorite
  under it and the push job hashes it into a tag, so it never changes.
- spelling_key: name_key with apostrophes dropped, ".", "+" and "-" read as
  spaces, and the SPELLINGS unified. Rules only, no data.
- dish_key: spelling_key looked up in the dish groups (job/dish_groups.json),
  a judgment of which names are the same dish as eaten. A name the groups do
  not list keeps its spelling_key here; the catalog build (job/dishes.py)
  may still join it to a group with job/dish_match.py, which weighs the
  dish's own data, and publishes that decision in dishes.json "keys".

tidy() writes a raw name the way dish_groups.json's style guide asks, for a
name no judgment pass has seen yet.
"""

import json
import re
from pathlib import Path


def lower(text):
    return text.replace("İ", "i").replace("I", "ı").lower()


def upper(text):
    return text.replace("i", "İ").replace("ı", "I").upper()


def name_key(name):
    """Turkish lower case, single spaces: the app's nameKey (app/src/lib/favorites.ts).
    The app stores a favorite under it and push.favorite_tag hashes it, so it
    never changes."""
    return " ".join(lower(name).split())


# Words the menu spells more than one way for the same dish: "Zy.Barbunya",
# "Zy. Barbunya" and "Zeytinyağlı Barbunya"; "Antep Çorbası" beside "Antep
# Çorba"; "İç Pilav" beside "İç Pilavı". The app's SPELLINGS, word for word.
SPELLINGS = {
    "zy": "zeytinyağlı",
    "fasülye": "fasulye",
    "çorbası": "çorba",
    "pilavı": "pilav",
    "salatası": "salata",
    "köftesi": "köfte",
}


def spelling_key(name):
    """name_key, then apostrophes dropped, ".", "+" and "-" read as spaces
    ("Tahin-Pekmez" is "Tahin Pekmez") and SPELLINGS unified: the app's
    spellingKey. job/tests/fixtures/dish_keys.json holds the vectors both
    test suites check."""
    plain = re.sub(r"[.+\-]", " ", re.sub(r"['’]", "", name))
    return " ".join(SPELLINGS.get(w, w) for w in name_key(plain).split(" "))


GROUPS_FILE = Path(__file__).with_name("dish_groups.json")


def load_groups(doc):
    """{group key: group} from dish_groups.json's document. A group's key is
    the spelling_key of its first name, the one the menu used most when the
    group was written, so a later change of display name moves nothing."""
    groups = {}
    for g in doc["groups"]:
        key = spelling_key(g["names"][0])
        if key in groups:
            raise ValueError(f"dish_groups.json: two groups have the key {key!r}")
        groups[key] = g
    return groups


def group_keys(groups):
    """{spelling_key: group key} for every name of every group."""
    keys = {}
    for key, g in groups.items():
        for name in g["names"]:
            k = spelling_key(name)
            if keys.setdefault(k, key) != key:
                raise ValueError(f"dish_groups.json: {name!r} is in two groups")
    return keys


GROUPS = load_groups(json.loads(GROUPS_FILE.read_text(encoding="utf-8")))
KEYS = group_keys(GROUPS)


def dish_key(name, keys=None):
    """One dish, whatever spelling the menu gives it: the app's dishKey.
    keys: {spelling_key: group key}; the groups file's by default, or the
    published dishes.json "keys", which add the names the catalog build
    joined to a group."""
    k = spelling_key(name)
    return (KEYS if keys is None else keys).get(k, k)


# The style guide, as code, for names no judgment pass has seen yet
# (dish_groups.json's "style" says the same in words).
ABBREVIATION = re.compile(r"^(?:zy|zt|z)\s*\.\s*", re.IGNORECASE)
# Short words that stay lower case inside a name.
SMALL = {"ve", "ile", "ya", "da", "veya", "and", "con", "de"}
# A compound noun takes the possessive on its head: "Mercimek Çorbası",
# "Ayva Tatlısı", "Biber Dolması". Not after an adjective: "Yeşil Salata",
# "Etli Dolma", "Karışık Musakka".
POSSESSIVE = {
    "çorba": "çorbası",
    "pilav": "pilavı",
    "salata": "salatası",
    "tatlı": "tatlısı",
    "helva": "helvası",
    "musakka": "musakkası",
    "dolma": "dolması",
    "sarma": "sarması",
    "türlü": "türlüsü",
    "güveç": "güveci",
    "kızartma": "kızartması",
    "muhallebi": "muhallebisi",
    "peynir": "peyniri",
    "garnitür": "garnitürü",
}
ADJECTIVES = {"yeşil", "karışık", "beyaz", "mor", "kırmızı", "sıcak", "soğuk", "vegan", "vejetaryen",
              "vejeteryan", "sade", "taze", "üçgen", "özel", "special"}
WITH_OR_WITHOUT = re.compile(r"(li|lı|lu|lü|siz|sız|suz|süz)$")


def title(word, first):
    if not first and word in SMALL:
        return word
    lead = len(word) - len(word.lstrip("(\"“"))
    return word[:lead] + upper(word[lead:lead + 1]) + word[lead + 1:]


def tidy_part(part):
    words = [w for w in lower(part.replace("-", " ")).split() if w]
    if len(words) >= 2 and words[-1] in POSSESSIVE:
        before = words[-2]
        if before not in ADJECTIVES and not WITH_OR_WITHOUT.search(before):
            words[-1] = POSSESSIVE[words[-1]]
    return " ".join(title(w, i == 0) for i, w in enumerate(words))


def join_and(parts, word):
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + f" {word} " + parts[-1]


def tidy(name):
    """A raw menu name written the style guide's way: "Zy.Taze Fasulye" ->
    "Zeytinyağlı Taze Fasulye", "Mercimek Çorba" -> "Mercimek Çorbası",
    "Tavuk Tantuni+Lavaş" -> "Tavuk Tantuni ve Lavaş"."""
    text = " ".join(re.sub(r"['’]", "", name).split())
    text = ABBREVIATION.sub("Zeytinyağlı ", text)
    text = re.sub(r"\(\s*(.*?)\s*\)", r"(\1)", text)
    # Two dishes in one name: "Bulgur Pilavı. Melek Pilavı", "Et Döner - Kuzu İncik".
    text = re.sub(r"\.\s+(?=\w)|\s+-\s+", " / ", text)
    dishes = []
    for dish in text.split(" / "):
        served = [p for p in dish.split("+") if p.strip()]
        served = [join_and([tidy_part(x) for x in p.split("/") if x.strip()], "ya da") for p in served]
        dishes.append(join_and(served, "ve"))
    return " ya da ".join(dishes)
