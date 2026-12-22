// The filters decide what a student with a diet or an allergy sees as
// "fine". A meat dish called meatless is the costly mistake, so meat is
// found in names and lists generously, and a dish nobody listed stays
// "unknown" instead of passing. The dishes and ingredient lists below are
// copied from the live catalog (boun.app/api/v2/dishes.json, 2026-12-07).
import { describe, expect, test } from "vitest"
import { NO_FILTERS, meatHint, reasons } from "./filters"

const ETSIZ_KURU_FASULYE = ["Kuru Fasulye", "Soğan", "Domates", "Çarliston", "Sıvıyağ", "Domates Salçası", "Tuz"]
const TAVUK_SUYU_CORBA = ["Bütün Tavuk", "Un", "Tel Şehriye", "Sıvıyağ", "Tuz", "Domates", "Çarliston", "Karabiber", "Limon suyu", "Maydanoz"]
const MUCVER = ["Kabak", "Karnabahar", "Brokoli", "Yoğurt", "Havuç", "Patates", "Un", "Sıvıyağ", "Tuz", "Dereotu", "Karabiber", "Pulbiber", "Maydanoz"]

describe("meatHint", () => {
  test("'Etsiz' says no meat; the 'et' in it is not meat", () => {
    expect(meatHint("Etsiz Kuru Fasulye", ETSIZ_KURU_FASULYE)).toEqual({ kind: "none" })
  })

  test("a soup made on chicken stock has meat, though the bowl holds no pieces", () => {
    expect(meatHint("Tavuk Suyu Çorba", TAVUK_SUYU_CORBA)).toEqual({ kind: "meat", word: "tavuk" })
  })

  test("a vegetable dish whose list names no meat passes", () => {
    expect(meatHint("Mücver", MUCVER)).toEqual({ kind: "none" })
  })

  test.each([
    // the list gives it away where the name does not
    ["Karnabahar Yemeği", ["Dana Eti", "Karnabahar", "Kuru Soğan", "Çarliston", "Domates"], "dana"],
    ["Pizza", ["Pizza 2 Dilim", "Mısır", "Salam", "Zeytin", "Kaşar"], "salam"],
    // a dessert of chicken breast
    ["Tavuk Göğsü", ["Süt", "Su", "Şeker", "Pirinç Unu", "Mısır Nişastası", "Tavuk Göğüs Eti", "Tuz", "Tarçın"], "tavuk"],
    // the name says meat, the list only says "frozen mantı"
    ["Etli Mantı", ["Donuk Mantı", "Yoğurt", "Sıvıyağ", "Tuz"], "etli"],
    ["Kıymalı Ispanak", ["Ispanak", "Yoğurt", "Dana Kıyma"], "kıymalı"],
    ["Beef Navarin", ["Dana Kuşbaşı", "Patates", "Soğan"], "beef"],
    ["Mezgit Pane", ["Mezgit Fileto", "Un", "Patates"], "mezgit"],
    // a köfte is meat here unless its name says what else it is
    ["Adana Köfte Dürüm", [], "köfte"],
    ["Kekikli Misket Köfte", ["Bezelye", "Kapya", "Çarliston", "Galete Unu", "Yoğurt"], "köfte"],
  ])("%s has meat (%s)", (name, list, word) => {
    expect(meatHint(name, list)).toEqual({ kind: "meat", word })
  })

  test.each([
    ["Mercimek Köfte", ["Köftelik Bulgur", "Kırmızı Mercimek", "Yeşil Soğan", "Biber Salçası"]],
    ["Mısırlı Patates Köftesi", ["Patates", "Yoğurt", "Mısır", "Un"]],
    ["Çiğ Köfte", ["İnce Bulgur", "Göbek", "Sıvıyağ", "İsot"]],
    ["Harput Köfte", ["Bulgur", "Salça", "Un", "Sıvıyağ", "Domates", "Sarımsak", "Soğan", "Reyhan"]],
    ["Etsiz Mantı", ["Yoğurt", "Donuk Mantı", "Sıvıyağ", "Nane"]],
    ["Vegan Hamburger", ["Yeşil Mercimek", "Galeta Unu", "Soğan"]],
    ["Zy.Sarma", ["Salamura Yaprak", "Pirinç", "Sıvıyağ"]], // brined leaves, not salami
    ["Akdeniz Salata", ["Göbek", "Roka", "Kuzu Kulağı", "Mısır"]], // sorrel, not lamb
    ["Kıbrıs Tatlısı", ["Süt", "Şeker", "Hindistan Cevizi", "Yumurta"]], // coconut, not turkey
    ["İrmik Helva", ["Şeker", "İrmik", "Süt", "Dolmalık Fıstık"]], // pine nuts
    ["Mantar Tantuni", ["Mantar", "Patates", "Biber Salçası"]],
  ])("%s has no meat by its list", (name, list) => {
    expect(meatHint(name, list)).toEqual({ kind: "none" })
  })

  test("a name that says meatless is enough without a list", () => {
    expect(meatHint("Kıymasız Kuru Fasulye")).toEqual({ kind: "none" })
    expect(meatHint("Zy. Pırasa")).toEqual({ kind: "none" })
  })

  test("without a list, a name with no meat word is unknown, not meatless", () => {
    // Pilaf is often cooked in stock; nothing here says either way.
    expect(meatHint("Pirinç Pilavı")).toEqual({ kind: "unknown" })
    expect(meatHint("Pirinç Pilavı", [])).toEqual({ kind: "unknown" })
  })
})

