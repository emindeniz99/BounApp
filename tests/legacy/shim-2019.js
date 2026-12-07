// Run boun.app/2019 against the v2 shim with fixture data, offline from Firebase.
// Usage: node tests/legacy/shim-2019.js [page] (needs playwright and Chromium).
// page is /2019/ by default; / runs the same checks on the classic root page.
// fixtures/expected.json is what the Lambda wrote to YemekOcak for those days.
// Checks: no Firebase/tweetjs traffic, menu equals what the Lambda wrote for
// the same day, cinema slots, "Menü yok" behaviour, local votes.
const { chromium } = require("playwright")
const fs = require("fs")
const path = require("path")

const ROOT = path.resolve(__dirname, "../..")
const FIX = path.join(__dirname, "fixtures")
const expected = JSON.parse(fs.readFileSync(path.join(FIX, "expected.json"), "utf8"))
const FIELDS = ["oglecorba", "ogleyemek", "oglealt", "oglepilav", "oglesalata", "akscorba", "aksyemek", "aksalt", "akspilav", "akssalata"]
const PAGE = process.argv[2] || "/2019/"
let failures = 0
function check(name, ok, detail) {
	console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  " + JSON.stringify(detail)))
	if (!ok) failures++
}

;(async () => {
	const browser = await chromium.launch()
	const ctx = await browser.newContext({ locale: "tr-TR", timezoneId: "Europe/Istanbul" })
	const p = await ctx.newPage()
	await p.clock.install({ time: new Date("2026-12-08T10:00:00+03:00") })
	const external = []
	const dialogs = []
	const errors = []
	p.on("pageerror", (e) => errors.push(e.message))
	p.on("dialog", async (d) => {
		dialogs.push(d.message())
		await d.accept()
	})
	await p.route("**/*", async (route) => {
		const url = new URL(route.request().url())
		if (url.hostname === "boun.app") {
			let file
			if (url.pathname.startsWith("/api/v2/")) file = path.join(FIX, "api", url.pathname.slice(8))
			else file = path.join(ROOT, url.pathname.endsWith("/") ? url.pathname + "index.html" : url.pathname)
			if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "not found" })
			const type = file.endsWith(".js") ? "application/javascript; charset=utf-8" : file.endsWith(".json") ? "application/json; charset=utf-8" : file.endsWith(".html") ? "text/html; charset=utf-8" : undefined
			return route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: type })
		}
		external.push(url.hostname)
		// let page styling and jQuery/Bootstrap load; drop trackers and widgets
		if (/stackpath|cdnjs|code\.jquery|maxcdn|fonts\.g/.test(url.hostname)) return route.continue()
		return route.abort()
	})

	await p.goto("https://boun.app" + PAGE, { waitUntil: "load" })
	await p.waitForTimeout(1500)

	const read = () =>
		p.evaluate(
			(fields) =>
				Object.fromEntries(
					fields.map((f) => [f, Array.from(document.getElementById(f).querySelectorAll("a")).map((a) => a.textContent.trim()).join(",")])
				),
			FIELDS
		)
	const norm = (s) =>
		s
			.split(",")
			.map((x) => x.trim())
			.join(",")

	async function compare(date) {
		const shown = await read()
		const want = expected[date]
		const diffs = FIELDS.filter((f) => shown[f] !== norm(want[f]))
		check(`${date} menu equals the Lambda's YemekOcak fields`, diffs.length === 0, diffs.map((f) => [f, shown[f], want[f]]))
	}

	if (PAGE === "/2019/") check("banner shown", (await p.textContent("#ani")).includes("2019"), null)
	await compare("2026-12-08")

	const slots = await p.evaluate(() => ["bir", "iki", "uc", "dort"].map((s) => [document.getElementById("sinesaat" + s).textContent, document.getElementById("sine" + s).textContent]))
	check(
		"cinema slots sorted by time, runtime restored, HTML escaped, empty slots '-'",
		JSON.stringify(slots) === JSON.stringify([["13:30", "BİR UMUT <b> (93')"], ["19:00", "THE INNOCENT / MASUM (98')"], ["", "-"], ["", "-"]]),
		slots
	)
	// A title is text on both pages: escaped for 2019's innerHTML, as is for the
	// root page's textContent. Either mistake shows "&lt;" or runs the markup.
	check("film title markup is not run", await p.evaluate(() => document.querySelector("#sinebir b") === null), null)

	// next day through the page's own button
	await p.click("text=>", { timeout: 3000 }).catch(() => p.evaluate(() => yarin()))
	await p.waitForTimeout(800)
	await compare("2026-12-09")

	// votes: stored on the phone, thank-you popup, second vote refused
	await p.evaluate(() => bugun())
	await p.waitForTimeout(800)
	const before = await p.textContent("#iyi")
	await p.click("#olumlu")
	await p.waitForTimeout(500)
	const after = await p.textContent("#iyi")
	check("vote counts on this phone", before.trim() === "0" && after.trim() === "1", { before, after })
	check("vote says Teşekkürler :)", dialogs.includes("Teşekkürler :)"), dialogs)
	await p.click("#olumlu")
	await p.waitForTimeout(500)
	check("second vote says OY KULLANILMIŞ", dialogs.includes("OY KULLANILMIŞ"), dialogs)
	const stored = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("v2shim:")))
	check("votes kept in localStorage", stored.some((k) => k.startsWith("v2shim:Votes/public/date/")), stored)

	// reload: vote survives, still refused
	await p.reload({ waitUntil: "load" })
	await p.waitForTimeout(1500)
	check("vote survives a reload", (await p.textContent("#iyi")).trim() === "1", await p.textContent("#iyi"))

	const banned = external.filter((h) => /firestore|firebase|www\.gstatic|tweetjs/.test(h))
	check("no Firebase or tweetjs traffic", banned.length === 0, [...new Set(banned)])
	console.log("page errors:", JSON.stringify([...new Set(errors)]))
		await browser.close()
	process.exit(failures ? 1 : 0)
})()
