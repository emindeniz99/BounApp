// Animal products in a dish's ingredient list, for the dishes the university
// labels vegan (or, before 2026-10-26, vegetarian). The label is theirs, and
// their own lists sometimes contradict it: on 2026-12-07 the "vegan" Ispanak
// Graten lists Süt and Kaşar.
//
// This is a lookup, not a guess. Each ingredient string is cut into its
// items and the amounts are dropped ("Süt 120 gr" is "süt"), then the whole
// item is looked up in ANIMAL, a table reviewed by hand against every
// distinct ingredient string in the data branch (1429 strings, 1402 after
// casing and spaces, 2019-01-01 to 2026-12-31, read 2026-12-07; recount
// with scripts/ingredients.ts). An item the table does not name is not
// flagged: a new string stays unknown until someone adds it.
//
// Whole items, never substrings, so the usual traps cannot fire: "Hindistan
// Cevizi" is not "hindi", "Sıvıyağ" is not "tereyağ", "Bal Kabağı" is not
// "bal", and "Soya Sütü" or "Badem Sütü" is not "süt".

export type Animal = "meat" | "fish" | "dairy" | "egg" | "honey"
/** The order the groups are named in. */
export const ANIMALS: readonly Animal[] = ["meat", "fish", "dairy", "egg", "honey"]
/** What a vegetarian label allows: the warning names only meat and fish there. */
export const NOT_VEGETARIAN: readonly Animal[] = ["meat", "fish"]

const meat = ["meat"] as const
const fish = ["fish"] as const
const dairy = ["dairy"] as const
const egg = ["egg"] as const

// Items as `item()` writes them. Misspellings are the university's own.
// Left out on purpose, because the name alone does not say: ready-made
// products (Brownie, Bisküvi Petibör, Pralin, Karamel, Çikolata, Jöle, Pizza
// 2 Dilim, puding and kazandibi powders, Krem Şanti Tozu, Toz Krema, Sıvı
// Şanti, Hazır Pane, Pane Harcı, Erişte, Lazanya, Pide), Margarin, and
// "Donuk Mantı"/"Mantı", which the meatless Etsiz Mantı is made of too.
const ANIMAL: Record<string, readonly Animal[]> = {
  // meat
  "bütün tavuk": meat,
  "dana ciğer": meat,
  "dana eti": meat,
  "dana eti kıyma": meat,
  "dana kuşbaşı": meat,
  "dana kıyma": meat,
  "dana kıyma pişmiş döner": meat,
  "dana sucuk": meat,
  "donuk adana köfte": meat,
  "donuk tavuk döner": meat,
  "et suyu": meat,
  "hindi fileto": meat,
  "hindi fleto": meat,
  "kuzu boşluk": meat,
  "kuzu eti": meat,
  "kuşbaşı et": meat,
  "köfte harcı": meat,
  "kök kanat": meat,
  "kıyma": meat,
  "nugget": meat,
  "salam": meat,
  "tavuk": meat,
  "tavuk baget": meat,
  "tavuk bonfile": meat,
  "tavuk but": meat,
  "tavuk but bonfile": meat,
  "tavuk eti": meat,
  "tavuk fileto": meat,
  "tavuk gögüs": meat,
  "tavuk göğüs": meat,
  "tavuk göğüs eti": meat,
  "tavuk göğüs fileto": meat,
  "tavuk göğüs fleto": meat,
  "tavuk kanat": meat,
  "tvauk eti": meat,
  "şinitzel": meat,
  // fish
  "balık pane mezgit": fish,
  "mezgit fileto": fish,
  "mezgit fileto pane": fish,
  "uskumru fileto": fish,
  // dairy
  "beyaz peynir": dairy,
  "kaşar": dairy,
  "kaşar peynir": dairy,
  "kaşar peyniri": dairy,
  "krema": dairy,
  "labna": dairy,
  "labne peynir": dairy,
  "lor peyniri": dairy,
  "peynir": dairy,
  "peynir tatlısı": dairy,
  "sıvı krema": dairy,
  "süt": dairy,
  "sütlaç": dairy,
  "süzme yoğurt": dairy,
  "tereyağı": dairy,
  "yoğurt": dairy,
  // egg
  "mayonez": egg,
  "yumurta": egg,
  // honey
  "bal": ["honey"],
}

const UNIT = /^(?:gr|g|r|adet|adt|ad|demet|dmt)$/
const AMOUNT = /^[\d.,/%-]+$/

/** The items of one ingredient string, in Turkish lower case without amounts:
 * "Ayçiçek Yağı12 gr" is ["ayçiçek yağı"], "Tavuk Bonfile, Patates, Yoğurt" three items. */
export function items(ingredient: string): string[] {
  return ingredient
    .toLocaleLowerCase("tr")
    .replace(/̇/g, "") // the dot a non-Turkish lower case leaves on "İ"
    .replace(/(\p{L})(\d)/gu, "$1 $2")
    .replace(/(\d)(\p{L})/gu, "$1 $2")
    .split(/[,;()]|\.(?!\d)/)
    .map((part) => {
      const words: string[] = []
      let afterAmount = false
      for (const w of part.split(/\s+/).filter(Boolean)) {
        if (AMOUNT.test(w)) afterAmount = true
        else if (afterAmount && UNIT.test(w)) continue
        else {
          afterAmount = false
          words.push(w)
        }
      }
      return words.join(" ")
    })
    .filter(Boolean)
}

/** The groups an ingredient string belongs to; none when the table does not know it. */
export const animalsOf = (ingredient: string): Animal[] => [...new Set(items(ingredient).flatMap((i) => ANIMAL[i] ?? []))]

/** The animal groups a dish's list names, in ANIMALS order, out of those `asked`. */
export function animals(ingredients: readonly string[] = [], asked: readonly Animal[] = ANIMALS): Animal[] {
  const found = new Set(ingredients.flatMap(animalsOf))
  return asked.filter((a) => found.has(a))
}
