// Where each campus is, for the weather card and for picking the campus
// from the phone's location.
import type { CampusId } from "./hours"

// The centre of each campus's area in OpenStreetMap, as Nominatim gives it
// (nominatim.openstreetmap.org, looked up 2026-12-07; OSM way ids in brackets).
export const COORDS: Record<CampusId, readonly [lat: number, lon: number]> = {
  kuzey: [41.0869, 29.0441], // Boğaziçi Üniversitesi Kuzey Yerleşkesi (41731444)
  guney: [41.0833, 29.0505], // Güney Yerleşkesi (41731417)
  kilyos: [41.2401, 29.0079], // Sarıtepe Yerleşkesi (171139817)
  kandilli: [41.0627, 29.0598], // Kandilli Yerleşkesi (397815624)
  hisar: [41.0891, 29.051], // Hisar Kampüs (41731469)
  "anadolu-hisari": [41.0812, 29.0709], // Anadolu Hisarı Kampüsü (338831159)
}
