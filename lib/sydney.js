// Greater Sydney suburbs with approximate coordinates for search + map pinning.
// Used for autocomplete, geo-radius search and the "Tenant Looking For" target field.
export const SYDNEY_SUBURBS = [
  { name: "Bondi Beach", postcode: "2026", lat: -33.8915, lng: 151.2767 },
  { name: "Bondi Junction", postcode: "2022", lat: -33.8922, lng: 151.2472 },
  { name: "Parramatta", postcode: "2150", lat: -33.8149, lng: 151.0034 },
  { name: "Chatswood", postcode: "2067", lat: -33.7966, lng: 151.1832 },
  { name: "Surry Hills", postcode: "2010", lat: -33.8847, lng: 151.2112 },
  { name: "Newtown", postcode: "2042", lat: -33.8989, lng: 151.1791 },
  { name: "Marrickville", postcode: "2204", lat: -33.9106, lng: 151.1541 },
  { name: "Manly", postcode: "2095", lat: -33.7977, lng: 151.2879 },
  { name: "North Sydney", postcode: "2060", lat: -33.8380, lng: 151.2070 },
  { name: "Mosman", postcode: "2088", lat: -33.8282, lng: 151.2447 },
  { name: "Strathfield", postcode: "2135", lat: -33.8710, lng: 151.0946 },
  { name: "Burwood", postcode: "2134", lat: -33.8772, lng: 151.1034 },
  { name: "Ashfield", postcode: "2131", lat: -33.8886, lng: 151.1265 },
  { name: "Bankstown", postcode: "2200", lat: -33.9190, lng: 151.0343 },
  { name: "Liverpool", postcode: "2170", lat: -33.9190, lng: 150.9260 },
  { name: "Campbelltown", postcode: "2560", lat: -34.0661, lng: 150.8167 },
  { name: "Penrith", postcode: "2750", lat: -33.7511, lng: 150.6942 },
  { name: "Blacktown", postcode: "2148", lat: -33.7713, lng: 150.9068 },
  { name: "Castle Hill", postcode: "2154", lat: -33.7297, lng: 151.0054 },
  { name: "Hornsby", postcode: "2077", lat: -33.7028, lng: 151.0993 },
  { name: "Ryde", postcode: "2112", lat: -33.8120, lng: 151.1042 },
  { name: "Epping", postcode: "2121", lat: -33.7728, lng: 151.0821 },
  { name: "Lane Cove", postcode: "2066", lat: -33.8150, lng: 151.1681 },
  { name: "Glebe", postcode: "2037", lat: -33.8800, lng: 151.1860 },
  { name: "Balmain", postcode: "2041", lat: -33.8578, lng: 151.1817 },
  { name: "Coogee", postcode: "2034", lat: -33.9205, lng: 151.2554 },
  { name: "Randwick", postcode: "2031", lat: -33.9134, lng: 151.2416 },
  { name: "Maroubra", postcode: "2035", lat: -33.9414, lng: 151.2400 },
  { name: "Mascot", postcode: "2020", lat: -33.9280, lng: 151.1880 },
  { name: "Zetland", postcode: "2017", lat: -33.9070, lng: 151.2080 },
  { name: "Waterloo", postcode: "2017", lat: -33.9000, lng: 151.2050 },
  { name: "Alexandria", postcode: "2015", lat: -33.9020, lng: 151.1980 },
  { name: "Rhodes", postcode: "2138", lat: -33.8310, lng: 151.0880 },
  { name: "Wentworth Point", postcode: "2127", lat: -33.8310, lng: 151.0780 },
  { name: "St Leonards", postcode: "2065", lat: -33.8230, lng: 151.1940 },
  { name: "Crows Nest", postcode: "2065", lat: -33.8265, lng: 151.2016 },
  { name: "Artarmon", postcode: "2064", lat: -33.8080, lng: 151.1850 },
  { name: "Willoughby", postcode: "2068", lat: -33.8070, lng: 151.2000 },
  { name: "Rose Bay", postcode: "2029", lat: -33.8697, lng: 151.2625 },
  { name: "Double Bay", postcode: "2028", lat: -33.8760, lng: 151.2430 },
  { name: "Paddington", postcode: "2021", lat: -33.8846, lng: 151.2280 },
  { name: "Darlinghurst", postcode: "2010", lat: -33.8793, lng: 151.2194 },
  { name: "Ultimo", postcode: "2007", lat: -33.8820, lng: 151.1970 },
  { name: "Pyrmont", postcode: "2009", lat: -33.8700, lng: 151.1950 },
  { name: "Haymarket", postcode: "2000", lat: -33.8810, lng: 151.2040 },
  { name: "Bondi", postcode: "2026", lat: -33.8915, lng: 151.2767 },
  { name: "Dee Why", postcode: "2099", lat: -33.7535, lng: 151.2870 },
  { name: "Cronulla", postcode: "2230", lat: -34.0550, lng: 151.1510 },
  { name: "Sutherland", postcode: "2232", lat: -34.0310, lng: 151.0570 },
  { name: "Hurstville", postcode: "2220", lat: -33.9670, lng: 151.1020 },
  { name: "Rockdale", postcode: "2216", lat: -33.9510, lng: 151.1360 },
  { name: "Roselands", postcode: "2196", lat: -33.9460, lng: 151.0740 },
  { name: "Kogarah", postcode: "2217", lat: -33.9670, lng: 151.1330 },
  { name: "Miranda", postcode: "2228", lat: -34.0350, lng: 151.1010 },
  { name: "Leichhardt", postcode: "2040", lat: -33.8830, lng: 151.1560 },
  { name: "Drummoyne", postcode: "2047", lat: -33.8520, lng: 151.1550 },
  { name: "Concord", postcode: "2137", lat: -33.8590, lng: 151.1040 },
  { name: "North Ryde", postcode: "2113", lat: -33.7950, lng: 151.1240 },
  { name: "Macquarie Park", postcode: "2113", lat: -33.7790, lng: 151.1240 },
  { name: "Eastwood", postcode: "2122", lat: -33.7890, lng: 151.0810 },
  { name: "Carlingford", postcode: "2118", lat: -33.7820, lng: 151.0510 },
  { name: "Baulkham Hills", postcode: "2153", lat: -33.7580, lng: 150.9930 },
  { name: "Kellyville", postcode: "2155", lat: -33.7100, lng: 150.9510 },
  { name: "Rouse Hill", postcode: "2155", lat: -33.6810, lng: 150.9160 },
  { name: "Auburn", postcode: "2144", lat: -33.8500, lng: 151.0330 },
  { name: "Lidcombe", postcode: "2141", lat: -33.8650, lng: 151.0460 },
  { name: "Granville", postcode: "2142", lat: -33.8330, lng: 151.0080 },
  { name: "Merrylands", postcode: "2160", lat: -33.8330, lng: 150.9900 },
  { name: "Fairfield", postcode: "2165", lat: -33.8670, lng: 150.9550 },
  { name: "Cabramatta", postcode: "2166", lat: -33.8950, lng: 150.9360 },
  { name: "Canley Vale", postcode: "2166", lat: -33.8890, lng: 150.9430 },
  { name: "Westmead", postcode: "2145", lat: -33.8060, lng: 150.9860 },
  { name: "Toongabbie", postcode: "2146", lat: -33.7860, lng: 150.9510 },
  { name: "Seven Hills", postcode: "2147", lat: -33.7720, lng: 150.9410 },
  { name: "Mount Druitt", postcode: "2770", lat: -33.7710, lng: 150.8180 },
  { name: "St Marys", postcode: "2760", lat: -33.7650, lng: 150.7740 },
  { name: "Redfern", postcode: "2016", lat: -33.8930, lng: 151.2040 },
  { name: "Erskineville", postcode: "2043", lat: -33.9010, lng: 151.1850 },
  { name: "Camperdown", postcode: "2050", lat: -33.8880, lng: 151.1780 },
  { name: "Annandale", postcode: "2038", lat: -33.8820, lng: 151.1680 },
  { name: "Petersham", postcode: "2049", lat: -33.8940, lng: 151.1520 },
  { name: "Dulwich Hill", postcode: "2203", lat: -33.9060, lng: 151.1380 },
  { name: "Haberfield", postcode: "2045", lat: -33.8810, lng: 151.1390 },
  { name: "Five Dock", postcode: "2046", lat: -33.8690, lng: 151.1310 },
  { name: "Abbotsford", postcode: "2046", lat: -33.8500, lng: 151.1260 },
  { name: "Gladesville", postcode: "2111", lat: -33.8340, lng: 151.1260 },
  { name: "Hunters Hill", postcode: "2110", lat: -33.8340, lng: 151.1440 },
  { name: "Woolwich", postcode: "2110", lat: -33.8400, lng: 151.1690 },
  { name: "Longueville", postcode: "2066", lat: -33.8290, lng: 151.1660 },
  { name: "Riverview", postcode: "2066", lat: -33.8220, lng: 151.1600 },
  { name: "Lindfield", postcode: "2070", lat: -33.7740, lng: 151.1660 },
  { name: "Gordon", postcode: "2072", lat: -33.7550, lng: 151.1520 },
  { name: "Pymble", postcode: "2073", lat: -33.7420, lng: 151.1430 },
  { name: "Turramurra", postcode: "2074", lat: -33.7340, lng: 151.1320 },
  { name: "Wahroonga", postcode: "2076", lat: -33.7150, lng: 151.1160 },
  { name: "Waitara", postcode: "2077", lat: -33.7110, lng: 151.1040 },
  { name: "Berowra", postcode: "2081", lat: -33.6230, lng: 151.1480 },
  { name: "Brookvale", postcode: "2100", lat: -33.7620, lng: 151.2730 },
  { name: "Warriewood", postcode: "2102", lat: -33.6910, lng: 151.2960 },
  { name: "Narrabeen", postcode: "2101", lat: -33.7110, lng: 151.2970 },
  { name: "Freshwater", postcode: "2096", lat: -33.7780, lng: 151.2870 },
  { name: "Curl Curl", postcode: "2096", lat: -33.7690, lng: 151.2910 },
  { name: "Queenscliff", postcode: "2096", lat: -33.7830, lng: 151.2850 },
  { name: "North Curl Curl", postcode: "2099", lat: -33.7650, lng: 151.2890 },
];

