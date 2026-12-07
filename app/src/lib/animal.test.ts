// The warning on a dish the university calls vegan is only worth showing if
// it is right both ways: a vegan who sees "İçindekilerde süt ürünü var" on a
// dish that has none stops trusting it, and one who sees nothing on a dish
// with yoğurt eats it. Every string below is copied from the data branch's
// day files, spelling and amounts included.
import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import { NOT_VEGETARIAN, animals, animalsOf, items } from "./animal"
import type { Day } from "./api"

const fixture = (date: string): Day => JSON.parse(readFileSync(new URL(`fixtures/${date}.json`, import.meta.url), "utf8"))

describe("items", () => {
  test.each([
    ["Süt 120 gr", ["süt"]],
    ["Ayçiçek Yağı12 gr", ["ayçiçek yağı"]],
    ["Yumurta1/4 gr", ["yumurta"]],
    ["Yumurta 1/4 adt", ["yumurta"]],
    ["Dana Eti  Kıyma 90 gr.", ["dana eti kıyma"]],
    ["Yoğurt  ( isteğe göre ) 50 gr", ["yoğurt", "isteğe göre"]],
    ["Pulbiber 0.200g r", ["pulbiber"]],
    ["Tarçın 0.01 gr. Tarçın 0.1 gr", ["tarçın", "tarçın"]],
    ["(Patates. Domates. Biber)", ["patates", "domates", "biber"]],
    ["İnce Bulgur 50 gr", ["ince bulgur"]],
    ["Ispanak 100  gr", ["ıspanak"]],
  ])("%s is %j", (raw, expected) => {
    expect(items(raw)).toEqual(expected)
  })
})

describe("animalsOf", () => {
  test.each([
    ["Süt 120 gr", ["dairy"]],
    ["Kaşar Peyniri 5 gr", ["dairy"]],
    ["Süzme Yoğurt 80 gr", ["dairy"]],
    ["Tereyağı 10 gr", ["dairy"]],
    ["Yumurta 1/2 adet", ["egg"]],
    ["Mayonez 20 gr", ["egg"]],
    ["Bal", ["honey"]],
    ["Dana Eti 130 gr", ["meat"]],
    ["Tvauk Eti 150 gr", ["meat"]], // the university's typo, reviewed into the table
    ["Et suyu 10 gr", ["meat"]],
    ["Uskumru Fileto 200 gr", ["fish"]],
    ["Balık Pane Mezgit 200 gr", ["fish"]],
    // a whole list in one string: each item counts
    ["Hindi Fleto, Patates, Süt, Soya Sosu, Çarliston Biber, Kuru Soğan, Yoğurt, Nişasta, Sarımsak, Tuz, Kırmızı Toz Biber, Pulbiber", ["meat", "dairy"]],
  ])("%s is %j", (raw, expected) => {
    expect(animalsOf(raw)).toEqual(expected)
  })

  test.each([
    "Hindistan Cevizi 1 gr", // coconut, not "hindi" (turkey)
    "Sıvıyağ 10 gr", // vegetable oil, not "tereyağ"
    "Ayçiçek Yağ 10 gr",
    "Bal Kabağı 250 gr", // pumpkin, not "bal" (honey)
    "Kuzu Kulağı 5 gr.", // sorrel, not lamb
    "Salamura Yaprak 50 gr", // brined vine leaves, not salami
    "Dolmalık Fıstık 3 gr",
    "Köftelik Bulgur 20 gr",
    "Vegan Mantı (Soya Dolgulu)",
    "Soya", // the university writes no "soya sütü" yet; when it does, it is not milk
    "Soya Sütü",
    "Badem Sütü",
    "Etsiz Bezelye", // "etsiz" is "without meat"
    "Hazır Pane 25 gr", // a ready mix: the name does not say what is in it
    "Donuk Mantı", // Etsiz Mantı is made of it too
  ])("%s is not flagged", (raw) => {
    expect(animalsOf(raw)).toEqual([])
  })

  test("an ingredient the table does not know is not flagged, whatever it may hold", () => {
    expect(animalsOf("Brownie 35 gr")).toEqual([])
    expect(animalsOf("Krem Şanti Tozu 15 gr")).toEqual([])
  })
})

describe("animals, on the real 2026-12-07 lunch", () => {
  const d = fixture("2026-12-07")
  const of = (id: string, asked?: Parameters<typeof animals>[1]) => animals(d.dishes[id]!.ingredients, asked)

  test("the university's vegan Ispanak Graten lists milk and kaşar; its Ispanak Yemeği lists yoğurt", () => {
    expect(of("321")).toEqual(["dairy"])
    expect(of("228")).toEqual(["dairy"])
  })

  test("the shared lentil soup, rice and pasta list nothing animal", () => {
    expect(["36", "119", "611"].map((id) => of(id))).toEqual([[], [], []])
  })

  test("groups come in a fixed order, and a vegetarian label is held only to meat and fish", () => {
    expect(of("1318")).toEqual(["meat", "dairy", "egg"]) // Et Haşlama
    expect(of("1318", NOT_VEGETARIAN)).toEqual(["meat"])
    expect(of("321", NOT_VEGETARIAN)).toEqual([])
  })

  test("a dish without a list has nothing to warn about", () => {
    expect(animals(undefined)).toEqual([])
    expect(of("1357")).toEqual([]) // Mercimekli Kuskus Salatası: no list published
  })
})

test("2026-11-05: the vegan Karnabahar Yemeği lists Dana Eti", () => {
  const d = fixture("2026-11-05")
  expect(animals(d.dishes["572"]!.ingredients)).toEqual(["meat"])
})