describe("reasons", () => {
  const filters = { ...NO_FILTERS }

  test("no filter, no reason", () => {
    expect(reasons(filters, { name: "Et Döner", kcal: 661 })).toEqual([])
  })

  test("under 600 kcal: 600 itself is not under, and a dish without kcal is not assumed light", () => {
    const f = { ...filters, under600: true }
    expect(reasons(f, { name: "Mısırlı Patates Köftesi", kcal: 227 })).toEqual([])
    expect(reasons(f, { name: "x", kcal: 600 })).toEqual([{ kind: "kcal", kcal: 600 }])
    expect(reasons(f, { name: "Baklava" })).toEqual([{ kind: "noKcal" }])
  })

  test("an allergen the list mentions fails; a dish without a list cannot pass", () => {
    const f = { ...filters, without: ["milk", "gluten"] }
    expect(reasons(f, { name: "Mücver", ingredients: MUCVER, allergens: ["gluten", "milk"] })).toEqual([{ kind: "allergens", allergens: ["gluten", "milk"] }])
    expect(reasons(f, { name: "Sade Pirinç Pilavı", ingredients: ["Pirinç", "Sıvıyağ", "Tuz"], allergens: [] })).toEqual([])
    expect(reasons(f, { name: "Simit" })).toEqual([{ kind: "noList" }])
  })

  test("an allergen the name gives away is named, and the missing list too while another chosen one is open", () => {
    // Simit has no list: its name says gluten, and nothing says whether it has milk
    const simit = { name: "Simit", allergens: ["gluten", "sesame"] }
    expect(reasons({ ...filters, without: ["gluten"] }, simit)).toEqual([{ kind: "allergens", allergens: ["gluten"] }])
    expect(reasons({ ...filters, without: ["gluten", "milk"] }, simit)).toEqual([{ kind: "allergens", allergens: ["gluten"] }, { kind: "noList" }])
    expect(reasons({ ...filters, without: ["milk"] }, { ...simit, ingredients: [] })).toEqual([{ kind: "noList" }])
  })

  test("every failed filter is named, and a missing list is named once", () => {
    const f = { noMeat: true, under600: true, without: ["gluten"] }
    expect(reasons(f, { name: "Et Döner", kcal: 661, ingredients: ["Dana Kıyma Pişmiş Döner", "Patates"], allergens: [] })).toEqual([
      { kind: "meat", word: "et" },
      { kind: "kcal", kcal: 661 },
    ])
    expect(reasons(f, { name: "Pişi" })).toEqual([{ kind: "noKcal" }, { kind: "noList" }])
  })
})