export function findSuburb(query) {
  if (!query) return null;
  const q = String(query).trim().toLowerCase();
  return (
    SYDNEY_SUBURBS.find(
      (s) =>
        s.name.toLowerCase() === q ||
        (s.name + ", NSW " + s.postcode).toLowerCase() === q ||
        q.endsWith(s.postcode)
    ) || null
  );
}

export function searchSuburbs(query, limit = 8) {
  if (!query) return [];
  const q = String(query).trim().toLowerCase();
  if (!q) return [];
  return SYDNEY_SUBURBS.filter(
    (s) => s.name.toLowerCase().startsWith(q) || s.postcode.startsWith(q)
  )
    .slice(0, limit)
    .map((s) => ({ ...s, label: `${s.name}, NSW ${s.postcode}` }));
}

export function haversineKm(aLat, aLng, bLat, bLng) {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const lat1 = (aLat * Math.PI) / 180;
  const lat2 = (bLat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Curated Sydney train-line → suburb mapping for train-line search.
// Approximated for search UX; not an official timetable dataset.
export const TRAIN_LINES = {
  "T1 North Shore & Western": ["Hornsby", "Waitara", "Wahroonga", "Turramurra", "Pymble", "Gordon", "Lindfield", "Chatswood", "Artarmon", "St Leonards", "North Sydney", "Strathfield", "Lidcombe", "Auburn", "Granville", "Parramatta", "Westmead", "Seven Hills", "Blacktown", "Toongabbie", "Penrith", "St Marys", "Mount Druitt"],
  "T2 Inner West & Leppington": ["Burwood", "Strathfield", "Ashfield", "Newtown", "Redfern", "Lidcombe", "Auburn", "Granville", "Merrylands", "Fairfield", "Canley Vale", "Cabramatta", "Liverpool"],
  "T3 Bankstown": ["Marrickville", "Dulwich Hill", "Bankstown"],
  "T4 Eastern Suburbs & Illawarra": ["Bondi Junction", "Bondi", "Redfern", "Hurstville", "Kogarah", "Rockdale", "Sutherland", "Cronulla", "Miranda"],
  "T8 Airport & South": ["Mascot", "Zetland", "Waterloo"],
  "T9 Northern": ["Hornsby", "Gordon", "Chatswood", "St Leonards", "Epping", "Eastwood", "Ryde"],
};

export const TRAIN_LINE_NAMES = Object.keys(TRAIN_LINES);

// Suburbs served by a given train line (exact case-insensitive match).
export function suburbsOnLine(line) {
  const names = TRAIN_LINES[line] || [];
  const set = new Set(names.map((n) => n.toLowerCase()));
  return SYDNEY_SUBURBS.filter((s) => set.has(s.name.toLowerCase())).map((s) => s.name);
}

// Match a suburb mention anywhere in free text (Facebook posts, captured
// listings). Longest names win so "Bondi Beach" is not swallowed by "Bondi",
// and postcodes are used as a fallback when no name is found.
const SUBURBS_BY_LENGTH = [...SYDNEY_SUBURBS].sort((a, b) => b.name.length - a.name.length);

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const SUBURB_PATTERNS = SUBURBS_BY_LENGTH.map((s) => ({
  suburb: s,
  re: new RegExp(`\\b${escapeRegExp(s.name)}\\b`, "i"),
}));

export function findSuburbInText(text) {
  const raw = String(text || "");
  if (!raw.trim()) return null;
  for (const { suburb, re } of SUBURB_PATTERNS) {
    if (re.test(raw)) return suburb;
  }
  const postcodeMatch = raw.match(/\b(2\d{3})\b/);
  if (postcodeMatch) {
    const byPostcode = SYDNEY_SUBURBS.find((s) => s.postcode === postcodeMatch[1]);
    if (byPostcode) return byPostcode;
  }
  return null;
}
