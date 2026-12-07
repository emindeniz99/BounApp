/*
 * boun.app v2 shim for the old pages (boun.app/2019 and the classic page).
 *
 * Those pages were written against Firebase 7. This file defines the small
 * part of `firebase` they call, so they keep their code and work without
 * Firebase:
 *
 * - YemekOcak/<date>: read from /api/v2/days/<year>/<date>.json and turned
 *   back into the old comma-separated fields (oglecorba, aksyemek, ...).
 * - cati/liste/<date>/sinebu: read from /api/v2/cinema/<year>-<month>.json
 *   and turned into the old four slots {bir: {"13:30": "FILM (93')"}, ...}.
 * - Votes/...: kept in this phone's localStorage. Nothing leaves the phone.
 *   A vote says "Teşekkürler :)".
 * - Everything else (duyurular, ...) answers "no such document".
 *
 * Load it in place of the three Firebase script tags, before the page's
 * own scripts. The classic root page adds data-titles="text" (see below).
 */
;(function () {
	"use strict"

	var API = "/api/v2/"
	var STORE = "v2shim:"
	var SLOTS = ["bir", "iki", "uc", "dort"]
	var VOTE_COUNTS = ["up1", "down1", "up2", "down2"]
	var DATE = /^\d{4}-\d{2}-\d{2}$/
	// <script ... data-titles="text"> for a page that writes film titles with
	// textContent: escaping them there would show "&amp;" for "&".
	var script = document.currentScript
	var TITLES_AS_TEXT = !!(script && script.getAttribute("data-titles") === "text")

	// --- reading v2 files -------------------------------------------------

	var cache = {}
	function fetchJson(path) {
		if (!cache[path]) {
			cache[path] = fetch(API + path).then(function (r) {
				if (r.status === 404) return null
				if (!r.ok) throw new Error(API + path + ": HTTP " + r.status)
				return r.json()
			})
			cache[path].catch(function () {
				delete cache[path] // a failed read may succeed later
			})
		}
		return cache[path]
	}

	function names(day, ids) {
		return ids.map(function (id) {
			return day.dishes[id].name
		})
	}

	// One meal in the five lists of the old menu.
	function mealLists(day, meal) {
		var m = day.meals[meal]
		if (!m || !m.standard) return null
		var standard = m.standard
		function category(c) {
			return names(
				day,
				standard.filter(function (id) {
					return day.dishes[id].category === c
				})
			)
		}
		// The archive has the old single vegetarian dish; since 2026-10 the
		// university lists a whole vegan menu, whose own main stands in for it.
		var alternative = m.vegetarian
			? names(day, m.vegetarian)
			: names(
					day,
					(m.vegan || [])
						.filter(function (id) {
							return standard.indexOf(id) < 0 && day.dishes[id].category !== "soup"
						})
						.slice(0, 1)
			  )
		return {
			corba: category("soup"),
			yemek: category("main"),
			alt: alternative,
			pilav: category("side"),
			salata: category("extra")
		}
	}

	function oldMenu(day) {
		var doc = {}
		;[
			["ogle", "lunch"],
			["aks", "dinner"]
		].forEach(function (pair) {
			var lists = mealLists(day, pair[1])
			;["corba", "yemek", "alt", "pilav", "salata"].forEach(function (field) {
				doc[pair[0] + field] = lists ? lists[field].join(",") : "-"
			})
		})
		doc["ozlu-1"] = doc["ozlu-2"] = "Afiyet Olsun"
		return doc
	}

	// boun.app/2019 puts film titles in with innerHTML.
	function escape(text) {
		if (TITLES_AS_TEXT) return String(text)
		return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
	}

	function oldCinema(month, date) {
		var shows = month.screenings
			.filter(function (s) {
				return s.date === date
			})
			.sort(function (a, b) {
				return (a.time || "").localeCompare(b.time || "")
			})
		if (!shows.length) return null
		var doc = {}
		SLOTS.forEach(function (slot, i) {
			var show = shows[i]
			var entry = {}
			if (show) {
				entry[escape(show.time || "")] = escape(show.title + (show.minutes ? " (" + show.minutes + "')" : ""))
			} else {
				entry[""] = "-"
			}
			doc[slot] = entry
		})
		return doc
	}

	// --- this phone's storage ---------------------------------------------

	function load(key) {
		try {
			var raw = localStorage.getItem(STORE + key)
			return raw == null ? null : JSON.parse(raw)
		} catch (e) {
			return null
		}
	}

	function save(key, value) {
		try {
			localStorage.setItem(STORE + key, JSON.stringify(value))
		} catch (e) {
			// private mode or full storage: the vote is just not kept
		}
	}

	// --- Firestore --------------------------------------------------------

	function Snapshot(id, data) {
		this.id = id
		this.exists = data != null
		this._data = data
	}
	Snapshot.prototype.data = function () {
		return this._data == null ? undefined : JSON.parse(JSON.stringify(this._data))
	}

	var listeners = {}

	function DocumentReference(path) {
		this.path = path.join("/")
		this.id = path[path.length - 1]
		this._parts = path
	}

	DocumentReference.prototype.collection = function (name) {
		return new CollectionReference(this._parts.concat(name))
	}

	DocumentReference.prototype._local = function () {
		return this._parts[0] === "Votes"
	}

	DocumentReference.prototype._read = function () {
		var p = this._parts
		if (this._local()) return Promise.resolve(load(this.path))
		if (p[0] === "YemekOcak" && p.length === 2 && DATE.test(p[1])) {
			return fetchJson("days/" + p[1].slice(0, 4) + "/" + p[1] + ".json").then(function (day) {
				return day && oldMenu(day)
			})
		}
		if (p[0] === "cati" && p[1] === "liste" && p[3] === "sinebu" && p.length === 4 && DATE.test(p[2])) {
			return fetchJson("cinema/" + p[2].slice(0, 7) + ".json").then(function (month) {
				return month && oldCinema(month, p[2])
			})
		}
		return Promise.resolve(null)
	}

	DocumentReference.prototype.get = function () {
		var ref = this
		return this._read().then(function (data) {
			return new Snapshot(ref.id, data)
		})
	}

	DocumentReference.prototype._write = function (data, merge) {
		if (!this._local()) {
			return Promise.reject(new Error("boun.app v2: " + this.path + " is read-only"))
		}
		var before = load(this.path) || {}
		var after = merge ? Object.assign({}, before, data) : Object.assign({}, data)
		save(this.path, after)
		var ref = this
		;(listeners[this.path] || []).forEach(function (callback) {
			setTimeout(function () {
				callback(new Snapshot(ref.id, after))
			}, 0)
		})
		var voted = VOTE_COUNTS.some(function (key) {
			return key in data && data[key] > (before[key] || 0)
		})
		if (voted) {
			// after the counter has redrawn
			setTimeout(function () {
				alert("Te\u015fekk\u00fcrler :)") // "Teşekkürler :)", escaped so the file works in any encoding
			}, 100)
		}
		return Promise.resolve()
	}

	DocumentReference.prototype.set = function (data, options) {
		return this._write(data, !!(options && options.merge))
	}

	DocumentReference.prototype.update = function (data) {
		return this._write(data, true)
	}

	DocumentReference.prototype.onSnapshot = function (callback) {
		var ref = this
		var list = (listeners[this.path] = listeners[this.path] || [])
		list.push(callback)
		this.get().then(function (snapshot) {
			setTimeout(function () {
				callback(snapshot)
			}, 0)
		})
		return function () {
			var i = list.indexOf(callback)
			if (i >= 0) list.splice(i, 1)
		}
	}

	function CollectionReference(path) {
		this.path = path.join("/")
		this.id = path[path.length - 1]
		this._parts = path
	}

	CollectionReference.prototype.doc = function (id) {
		return new DocumentReference(this._parts.concat(String(id)))
	}

	var db = {
		collection: function (name) {
			return new CollectionReference([name])
		}
	}

	// --- Auth: an anonymous user that lives on this phone -----------------

	var observers = []
	function notify(user) {
		observers.forEach(function (callback) {
			setTimeout(function () {
				callback(user)
			}, 0)
		})
	}

	var auth = {
		currentUser: null,
		onAuthStateChanged: function (callback) {
			observers.push(callback)
			var user = auth.currentUser
			setTimeout(function () {
				callback(user)
			}, 0)
			return function () {
				var i = observers.indexOf(callback)
				if (i >= 0) observers.splice(i, 1)
			}
		},
		signInAnonymously: function () {
			var uid = load("uid")
			if (!uid) {
				var bytes = new Uint8Array(16)
				crypto.getRandomValues(bytes)
				uid = Array.prototype.map
					.call(bytes, function (b) {
						return ("0" + b.toString(16)).slice(-2)
					})
					.join("")
				save("uid", uid)
			}
			auth.currentUser = { uid: uid, isAnonymous: true }
			notify(auth.currentUser)
			return Promise.resolve({ user: auth.currentUser })
		},
		signOut: function () {
			auth.currentUser = null
			notify(null)
			return Promise.resolve()
		}
	}

	window.firebase = {
		apps: [],
		initializeApp: function (config) {
			var app = { name: "[DEFAULT]", options: config }
			window.firebase.apps.push(app)
			return app
		},
		firestore: function () {
			return db
		},
		auth: function () {
			return auth
		}
	}
})()
