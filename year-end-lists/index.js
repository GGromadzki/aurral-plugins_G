const BASE = 'https://www.yearendlists.com';
const UA = 'Aurral-YearEndLists/0.1 (Aurral plugin)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchText(url, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'user-agent': UA, 'accept': 'text/html,application/xhtml+xml' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

function decodeHtml(s) {
  return String(s || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '-')
    .replace(/&ndash;/g, '-')
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&ldquo;/g, '"')
    .replace(/&rdquo;/g, '"')
    .replace(/&hellip;/g, '...')
    .replace(/&eacute;/g, 'é')
    .replace(/&Eacute;/g, 'É')
    .replace(/&aacute;/g, 'á')
    .replace(/&iacute;/g, 'í')
    .replace(/&oacute;/g, 'ó')
    .replace(/&uacute;/g, 'ú')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function slugFromHref(href) {
  const m = String(href || '').match(/^\/(\d{4})\/([^/?#]+)$/);
  return m ? { year: m[1], slug: m[2] } : null;
}

// Years currently prepared (newest first). Extend by widening the range.
const SUPPORTED_YEARS = Array.from({ length: 2026 - 2012 + 1 }, (_, i) => 2026 - i);

// Direct publication lists not carried by yearendlists.com, verified
// accessible + parseable from this server (others from the source index
// were rejected: 403/404/JS-only). Only verified years are listed.
const EXTRA_LISTS = {
  "billboard": {
    "publication": "Billboard",
    "kind": "billboard",
    "via": "direct",
    "urls": {
      "2022": "https://www.billboard.com/lists/best-albums-2022/",
      "2023": "https://www.billboard.com/lists/best-albums-2023/",
      "2024": "https://www.billboard.com/lists/best-albums-2024/",
      "2025": "https://www.billboard.com/lists/best-albums-2025/",
      "2026": "https://www.billboard.com/lists/best-albums-2026/"
    }
  },
  "gorilla": {
    "publication": "Gorilla vs. Bear",
    "kind": "rankpipe",
    "via": "crawl4ai",
    "urls": {
      "2026": "https://www.gorillavsbear.net/gorilla-vs-bears-albums-of-2026/",
      "2025": "https://www.gorillavsbear.net/gorilla-vs-bears-albums-of-2025/",
      "2024": "https://www.gorillavsbear.net/gorilla-vs-bears-albums-of-2024/",
      "2023": "https://www.gorillavsbear.net/gorilla-vs-bears-albums-of-2023/",
      "2022": "https://www.gorillavsbear.net/gorilla-vs-bears-albums-of-2022/",
      "2021": "https://www.gorillavsbear.net/gorilla-vs-bears-albums-of-2021/",
      "2020": "https://www.gorillavsbear.net/gorilla-vs-bears-albums-of-2020/",
      "2019": "https://www.gorillavsbear.net/gorilla-vs-bears-albums-of-2019/",
      "2018": "https://www.gorillavsbear.net/gorilla-vs-bears-albums-of-2018/",
      "2017": "https://www.gorillavsbear.net/gorilla-vs-bears-albums-of-2017/",
      "2012": "https://www.gorillavsbear.net/gorilla-vs-bears-albums-of-2012/"
    }
  },
  "slant": {
    "publication": "Slant Magazine",
    "kind": "numbered",
    "via": "crawl4ai",
    "urls": {
      "2025": "https://www.slantmagazine.com/music/the-50-best-albums-of-2025/",
      "2024": "https://www.slantmagazine.com/music/the-50-best-albums-of-2024/",
      "2023": "https://www.slantmagazine.com/music/the-50-best-albums-of-2023/",
      "2022": "https://www.slantmagazine.com/music/the-50-best-albums-of-2022/",
      "2021": "https://www.slantmagazine.com/music/the-50-best-albums-of-2021/",
      "2020": "https://www.slantmagazine.com/music/the-50-best-albums-of-2020/",
      "2018": "https://www.slantmagazine.com/music/the-25-best-albums-of-2018/",
      "2017": "https://www.slantmagazine.com/music/the-25-best-albums-of-2017/",
      "2014": "https://www.slantmagazine.com/music/the-25-best-albums-of-2014/"
    }
  },
  "pitchfork": {
    "publication": "Pitchfork",
    "kind": "emheading",
    "via": "direct",
    "urls": {
      "2025": "https://pitchfork.com/features/lists-and-guides/best-albums-2025/",
      "2024": "https://pitchfork.com/features/lists-and-guides/best-albums-2024/",
      "2023": "https://pitchfork.com/features/lists-and-guides/best-albums-2023/",
      "2022": "https://pitchfork.com/features/lists-and-guides/best-albums-2022/",
      "2021": "https://pitchfork.com/features/lists-and-guides/best-albums-2021/",
      "2020": "https://pitchfork.com/features/lists-and-guides/best-albums-2020/",
      "2019": "https://pitchfork.com/features/lists-and-guides/best-albums-2019/",
      "2018": "https://pitchfork.com/features/lists-and-guides/the-50-best-albums-of-2018/"
    }
  },
  "decibel": {
    "publication": "Decibel",
    "kind": "rankpipe",
    "via": "crawl4ai",
    "urls": {
      "2023": "https://www.decibelmagazine.com/2023/11/16/spoiler-here-are-decibels-top-40-albums-of-2023/",
      "2019": "https://www.decibelmagazine.com/2019/11/12/spoiler-here-are-decibels-top-40-albums-of-2019/",
      "2018": "https://www.decibelmagazine.com/2018/11/15/spoiler-here-are-decibels-top-40-albums-of-2018/"
    }
  },
  "treble": {
    "publication": "Treble",
    "kind": "numbered",
    "via": "direct",
    "urls": {
      "2024": "https://www.treblezine.com/the-50-best-albums-of-2024/",
      "2021": "https://www.treblezine.com/the-50-best-albums-of-2021/"
    }
  },
  "complex": {
    "publication": "Complex",
    "kind": "emheading",
    "via": "direct",
    "urls": {
      "2024": "https://www.complex.com/music/a/tracewilliamcowen/best-albums-of-2024"
    }
  },
  "norman": {
    "publication": "Norman Records",
    "kind": "numbered",
    "via": "crawl4ai",
    "urls": {
      "2021": "https://www.normanrecords.com/features/albums-of-the-year-2021",
      "2020": "https://www.normanrecords.com/features/albums-of-the-year-2020",
      "2019": "https://www.normanrecords.com/features/albums-of-the-year-2019",
      "2018": "https://www.normanrecords.com/features/albums-of-the-year-2018",
      "2017": "https://www.normanrecords.com/features/albums-of-the-year-2017",
      "2016": "https://www.normanrecords.com/features/albums-of-the-year-2016",
      "2015": "https://www.normanrecords.com/features/albums-of-the-year-2015",
      "2014": "https://www.normanrecords.com/features/albums-of-the-year-2014",
      "2013": "https://www.normanrecords.com/features/albums-of-the-year-2013",
      "2012": "https://www.normanrecords.com/features/albums-of-the-year-2012"
    }
  },
  "vulture": {
    "publication": "Vulture",
    "kind": "numbered",
    "via": "crawl4ai",
    "urls": {
      "2024": "https://www.vulture.com/article/best-albums-2024.html",
      "2022": "https://www.vulture.com/article/best-albums-2022.html",
      "2021": "https://www.vulture.com/article/best-albums-2021.html"
    }
  }
};

function sourceForYear(year) {
  // /category/albums is the all-albums feed (currently the newest year);
  // older years are served from their per-year category.
  return year === SUPPORTED_YEARS[0] ? 'albums' : `${year}-albums`;
}

function normalizeYear(value) {
  const y = Number(value);
  return SUPPORTED_YEARS.includes(y) ? y : SUPPORTED_YEARS[0];
}

function parseCategoryMain(html, year) {
  // Parse only the main list block (.graphical-posts). The page footer has a
  // "Trending Lists" section mixing movies/books/TV, which must be ignored.
  const blockM = html.match(/<div class="graphical-posts">([\s\S]*?)<div class="pagination-container">/i);
  const block = blockM ? blockM[1] : html;

  const items = [];
  const seen = new Set();
  // Items look like:
  // <a href="/2026/slug"><div class="image">…</div><h2><b>Publication</b> List title</h2></a>
  const re = /<a[^>]+href="(\/\d{4}\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(block))) {
    const href = m[1];
    if (href.includes('/category/')) continue;
    const info = slugFromHref(href);
    if (!info) continue;
    if (year != null && info.year !== String(year)) continue;
    if (seen.has(href)) continue;
    seen.add(href);

    const h2m = m[2].match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    const h2 = h2m ? h2m[1] : '';
    const bM = h2.match(/<b[^>]*>([\s\S]*?)<\/b>/i);
    let publication = bM ? decodeHtml(bM[1]) : '';
    let listTitle = decodeHtml(h2.replace(/<b[^>]*>[\s\S]*?<\/b>/i, ''));
    const label = decodeHtml(m[2]);
    if (!publication) {
      const split = label.match(/^(.+?)\s+((?:The|Top|Best|Favorite|Favourite|Our|Albums|50|100|25|20|10|40|30|60|70|80|90).*)$/i);
      if (split) { publication = split[1].trim(); listTitle = split[2].trim(); }
      else { publication = label; listTitle = ''; }
    }
    if (!publication && !listTitle) continue;
    items.push({ year: info.year, slug: info.slug, href, publication, listTitle, label });
  }
  return sortListItems(items);
}

async function fetchCategoryItems(category, year, maxPages = 20) {
  const all = [];
  const seen = new Set();
  for (let page = 1; page <= maxPages; page++) {
    const url = page === 1 ? `${BASE}/category/${category}` : `${BASE}/category/${category}/page/${page}`;
    const html = await fetchText(url);
    const pageItems = parseCategoryMain(html, year);
    let added = 0;
    for (const it of pageItems) {
      if (seen.has(it.href)) continue;
      seen.add(it.href);
      all.push(it);
      added++;
    }
    if (!html.includes('pagination-more-link') || added === 0) break;
  }
  return sortListItems(all);
}

function parseListPage(html) {
  const titleMatch = html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
  const title = titleMatch ? decodeHtml(titleMatch[1]) : 'List';
  const items = [];
  // items: <li value="N"> ... <div class="album-artist">...</div> <div class="album-title">...</div> ...
  const liRe = /<li([^>]*)>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = liRe.exec(html))) {
    const attrs = m[1] || '';
    const body = m[2] || '';
    const valueM = attrs.match(/value="(\d+)"/i);
    const rank = valueM ? Number(valueM[1]) : items.length + 1;
    const artistM = body.match(/class="album-artist"[^>]*>([\s\S]*?)<\/div>/i);
    const titleM = body.match(/class="album-title"[^>]*>([\s\S]*?)<\/div>/i);
    if (!artistM && !titleM) continue;
    const artist = decodeHtml(artistM ? artistM[1] : '');
    const album = decodeHtml(titleM ? titleM[1] : '');
    if (!artist && !album) continue;
    items.push({ rank, artist, album });
  }
  // de-dup by rank+artist+album
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const k = `${it.rank}|${norm(it.artist)}|${norm(it.album)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  out.sort((a, b) => a.rank - b.rank);
  return { title, items: out };
}

async function readJsonSafe(file, fallback) {
  try {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJsonSafe(file, value) {
  try {
    const { writeFile, mkdir, rename } = await import('node:fs/promises');
    const { dirname } = await import('node:path');
    await mkdir(dirname(file), { recursive: true });
    // Write to a unique temp file, then rename: concurrent writers (main +
    // worker processes, overlapping page loads) and crashes mid-write must
    // never leave a truncated cache file behind.
    const tmp = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
    await writeFile(tmp, JSON.stringify(value), 'utf8');
    await rename(tmp, file);
  } catch {}
}

async function raceDeadline(promise, deadlineTs) {
  if (deadlineTs == null) return promise;
  const remaining = deadlineTs - Date.now();
  if (remaining <= 0) return null;
  let timer = null;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), remaining); });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function apiGet(userApi, path, timeoutMs = 15000) {
  const url = `${userApi.url}${path}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'X-Api-Key': userApi.key } });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Aurral API ${res.status} for ${path}: ${txt.slice(0, 200)}`);
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

// Run fn over list with at most `conc` calls in flight; preserves order.
async function mapLimit(list, conc, fn) {
  const out = new Array(list.length);
  let next = 0;
  async function worker() {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i], i);
    }
  }
  const n = Math.max(1, Math.min(conc, list.length || 1));
  await Promise.all(Array.from({ length: n }, worker));
  return out;
}

function payloadItems(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.artists)) return payload.artists;
  if (Array.isArray(payload?.albums)) return payload.albums;
  return [];
}

// Aurral gives plugin pages ~5 seconds total. The library can hold tens of
// thousands of artists, so a page must never rebuild the artist index (or
// fetch every candidate artist's albums) inline: serve the cached index
// immediately (stale-while-revalidate), fetch albums under a deadline, and
// let the leftovers finish in the background for the next load.
const ARTIST_INDEX_TTL_MS = 24 * 60 * 60 * 1000;
const ALBUMS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
let artistIndexMem = null; // { dataFolder, ts, items }
let artistIndexInFlight = null; // { dataFolder, promise }
const albumsMem = new Map(); // artistId -> { ts, albums }
const albumsInFlight = new Set();

async function fetchArtistIndexFromApi(userApi) {
  const PAGE_SIZE = 100; // server-enforced maximum for /library
  const first = await apiGet(userApi, `/library?kind=artists&pageSize=${PAGE_SIZE}&page=1&compact=true`);
  const total = Number(first.total || 0);
  const pageSize = Number(first.pageSize || PAGE_SIZE);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const rest = [];
  for (let p = 2; p <= pages; p++) rest.push(p);
  const fetchPage = async (p) => {
    const path = `/library?kind=artists&pageSize=${PAGE_SIZE}&page=${p}&compact=true`;
    try {
      return await apiGet(userApi, path);
    } catch {
      return apiGet(userApi, path).catch(() => null);
    }
  };
  const restResults = await mapLimit(rest, 12, fetchPage);
  const all = [];
  let complete = true;
  const pushItems = (payload) => {
    if (!payload) { complete = false; return; }
    for (const it of payloadItems(payload)) {
      if (!it || !it.id || !it.name) continue;
      all.push({ id: String(it.id), name: String(it.name), mbid: it.mbid || null });
    }
  };
  pushItems(first);
  for (const r of restResults) pushItems(r);
  if (total > 0 && all.length < total) complete = false;
  return { total, items: all, complete };
}

// Starts (or joins) a single index rebuild for this data folder. The promise
// is kept at module level so work started by a page that ran out of its time
// budget keeps running in the background and populates the caches.
function startArtistIndexFetch(userApi, dataFolder) {
  if (artistIndexInFlight && artistIndexInFlight.dataFolder === dataFolder) {
    return artistIndexInFlight.promise;
  }
  const cachePath = `${dataFolder}/artists-index.json`;
  const promise = (async () => {
    const { total, items, complete } = await fetchArtistIndexFromApi(userApi);
    const ts = Date.now();
    // Only cache a complete index; a partial one would silently miss artists
    // for the whole TTL and report their albums as not in the library.
    if (complete) {
      artistIndexMem = { dataFolder, ts, items };
      await writeJsonSafe(cachePath, { ts, total, items });
    }
    return items;
  })();
  artistIndexInFlight = { dataFolder, promise };
  const clear = () => {
    if (artistIndexInFlight && artistIndexInFlight.promise === promise) artistIndexInFlight = null;
  };
  promise.then(clear, clear);
  return promise;
}

// Returns the artist index items, or null when there is no cached copy yet
// and building one would exceed `deadlineTs` (the build keeps running in the
// background; the caller should degrade to "library unknown" for this load).
async function getArtistIndex(userApi, dataFolder, deadlineTs = null) {
  const now = Date.now();
  if (artistIndexMem && artistIndexMem.dataFolder === dataFolder) {
    if ((now - artistIndexMem.ts) >= ARTIST_INDEX_TTL_MS && userApi) {
      startArtistIndexFetch(userApi, dataFolder).catch((e) => console.log(`Artist index refresh failed: ${e.message || e}`));
    }
    return artistIndexMem.items;
  }
  const cache = await readJsonSafe(`${dataFolder}/artists-index.json`, null);
  if (cache && Array.isArray(cache.items) && cache.items.length) {
    artistIndexMem = { dataFolder, ts: Number(cache.ts || 0), items: cache.items };
    if ((now - artistIndexMem.ts) >= ARTIST_INDEX_TTL_MS && userApi) {
      startArtistIndexFetch(userApi, dataFolder).catch((e) => console.log(`Artist index refresh failed: ${e.message || e}`));
    }
    return cache.items;
  }
  if (!userApi) throw new Error('No API access to build the artist index');
  return raceDeadline(startArtistIndexFetch(userApi, dataFolder), deadlineTs);
}

// Candidate Library artists for a list artist name: exact (after stripping a
// leading "The" and any "feat." suffix), then token-subset matches such as
// "Alex G" -> "(Sandy) Alex G" or "Jade" -> "Jade Thirlwall". Subset matches
// are weaker evidence; callers should treat them accordingly.
// Split a credited artist string into individual names for per-artist links,
// e.g. "A & B", "A, B", "A feat. B", "A and B", "A / B". Callers fall back to
// the full string when it matches a Library artist as a whole (e.g. "AC/DC").
function splitArtists(artistStr) {
  const parts = String(artistStr || '')
    .split(/\s*(?:&|,|\+|\bfeat\.?(?:\s+|$)|ft\.?(?:\s+|$)|\bfeaturing\b|\band\b|\/)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length ? parts : [String(artistStr || '').trim()].filter(Boolean);
}

// Normalized fields and lookup maps for an artist list, built once and
// memoized per array (WeakMap): with a large library, re-normalizing every
// artist name for every list item used to dominate page render time.
const artistLookupCache = new WeakMap();
function artistLookup(items) {
  let l = artistLookupCache.get(items);
  if (l) return l;
  const enriched = items.map((a, i) => {
    if (a && a._tokSet) return a;
    const n = norm(a?.name);
    const base = n.replace(/^(?:the\s+)?/, '').split(/\s+(?:feat|ft|featuring)\s+/)[0].trim();
    const toks = base ? base.split(' ').filter(Boolean) : [];
    return { ...a, _idx: i, _n: n, _base: base, _toks: toks, _tokSet: new Set(toks) };
  });
  const exactMap = new Map();
  const tokenMap = new Map();
  const push = (map, k, a) => {
    const arr = map.get(k);
    if (arr) arr.push(a);
    else map.set(k, [a]);
  };
  for (const a of enriched) {
    if (!a._n) continue;
    push(exactMap, a._n, a);
    if (a._base && a._base !== a._n) push(exactMap, a._base, a);
    for (const t of a._toks) push(tokenMap, t, a);
  }
  l = { items: enriched, exactMap, tokenMap };
  artistLookupCache.set(items, l);
  return l;
}

function findArtistCandidates(artistIndex, listArtist) {
  const wanted = norm(listArtist);
  if (!wanted) return { exact: [], subset: [] };
  const wantedBase = wanted.replace(/^(?:the\s+)?/, '').split(/\s+(?:feat|ft|featuring)\s+/)[0].trim();
  const wantedToks = wantedBase.split(' ').filter(Boolean);
  const { exactMap, tokenMap } = artistLookup(artistIndex);
  const exactSeen = new Set();
  const exact = [];
  for (const key of [wanted, wantedBase]) {
    for (const a of exactMap.get(key) || []) {
      if (exactSeen.has(a)) continue;
      exactSeen.add(a);
      exact.push(a);
    }
  }
  exact.sort((x, y) => x._idx - y._idx);
  const subset = [];
  if (wantedToks.length) {
    const wantedSet = new Set(wantedToks);
    const unionSeen = new Set();
    const union = [];
    for (const t of wantedToks) {
      for (const a of tokenMap.get(t) || []) {
        if (unionSeen.has(a)) continue;
        unionSeen.add(a);
        union.push(a);
      }
    }
    union.sort((x, y) => x._idx - y._idx);
    for (const a of union) {
      if (exactSeen.has(a)) continue;
      const isSubset = wantedToks.every((t) => a._tokSet.has(t)) || a._toks.every((t) => wantedSet.has(t));
      if (isSubset) subset.push(a);
      if (subset.length >= 3) break;
    }
  }
  return { exact, subset };
}

async function getArtistAlbums(userApi, artistId) {
  const data = await apiGet(userApi, `/library/albums?artistId=${encodeURIComponent(artistId)}&limit=200`);
  const arr = payloadItems(data);
  return arr.map((a) => {
    const title = String(a.title || a.albumName || '');
    return {
      id: a.id,
      title,
      artistName: String(a.artistName || ''),
      releaseGroupMbid: a.releaseGroupMbid || null,
      mbid: a.mbid || null,
      releaseDate: a.releaseDate || null,
      _keys: titleKeys(title),
    };
  });
}

function cachedArtistAlbums(artistId) {
  const hit = albumsMem.get(String(artistId));
  if (hit && (Date.now() - hit.ts) < ALBUMS_CACHE_TTL_MS) return hit.albums;
  return null;
}

async function fetchArtistAlbumsCached(userApi, artistId) {
  const hit = cachedArtistAlbums(artistId);
  if (hit) return hit;
  const albums = await getArtistAlbums(userApi, artistId);
  albumsMem.set(String(artistId), { ts: Date.now(), albums });
  // The main process lives for months; cap the cache (oldest-inserted out).
  if (albumsMem.size > 5000) albumsMem.delete(albumsMem.keys().next().value);
  return albums;
}

// Continue fetching albums after the page deadline: results land in the
// in-memory cache so the next load of the same list is instant.
function fillAlbumsInBackground(userApi, artistIds) {
  const missing = [...new Set(artistIds.map(String))].filter((id) => !cachedArtistAlbums(id) && !albumsInFlight.has(id));
  if (!missing.length) return;
  for (const id of missing) albumsInFlight.add(id);
  (async () => {
    try {
      await mapLimit(missing, 12, async (id) => {
        try { await fetchArtistAlbumsCached(userApi, id); } catch {}
        return null;
      });
    } finally {
      for (const id of missing) albumsInFlight.delete(id);
    }
  })().catch(() => {});
}

const EDITION_WORDS = new Set([
  'deluxe', 'edition', 'remastered', 'remaster', 'expanded', 'special',
  'collector', 'collectors', 'anniversary', 'bonus', 'explicit', 'clean',
  'version', 'reissue', 'legacy', 'standard', 'limited', 'tour', 'ep',
]);

// Normalized title comparison keys: full title, title without parenthetical /
// bracketed segments, without a trailing ": subtitle", and without trailing
// edition words. Matching = any key in common.
function titleKeys(s) {
  const raw = String(s || '');
  const stripped = raw.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ');
  const keys = new Set();
  const add = (v) => { const k = norm(v); if (k) keys.add(k); };
  add(raw);
  add(stripped);
  const noSubtitle = stripped.split(':')[0];
  add(noSubtitle);
  const toks = norm(stripped).split(' ').filter(Boolean);
  while (toks.length > 1 && EDITION_WORDS.has(toks[toks.length - 1])) toks.pop();
  add(toks.join(' '));
  const baseToks = norm(noSubtitle).split(' ').filter(Boolean);
  while (baseToks.length > 1 && EDITION_WORDS.has(baseToks[baseToks.length - 1])) baseToks.pop();
  add(baseToks.join(' '));
  return keys;
}

function albumTitleMatch(want, have, haveKeys = null) {
  const a = titleKeys(want);
  const b = haveKeys || titleKeys(have);
  if (!a.size || !b.size) return false;
  for (const k of a) if (b.has(k)) return true;
  return false;
}

function isGenericTitle(s) {
  const t = norm(s);
  return t.length <= 5 || t.split(' ').filter(Boolean).length <= 1;
}

function releaseYearOf(album) {
  const m = String(album?.releaseDate || '').match(/^(\d{4})/);
  return m ? Number(m[1]) : null;
}

const unknownItems = (items, warning) => items.map((it) => ({ ...it, inLibrary: null, match: null, artistCandidate: null, error: warning }));

async function matchListItems(userApi, dataFolder, items, listYear, deadlineTs = null) {
  const deadline = deadlineTs ?? (Date.now() + 2600);
  let artistIndex;
  try {
    artistIndex = await getArtistIndex(userApi, dataFolder, deadline);
  } catch (e) {
    // If library lookup fails, return items with unknown status rather than failing the page.
    return { items: unknownItems(items, String(e.message || e)), warning: String(e.message || e) };
  }
  if (!artistIndex) {
    const warning = 'Library artist index is still building in the background; library spots will appear on the next load.';
    return { items: unknownItems(items, warning), warning };
  }

  // Candidate artists per list item: full credited name plus per-part names
  // (for collaborations). When the full name matches a Library artist as a
  // whole (e.g. "AC/DC", "Earth, Wind & Fire"), parts collapse to that name.
  const candidatesByItem = items.map((it) => {
    const full = findArtistCandidates(artistIndex, it.artist);
    const split = splitArtists(it.artist);
    let parts;
    if (full.exact.length || split.length <= 1) {
      parts = [{ name: it.artist, ...full }];
    } else {
      parts = split.map((name) => ({ name, ...findArtistCandidates(artistIndex, name) }));
    }
    return { full, parts };
  });

  const albumsByArtistId = new Map();
  for (const c of candidatesByItem) {
    for (const a of [...c.full.exact, ...c.full.subset, ...c.parts.flatMap((p) => [...p.exact, ...p.subset])]) {
      const id = String(a.id);
      if (!albumsByArtistId.has(id)) {
        const hit = cachedArtistAlbums(id);
        if (hit) albumsByArtistId.set(id, hit);
      }
    }
  }
  // Fetch albums for the given artist ids, in batches, until the deadline;
  // leftovers continue in the background for the next load.
  async function fetchAlbumIds(ids) {
    const missing = [...new Set(ids.map(String))].filter((id) => !albumsByArtistId.has(id));
    for (let i = 0; i < missing.length; i += 12) {
      if (Date.now() > deadline) { fillAlbumsInBackground(userApi, missing.slice(i)); return; }
      const batch = missing.slice(i, i + 12);
      const results = await Promise.all(batch.map(async (id) => {
        try { return [id, await fetchArtistAlbumsCached(userApi, id)]; } catch { return [id, []]; }
      }));
      for (const [id, albums] of results) albumsByArtistId.set(String(id), albums);
    }
  }
  // Try artist groups in order. For generic one-word titles the release year
  // must agree with the list year when known, to avoid false positives.
  function tryMatch(it, groups) {
    let incomplete = false;
    const generic = isGenericTitle(it.album);
    for (const artists of groups) {
      for (const a of artists) {
        const albums = albumsByArtistId.get(String(a.id));
        if (!albums) { incomplete = true; continue; }
        const found = albums.find((al) => {
          if (!albumTitleMatch(it.album, al.title, al._keys)) return false;
          if (generic) {
            const y = releaseYearOf(al);
            if (y != null && listYear != null && y !== Number(listYear)) return false;
          }
          return true;
        });
        if (found) {
          return { match: { albumId: found.id, releaseGroupMbid: found.releaseGroupMbid, title: found.title, artistName: found.artistName, artistId: a.id, artistMbid: a.mbid || null }, incomplete };
        }
      }
    }
    return { match: null, incomplete };
  }

  // Phase 1: exact-name candidates only — usually enough to decide an item,
  // so subset candidates' albums are fetched only for still-unmatched items.
  await fetchAlbumIds(candidatesByItem.flatMap((c) => [...c.full.exact, ...c.parts.flatMap((p) => p.exact)].map((a) => a.id)));
  const exactResults = items.map((it, idx) => {
    const { full, parts } = candidatesByItem[idx];
    return tryMatch(it, [full.exact, parts.flatMap((p) => p.exact)]);
  });
  // Phase 2: token-subset candidates for items with no exact match.
  await fetchAlbumIds(items.flatMap((it, idx) => {
    if (exactResults[idx].match) return [];
    const { full, parts } = candidatesByItem[idx];
    return [...full.subset, ...parts.flatMap((p) => p.subset)].map((a) => a.id);
  }));

  const out = items.map((it, idx) => {
    const { full, parts } = candidatesByItem[idx];
    const exact = exactResults[idx];
    let match = exact.match;
    let incomplete = exact.incomplete;
    if (!match) {
      const sub = tryMatch(it, [full.subset, parts.flatMap((p) => p.subset)]);
      match = sub.match;
      incomplete = incomplete || sub.incomplete;
    }
    const artistCandidate = full.exact[0] || parts.flatMap((p) => p.exact)[0] || full.subset[0] || parts.flatMap((p) => p.subset)[0] || null;
    const artistParts = parts.map((p) => ({
      name: p.name,
      candidate: p.exact[0] || p.subset[0] || null,
    }));
    return { ...it, inLibrary: match ? true : (incomplete ? null : false), match, artistCandidate, artistParts };
  });
  return { items: out, warning: null };
}

// ---- Cover art fallback: Cover Art Archive (matched) -> Deezer -> iTunes ----
// musichoarders.xyz (COV) does not expose its API for direct use (401), so it
// is not used. Results are cached in the plugin data folder.

async function fetchJson(url, timeoutMs = 2500) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'user-agent': UA, 'accept': 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function coverArtistOk(wantArtist, gotArtist) {
  const { exact, subset } = findArtistCandidates([{ name: gotArtist }], wantArtist);
  return exact.length > 0 || subset.length > 0;
}

async function deezerCover(artist, album, timeoutMs = 1500) {
  const q = encodeURIComponent(`${artist} ${album}`);
  const data = await fetchJson(`https://api.deezer.com/search/album?q=${q}&limit=5`, timeoutMs);
  const rows = Array.isArray(data?.data) ? data.data : [];
  let best = null;
  for (const r of rows) {
    const gotArtist = r?.artist?.name || '';
    const gotTitle = r?.title || '';
    const cover = r?.cover_medium || r?.cover_big || '';
    if (!gotArtist || !gotTitle || !cover) continue;
    if (!coverArtistOk(artist, gotArtist)) continue;
    if (norm(gotTitle) === norm(album)) return cover;
    if (!best && albumTitleMatch(album, gotTitle)) best = cover;
  }
  return best;
}

async function itunesCover(artist, album, timeoutMs = 1500) {
  const q = encodeURIComponent(`${artist} ${album}`);
  const data = await fetchJson(`https://itunes.apple.com/search?term=${q}&entity=album&media=music&limit=5`, timeoutMs);
  const rows = Array.isArray(data?.results) ? data.results : [];
  let best = null;
  for (const r of rows) {
    const gotArtist = r?.artistName || '';
    const gotTitle = r?.collectionName || '';
    const art = r?.artworkUrl100 || '';
    if (!gotArtist || !gotTitle || !art) continue;
    if (!coverArtistOk(artist, gotArtist)) continue;
    const big = art.replace('/100x100bb.jpg', '/200x200bb.jpg');
    if (norm(gotTitle) === norm(album)) return big;
    if (!best && albumTitleMatch(album, gotTitle)) best = big;
  }
  return best;
}

async function attachCovers(dataFolder, items, deadlineTs = null) {
  const cachePath = `${dataFolder}/covers-v2.json`;
  const cache = (await readJsonSafe(cachePath, null)) || {};
  const now = Date.now();
  const keyOf = (it) => `${norm(it.artist)}|${norm(it.album)}`;
  const deadline = deadlineTs ?? (Date.now() + 1500);

  const missing = [];
  for (const it of items) {
    if (it.artworkUrl) { it.coverSource = it.match?.releaseGroupMbid ? 'coverartarchive' : (it.coverSource || null); continue; }
    const k = keyOf(it);
    const hit = cache[k];
    if (hit && hit.ts && (now - hit.ts) < (hit.url ? 30 * 24 * 3600 * 1000 : 7 * 24 * 3600 * 1000)) {
      it.artworkUrl = hit.url || null;
      it.coverSource = hit.url ? (hit.source || null) : null;
    } else {
      it.artworkUrl = null;
      missing.push(it);
    }
  }

  let changed = false;
  const batchSize = 10;
  for (let i = 0; i < missing.length; i += batchSize) {
    if (Date.now() > deadline) break;
    const batch = missing.slice(i, i + batchSize);
    await Promise.all(batch.map(async (it) => {
      const remaining = () => deadline - Date.now();
      if (remaining() < 250) { it.artworkUrl = null; it.coverSource = null; return; }
      let url = await deezerCover(it.artist, it.album, Math.min(1200, remaining())).catch(() => null);
      let source = url ? 'deezer' : null;
      if (!url && remaining() >= 250) {
        url = await itunesCover(it.artist, it.album, Math.min(1200, remaining())).catch(() => null);
        source = url ? 'itunes' : null;
      }
      it.artworkUrl = url || null;
      it.coverSource = source;
      cache[keyOf(it)] = { url: url || null, source, ts: Date.now() };
      changed = true;
    }));
  }
  if (changed) {
    const p = writeJsonSafe(cachePath, cache);
    if (Date.now() < deadline) await p;
    else void p;
  }
  return items;
}

function sortListItems(items) {
  return items.sort((a, b) => {
    const ap = norm(a.publication);
    const bp = norm(b.publication);
    if (ap < bp) return -1;
    if (ap > bp) return 1;
    const at = norm(a.listTitle || a.slug);
    const bt = norm(b.listTitle || b.slug);
    return at < bt ? -1 : at > bt ? 1 : 0;
  });
}

// Single-flight background refresh: stale-while-revalidate for list caches,
// so a page never waits on a multi-page scrape when an older copy exists.
const swrInFlight = new Map();
function backgroundOnce(key, fn) {
  const existing = swrInFlight.get(key);
  if (existing) return existing;
  const p = (async () => {
    try {
      return await fn();
    } catch (e) {
      console.log(`Background refresh failed (${key}): ${e.message || e}`);
      return null;
    }
  })();
  swrInFlight.set(key, p);
  p.finally(() => {
    if (swrInFlight.get(key) === p) swrInFlight.delete(key);
  });
  return p;
}

function listCacheFreshMs(year) {
  // Past years are immutable once published; the current year can still grow.
  return Number(year) < new Date().getFullYear() ? Infinity : 24 * 60 * 60 * 1000;
}

async function loadYearLists(year) {
  const items = await fetchCategoryItems(sourceForYear(year), year);
  const have = new Set(items.map((it) => norm(it.publication)));
  for (const [key, extra] of Object.entries(EXTRA_LISTS)) {
    const url = extra.urls[year];
    if (!url || have.has(norm(extra.publication))) continue;
    items.push({
      year: String(year),
      slug: `extra-${key}`,
      href: url,
      publication: extra.publication,
      listTitle: `Best Albums of ${year}`,
      label: `${extra.publication} Best Albums of ${year}`,
      extra: key,
      url,
    });
  }
  sortListItems(items);
  return items;
}

async function getYearLists(year, dataFolder, deadlineTs = null) {
  const cachePath = `${dataFolder}/year-${year}-v3.json`;
  const cache = await readJsonSafe(cachePath, null);
  if (cache && Array.isArray(cache.items) && cache.ts) {
    if ((Date.now() - cache.ts) < listCacheFreshMs(year)) return cache.items;
    backgroundOnce(`year-${year}`, async () => {
      const items = await loadYearLists(year);
      if (!items.length) throw new Error(`No lists parsed for ${year}`);
      await writeJsonSafe(cachePath, { ts: Date.now(), year, source: sourceForYear(year), items });
      return items;
    });
    return cache.items;
  }
  // Cold cache: a multi-page scrape can exceed the page budget. Load in the
  // background and let the caller show a placeholder if it is not ready yet.
  const p = backgroundOnce(`year-${year}`, async () => {
    const items = await loadYearLists(year);
    if (!items.length) throw new Error(`No lists parsed for ${year}`);
    await writeJsonSafe(cachePath, { ts: Date.now(), year, source: sourceForYear(year), items });
    return items;
  });
  return raceDeadline(p, deadlineTs);
}

function parseExtraList(html, kind) {
  const items = [];
  if (kind === 'numbered') {
    const re = /<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi;
    let m;
    const byRank = new Map();
    while ((m = re.exec(html))) {
      const t = decodeHtml(m[1]);
      const mm = t.match(/^#?(\d{1,3})[.)]\s*(.+)$/);
      if (!mm) continue;
      const rest = mm[2];
      const comma = rest.indexOf(', ');
      if (comma === -1) continue;
      const artist = rest.slice(0, comma).trim();
      const album = rest.slice(comma + 2).trim();
      const rank = Number(mm[1]);
      if (artist && album && !byRank.has(rank)) byRank.set(rank, { rank, artist, album });
    }
    items.push(...byRank.values());
  } else if (kind === 'emheading') {
    // <h2>Artist: <em>Album</em></h2> (Pitchfork/Complex style, countdown order)
    const re = /<h[234][^>]*>([\s\S]*?)<\/h[234]>/gi;
    let m;
    let pos = 0;
    while ((m = re.exec(html))) {
      const inner = m[1];
      const em = inner.match(/<em>([\s\S]*?)<\/em>/i);
      if (!em) continue;
      let artist = decodeHtml(inner.slice(0, em.index)).replace(/^\d{1,3}[.)#]\s*/, '').replace(/[,\s:.-]+$/, '').trim();
      const album = decodeHtml(em[1]).replace(/^["“”‘’]+|["“”‘’]+$/g, '').trim();
      pos += 1;
      if (artist && album) items.push({ rank: null, position: pos, artist, album });
    }
  } else if (kind === 'rankpipe') {
    // Lines like: 50 <strong>ARTIST</strong> | <em><a>Album</a></em><br>
    const re = /(\d{1,3})\s*<strong>(.*?)<\/strong>\s*(?:\||–|—|,|:|-)\s*<em>(.*?)<\/em>/gi;
    let m;
    const byRank = new Map();
    while ((m = re.exec(html))) {
      const rank = Number(m[1]);
      const artist = decodeHtml(m[2]).replace(/[,\s]+$/, '').trim();
      const album = decodeHtml(m[3]).replace(/^["“”‘’]+|["“”‘’]+$/g, '').trim();
      if (artist && album && !byRank.has(rank)) byRank.set(rank, { rank, artist, album });
    }
    items.push(...byRank.values());
  } else if (kind === 'billboard') {
    const byRank = new Map();
    const re = /"positionDisplay":(\d+),[\s\S]*?"title":"((?:[^"\\]|\\.)*)"/g;
    let m;
    while ((m = re.exec(html))) {
      const rank = Number(m[1]);
      const unescaped = m[2]
        .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\"/g, '"')
        .replace(/\\\//g, '/')
        .replace(/\\n/g, ' ');
      const em = unescaped.match(/<em>([\s\S]*?)<\/em>/i);
      let artist = '';
      let album = '';
      if (em) {
        album = decodeHtml(em[1]);
        artist = decodeHtml(unescaped.slice(0, em.index)).replace(/[,\s]+$/, '').trim();
      } else {
        const t = decodeHtml(unescaped);
        const comma = t.indexOf(', ');
        if (comma === -1) continue;
        artist = t.slice(0, comma).trim();
        album = t.slice(comma + 2).trim();
      }
      if (artist && album && !byRank.has(rank)) byRank.set(rank, { rank, artist, album });
    }
    items.push(...byRank.values());
  }
  items.sort((a, b) => ((a.rank ?? a.position ?? 999) - (b.rank ?? b.position ?? 999)));
  return items;
}

async function fetchViaCrawl4ai(base, token, url, timeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${String(base).replace(/\/+$/, '')}/html`, {
      signal: ctrl.signal,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ url }),
    });
    if (!res.ok) throw new Error(`Crawl4AI HTTP ${res.status}`);
    const data = await res.json().catch(() => null);
    let html = data?.html || '';
    if (html && typeof html === 'object') html = html.html || '';
    if (!html) throw new Error('Crawl4AI returned no HTML');
    return html;
  } finally {
    clearTimeout(t);
  }
}

async function crawl4aiToken(settings) {
  if (settings?.crawl4aiToken) return String(settings.crawl4aiToken);
  const file = settings?.crawl4aiTokenFile;
  if (file) {
    try {
      const { readFile } = await import('node:fs/promises');
      return (await readFile(String(file), 'utf8')).trim();
    } catch {
      return '';
    }
  }
  return '';
}

async function fetchExtraHtml(url, extra, settings, timeoutMs = 4500) {
  if (extra?.via === 'crawl4ai' && settings?.crawl4aiUrl) {
    const token = await crawl4aiToken(settings);
    try {
      return await fetchViaCrawl4ai(settings.crawl4aiUrl, token, url, timeoutMs);
    } catch (e) {
      console.log(`Crawl4AI fetch failed for ${url} (${e.message}), falling back to direct fetch`);
    }
  }
  return fetchText(url, Math.min(timeoutMs + 8000, 12000));
}

async function getExtraListPage(year, key, dataFolder, settings, force = false, deadlineTs = null) {
  const extra = EXTRA_LISTS[key];
  const url = extra?.urls?.[year];
  if (!extra || !url) return null;
  const cachePath = `${dataFolder}/extra-${key}-${year}.json`;
  const cache = await readJsonSafe(cachePath, null);
  // Year-end lists are static once published (and freshness is not required):
  // cached copies never expire; refresh only via the manual/scheduled refresh,
  // which calls this with force=true.
  if (!force && cache && Array.isArray(cache.items) && cache.items.length) {
    return cache;
  }
  // Rendering a JS-heavy source can take far longer than the page budget, so
  // fetch single-flight in the background; page callers race a deadline and
  // show a placeholder instead of dying on the host timeout.
  const p = backgroundOnce(`extra-${key}-${year}`, async () => {
    const html = await fetchExtraHtml(url, extra, settings, force ? 60000 : 4500);
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = (h1 ? decodeHtml(h1[1]) : '') || `${extra.publication}: Best Albums of ${year}`;
    const items = parseExtraList(html, extra.kind);
    if (!items.length) throw new Error(`Couldn't parse any albums from ${extra.publication} ${year} list`);
    const out = { ts: Date.now(), year, slug: `extra-${key}`, url, title, items };
    await writeJsonSafe(cachePath, out);
    return out;
  });
  if (force) return p;
  return raceDeadline(p, deadlineTs);
}

async function prefetchExtraLists(year, dataFolder, settings) {
  let ok = 0;
  let failed = 0;
  const keys = Object.keys(EXTRA_LISTS).filter((key) => EXTRA_LISTS[key].urls?.[year]);
  await mapLimit(keys, 3, async (key) => {
    const out = await getExtraListPage(year, key, dataFolder, settings, true).catch(() => null);
    if (out) ok += 1;
    else { failed += 1; console.log(`Prefetch failed for ${key} ${year}`); }
    return null;
  });
  return { ok, failed };
}

async function clearYearCaches(dataFolder, year, keepExtras = false) {
  try {
    const { readdir, unlink } = await import('node:fs/promises');
    const { join } = await import('node:path');
    const files = await readdir(dataFolder).catch(() => []);
    const prefixes = [`year-${year}-`, `list-${year}-`];
    await Promise.all(files
      .filter((f) => prefixes.some((p) => f.startsWith(p)) || (!keepExtras && f.startsWith('extra-') && f.includes(`-${year}.json`)))
      .map((f) => unlink(join(dataFolder, f)).catch(() => {})));
  } catch {}
}

async function getListPage(year, slug, dataFolder, deadlineTs = null) {
  const cachePath = `${dataFolder}/list-${year}-${slug}.json`;
  const cache = await readJsonSafe(cachePath, null);
  const now = Date.now();
  const load = async () => {
    const url = `${BASE}/${year}/${slug}`;
    const html = await fetchText(url);
    const parsed = parseListPage(html);
    // Never overwrite a good cache with an empty parse (site markup change):
    // throwing keeps any stale copy and lets the next load retry.
    if (!parsed.items.length) throw new Error(`No albums parsed from ${url}`);
    const out = { ts: Date.now(), year, slug, url, title: parsed.title, items: parsed.items };
    await writeJsonSafe(cachePath, out);
    return out;
  };
  if (cache && cache.ts && Array.isArray(cache.items)) {
    if ((now - cache.ts) < listCacheFreshMs(year)) return cache;
    backgroundOnce(`list-${year}-${slug}`, load);
    return cache;
  }
  return raceDeadline(backgroundOnce(`list-${year}-${slug}`, load), deadlineTs);
}

function yearCards(currentYear, homeYear) {
  return SUPPORTED_YEARS.map((y) => ({
    id: `year-${y}`,
    title: String(y),
    meta: y === Number(currentYear) ? 'Selected' : undefined,
    artworkUrl: `https://placehold.co/600x600/232733/ffffff/svg?text=${y}`,
    destination: { type: 'page', page: y === Number(homeYear) ? 'home' : `year/${y}` },
  }));
}

function loadingPage(title) {
  return {
    header: { title, label: 'Year-End Lists' },
    sections: [{ type: 'text', body: 'This page is still being fetched from the source — reload in a few seconds.' }],
  };
}

async function renderYearPage(year, dataFolder, homeYear, deadlineTs = null) {
  const items = await getYearLists(year, dataFolder, deadlineTs);
  if (!items) return loadingPage(`Best Albums of ${year}`);
  const pubItems = items.map((it) => ({
    id: it.slug,
    title: it.publication || it.label,
    detail: it.listTitle || undefined,
    destination: { type: 'page', page: it.extra ? `list/${year}/extra/${it.extra}` : `list/${year}/${it.slug}` },
  }));
  const sections = [
    {
      type: 'cards',
      shape: 'square',
      title: 'Year',
      items: yearCards(year, homeYear),
    },
  ];
  // Links sections are capped at 50 items; chunk when extras push past it.
  for (let i = 0; i < pubItems.length; i += 50) {
    sections.push({
      type: 'links',
      title: i === 0 ? `Publications (${items.length})` : 'Publications (continued)',
      items: pubItems.slice(i, i + 50),
    });
  }
  return {
    header: {
      title: `Best Albums of ${year}`,
      label: 'Year-End Lists',
      detail: `${items.length} lists · sorted alphabetically by publication/site`,
      destination: { type: 'url', url: `${BASE}/category/${sourceForYear(year)}` },
      actions: [{ id: 'refreshLists', label: 'Update lists for current year' }],
    },
    sections,
  };
}

async function renderListPage(year, list, dataFolder, userApi, pageStartedAt = Date.now()) {
  // Page budget is ~5s in the host (counted from the page call, including any
  // cold list fetch): matching until 2.6s, covers until 3.9s, and anything
  // unfinished degrades to "unknown" / no cover for this load (background
  // fills make the next load complete).
  const startedAt = pageStartedAt;
  const matched = await matchListItems(userApi, dataFolder, list.items, year, startedAt + 2600);
  const inLib = matched.items.filter((x) => x.inLibrary === true).length;

  // Pre-seed covers for library matches (Cover Art Archive via release-group
  // MBID), then fill the rest from Deezer/iTunes with caching.
  for (const it of matched.items) {
    it.artworkUrl = it.match?.releaseGroupMbid
      ? `https://coverartarchive.org/release-group/${it.match.releaseGroupMbid}/front-250.jpg`
      : null;
    it.coverSource = it.artworkUrl ? 'coverartarchive' : null;
  }
  await attachCovers(dataFolder, matched.items, startedAt + 3900);

  // Card grid like the Library albums view: cover, album title (with ✓ when
  // owned), artist below, and "#rank · status" as meta. Cards support only
  // one title destination, so linked artists and downloading are exposed as
  // row action buttons (max 3): one per credited artist (max 2 shown when a
  // Download button is present) plus Download for albums not yet owned.
  const items = matched.items.map((it) => {
    const status = it.inLibrary === true ? '🟢 In library' : it.inLibrary === false ? '🔴 Not in library' : '⚪ Library unknown';
    const parts = Array.isArray(it.artistParts) && it.artistParts.length
      ? it.artistParts
      : [{ name: it.artist, candidate: it.artistCandidate || null }];
    const wantDownload = it.inLibrary === false;
    const maxArtists = wantDownload ? 2 : 3;

    const actions = [];
    for (const part of parts.slice(0, maxArtists)) {
      const payload = { artistName: String(part.name).slice(0, 120) };
      const cand = part.candidate;
      if (cand) {
        const aid = Number(cand.id);
        if (Number.isFinite(aid) && aid > 0) payload.artistId = aid;
        if (cand.mbid) payload.artistMbid = String(cand.mbid);
      }
      actions.push({
        id: 'openArtist',
        label: String(part.name).slice(0, 40),
        payload,
      });
    }
    if (wantDownload) {
      actions.push({
        id: 'downloadAlbum',
        label: '⬇ Download',
        payload: {
          artistName: String(it.artist).slice(0, 200),
          albumName: String(it.album).slice(0, 200),
          year: String(year),
          ...(parts[0]?.candidate?.mbid ? { artistMbid: String(parts[0].candidate.mbid) } : {}),
        },
      });
    }

    let dest;
    if (it.match?.releaseGroupMbid) {
      dest = { type: 'album', releaseGroupMbid: it.match.releaseGroupMbid };
    } else if (it.match?.albumId) {
      dest = { type: 'album', albumId: Number(it.match.albumId) };
    } else if (parts.length === 1 && parts[0].candidate) {
      const aid = Number(parts[0].candidate.id);
      dest = Number.isFinite(aid) && aid > 0
        ? { type: 'artist', artistId: aid }
        : (parts[0].candidate.mbid ? { type: 'artist', mbid: parts[0].candidate.mbid } : undefined);
    }
    return {
      id: `${it.rank}-${norm(it.artist)}-${norm(it.album)}`.slice(0, 120),
      title: it.inLibrary === true ? `${it.album} ✓` : it.album,
      detail: it.artist,
      meta: `#${it.rank} · ${status}`,
      artworkUrl: it.artworkUrl || null,
      destination: dest,
      actions: actions.length ? actions : undefined,
    };
  });

  const sections = [];
  // Cards sections are capped at 50 items each; chunk long lists (e.g. Top 100).
  for (let i = 0; i < items.length; i += 50) {
    sections.push({
      type: 'cards',
      shape: 'square',
      title: i === 0 ? 'Albums (in list order)' : 'Albums (continued)',
      items: items.slice(i, i + 50),
    });
  }
  if (matched.warning) {
    sections.push({ type: 'text', title: 'Library check warning', body: matched.warning.slice(0, 500) });
  }
  // Source details go in the footer, after the albums (the header already
  // shows the list title and library count).
  sections.push({
    type: 'text',
    title: 'About this list',
    items: [
      { label: 'Source', value: list.url },
      { label: 'Year', value: String(year) },
      { label: 'In library', value: `${inLib} / ${matched.items.length}` },
    ],
  });

  return {
    header: {
      title: list.title || `Best Albums of ${year}`,
      label: `Year-End Lists ${year}`,
      detail: `${inLib}/${matched.items.length} in library`,
      destination: { type: 'url', url: list.url },
    },
    sections,
  };
}

function downloadResult(body, albumName) {
  const album = body?.album || {};
  const queued = body?.queued !== false;
  const message = body?.success
    ? `"${albumName}" ${queued ? 'queued for download' : 'added to your Library'}`
    : `"${albumName}" request sent`;
  const out = { message };
  if (album?.id) out.destination = { type: 'album', albumId: Number(album.id) };
  else if (album?.releaseGroupMbid) out.destination = { type: 'album', releaseGroupMbid: album.releaseGroupMbid };
  else if (album?.mbid) out.destination = { type: 'album', releaseGroupMbid: album.mbid };
  return out;
}

function mbEscape(s) {
  return String(s || '').replace(/["\\]/g, ' ').trim();
}

function mbCreditNames(rg) {
  const credit = Array.isArray(rg?.['artist-credit']) ? rg['artist-credit'] : [];
  const names = [];
  let firstMbid = null;
  for (const c of credit) {
    if (c && typeof c === 'object' && c.artist) {
      names.push(c.name || c.artist.name || '');
      if (!firstMbid && c.artist.id) firstMbid = c.artist.id;
    } else if (typeof c === 'string') {
      names.push(c);
    }
  }
  return { creditName: names.join('').trim(), firstMbid };
}

// MusicBrainz allows ~1 request/second per IP and answers 503 ("currently
// busy") under load; Aurral itself also calls MB from the same IP, so bursts
// of clicks can collide. Serialize MB calls (min 1.1s apart) and retry with
// backoff — foreground actions have a 2-minute budget, so this is cheap.
let mbChain = Promise.resolve();
let lastMbAt = 0;
async function mbFetchOnce(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'user-agent': UA, 'accept': 'application/json' } });
    const retryAfter = Number(res.headers.get('retry-after'));
    const data = res.ok ? await res.json().catch(() => null) : null;
    return { ok: res.ok, status: res.status, retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : null, data };
  } catch {
    return { ok: false, status: 0, retryAfterMs: null, data: null };
  } finally {
    clearTimeout(t);
  }
}
function mbFetchJson(url) {
  const enqueuedAt = Date.now();
  const run = async () => {
    // A stale click queued behind a long MB outage should fail fast, not
    // run minutes later (and pile up behind the next outage).
    if (Date.now() - enqueuedAt > 45000) return null;
    const wait = Math.max(0, 1100 - (Date.now() - lastMbAt));
    if (wait) await sleep(wait);
    lastMbAt = Date.now();
    const backoff = [1500, 3000, 5000, 8000, 12000, 20000];
    const started = Date.now();
    for (let attempt = 0; attempt < 60; attempt++) {
      const r = await mbFetchOnce(url);
      if (r.ok && r.data) return r.data;
      if (Date.now() - started > 100000) return null;
      const retryable = r.status === 0 || r.status === 429 || r.status >= 500;
      if (!retryable) return null;
      const waitMs = r.retryAfterMs ? Math.min(15000, Math.max(1000, r.retryAfterMs)) : (backoff[Math.min(attempt, backoff.length - 1)] || 20000);
      console.log(`MusicBrainz status=${r.status} retrying in ${waitMs}ms (attempt ${attempt + 1}): ${url}`);
      await sleep(waitMs);
      lastMbAt = Date.now();
    }
    return null;
  };
  const p = mbChain.then(run, run);
  mbChain = p.catch(() => {});
  return p;
}

async function mbSearchReleaseGroup(artist, album, year) {
  const queries = [
    `artist:"${mbEscape(artist)}" AND releasegroup:"${mbEscape(album)}"`,
    `${artist} ${album}`,
  ];
  for (let qi = 0; qi < queries.length; qi++) {
    if (qi > 0) await sleep(1100);
    const q = queries[qi];
    const url = `https://musicbrainz.org/ws/2/release-group/?query=${encodeURIComponent(q)}&fmt=json&limit=5`;
    const data = await mbFetchJson(url);
    const rows = Array.isArray(data?.['release-groups']) ? data['release-groups'] : [];
    let best = null;
    let bestScore = -1;
    for (const rg of rows) {
      const { creditName, firstMbid } = mbCreditNames(rg);
      if (!rg?.id || !rg?.title) continue;
      let score = 0;
      if (norm(rg.title) === norm(album)) score += 4;
      else if (albumTitleMatch(album, rg.title)) score += 2;
      if (creditName) {
        const c = findArtistCandidates([{ name: creditName }], artist);
        if (c.exact.length) score += 4;
        else if (c.subset.length) score += 2;
      }
      const y = String(rg?.['first-release-date'] || '').match(/^(\d{4})/);
      if (y && year && Number(y[1]) === Number(year)) score += 1;
      if (score > bestScore) { bestScore = score; best = { rg, creditName, firstMbid }; }
    }
    if (best && bestScore >= 6) return best;
  }
  return null;
}

async function mbSearchArtist(artist, dataFolder) {
  const cachePath = dataFolder ? `${dataFolder}/mb-artists.json` : null;
  let cache = null;
  if (cachePath) {
    cache = (await readJsonSafe(cachePath, null)) || {};
    const hit = cache[norm(artist)];
    if (hit) return hit;
  }
  const url = `https://musicbrainz.org/ws/2/artist/?query=${encodeURIComponent(`artist:"${mbEscape(artist)}"`)}&fmt=json&limit=5`;
  const data = await mbFetchJson(url);
  const rows = Array.isArray(data?.artists) ? data.artists : [];
  let found = null;
  for (const a of rows) {
    if (!a?.id || !a?.name) continue;
    if (norm(a.name) === norm(artist)) { found = a.id; break; }
  }
  if (!found && rows[0]?.id) found = rows[0].id;
  if (found && cache && cachePath) {
    cache[norm(artist)] = found;
    await writeJsonSafe(cachePath, cache);
  }
  return found;
}

async function mbSearchReleaseGroupCached(artist, album, year, dataFolder) {
  const cachePath = dataFolder ? `${dataFolder}/mb-release-groups.json` : null;
  let cache = null;
  const key = `${norm(artist)}|${norm(album)}`;
  if (cachePath) {
    cache = (await readJsonSafe(cachePath, null)) || {};
    const hit = cache[key];
    if (hit?.rgId) return { rg: { id: hit.rgId, title: hit.title }, creditName: '', firstMbid: hit.artistMbid || null };
  }
  const found = await mbSearchReleaseGroup(artist, album, year);
  if (found && cache && cachePath) {
    cache[key] = { rgId: found.rg.id, title: found.rg.title, artistMbid: found.firstMbid || null };
    await writeJsonSafe(cachePath, cache);
  }
  return found;
}

export default {
  async test() {
    // Offline smoke check of the matching logic (the part that breaks
    // silently when the library API shape changes).
    const sample = [
      { id: '1', name: 'Pixies', mbid: null },
      { id: '2', name: '(Sandy) Alex G', mbid: null },
      { id: '3', name: 'Jade Thirlwall', mbid: null },
    ];
    if (!findArtistCandidates(sample, 'The Pixies').exact.length) throw new Error('Artist matching self-check failed (exact)');
    if (!findArtistCandidates(sample, 'Alex G').subset.length) throw new Error('Artist matching self-check failed (subset)');
    if (!albumTitleMatch('Doolittle (Deluxe Edition)', 'Doolittle')) throw new Error('Title matching self-check failed (edition)');
    if (!albumTitleMatch('OK Computer', 'OK Computer [2017]')) throw new Error('Title matching self-check failed (bracket)');

    const years = [SUPPORTED_YEARS[0], SUPPORTED_YEARS[SUPPORTED_YEARS.length - 1]];
    const results = await Promise.all(years.map((y) => fetchCategoryItems(sourceForYear(y), y, 1).catch((e) => { throw new Error(`${y}: ${e.message}`); })));
    const parts = years.map((year, i) => {
      if (!results[i].length) throw new Error(`No lists found for ${year} on yearendlists.com`);
      return `${year}: ${results[i].length} on page 1`;
    });
    return { message: `yearendlists.com OK (${parts.join(', ')}; years ${SUPPORTED_YEARS[SUPPORTED_YEARS.length - 1]}-${SUPPORTED_YEARS[0]})` };
  },

  actions: {
    async openArtist({ payload, dataFolder }) {
      const artistId = Number(payload?.artistId);
      if (Number.isFinite(artistId) && artistId > 0) {
        return { destination: { type: 'artist', artistId } };
      }
      if (payload?.artistMbid) {
        return { destination: { type: 'artist', mbid: String(payload.artistMbid) } };
      }
      const name = String(payload?.artistName || '').trim();
      if (!name) throw new Error('Missing artist name');
      const mbid = await mbSearchArtist(name, dataFolder);
      if (!mbid) throw new Error(`Couldn't find artist "${name}" in MusicBrainz`);
      return { destination: { type: 'artist', mbid } };
    },

    async downloadAlbum({ userApi, api, payload, dataFolder }) {
      const apiForRequest = userApi || api;
      if (!apiForRequest?.url || !apiForRequest?.key) {
        throw new Error('Album download needs API access, which was not provided for this call');
      }
      const postRequest = async (requestBody) => {
        let res;
        try {
          res = await fetch(`${apiForRequest.url}/library/albums/request`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Api-Key': apiForRequest.key },
            body: JSON.stringify(requestBody),
          });
        } catch (e) {
          throw new Error(`Aurral request failed: ${e.message || e}`);
        }
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(`Aurral request failed (${res.status}): ${body?.error || body?.message || res.statusText}`);
        return body;
      };
      const artist = String(payload?.artistName || '').trim();
      const album = String(payload?.albumName || '').trim();
      const year = payload?.year ? Number(payload.year) : null;
      if (!artist || !album) throw new Error('Missing artist or album name');
      if (payload?.releaseGroupMbid && payload?.artistMbid) {
        const body = await postRequest({
          albumMbid: String(payload.releaseGroupMbid),
          albumName: album,
          artistMbid: String(payload.artistMbid),
          artistName: artist,
        });
        return downloadResult(body, album);
      }
      const found = await mbSearchReleaseGroupCached(artist, album, year, dataFolder);
      if (!found) throw new Error(`Couldn't find "${album}" by ${artist} in MusicBrainz`);
      const artistMbid = found.firstMbid || payload?.artistMbid || (await mbSearchArtist(artist, dataFolder));
      if (!artistMbid) throw new Error(`Couldn't resolve an artist MBID for ${artist}`);
      const body = await postRequest({
        albumMbid: found.rg.id,
        albumName: found.rg.title,
        artistMbid,
        artistName: artist,
      });
      return downloadResult(body, found.rg.title);
    },

    async refreshLists({ page, settings, dataFolder, userApi, api }) {
      const fromPage = String(page || '').match(/(\d{4})/);
      const year = fromPage ? Number(fromPage[1]) : normalizeYear(settings?.defaultYear);
      const { ok, failed } = await prefetchExtraLists(year, dataFolder, settings).catch(() => ({ ok: 0, failed: 0 }));
      await clearYearCaches(dataFolder, year, true);
      // Rebuild the artist index here (actions have a generous budget) so the
      // next page load serves library matches from cache instead of timing out.
      const apiForIndex = userApi || api;
      if (apiForIndex?.url && apiForIndex?.key) {
        await startArtistIndexFetch(apiForIndex, dataFolder).catch((e) => console.log(`Artist index rebuild failed: ${e.message || e}`));
      }
      console.log(`Manual refresh for ${year}: ${ok} extra lists prefetched, ${failed} failed`);
      return { message: `Lists for ${year} refreshed (${ok} extra lists updated${failed ? `, ${failed} failed` : ''})`, refresh: 'page' };
    },
  },

  async scheduled({ settings, dataFolder, userApi, api }) {
    const nowYear = new Date().getFullYear();
    const year = SUPPORTED_YEARS.includes(nowYear) ? nowYear : SUPPORTED_YEARS[0];
    const { ok, failed } = await prefetchExtraLists(year, dataFolder, settings).catch(() => ({ ok: 0, failed: 0 }));
    await clearYearCaches(dataFolder, year, true);
    const apiForIndex = userApi || api;
    if (apiForIndex?.url && apiForIndex?.key) {
      await startArtistIndexFetch(apiForIndex, dataFolder).catch((e) => console.log(`Scheduled artist index rebuild failed: ${e.message || e}`));
    }
    console.log(`Scheduled refresh for current year ${year}: ${ok} extra lists prefetched, ${failed} failed`);
  },

  async page({ settings, dataFolder, userApi, api, page }) {
    const pageStartedAt = Date.now();
    const fetchDeadline = pageStartedAt + 3500;
    const defaultYear = normalizeYear(settings?.defaultYear);
    const p = String(page || 'home').replace(/^\/+|\/+$/g, '');

    if (p === 'home' || p === '') {
      return await renderYearPage(defaultYear, dataFolder, defaultYear, fetchDeadline);
    }

    const yearM = p.match(/^year\/(\d{4})$/);
    if (yearM) {
      const year = Number(yearM[1]);
      if (!SUPPORTED_YEARS.includes(year)) {
        return {
          header: { title: `Best Albums of ${year}`, label: 'Year-End Lists' },
          sections: [{
            type: 'text',
            body: `Lists for ${year} are not prepared yet. Currently available: ${SUPPORTED_YEARS.join(', ')}.`,
          }],
        };
      }
      return await renderYearPage(year, dataFolder, defaultYear, fetchDeadline);
    }

    const extraM = p.match(/^list\/(\d{4})\/extra\/([a-z-]+)$/i);
    if (extraM) {
      const apiForLibrary = userApi || api;
      if (!apiForLibrary) {
        return {
          header: { title: 'Year-End Lists', label: 'Unavailable' },
          sections: [{ type: 'text', body: 'This page needs API access to check your library, but no API token was provided.' }],
        };
      }
      const extraList = await getExtraListPage(Number(extraM[1]), extraM[2].toLowerCase(), dataFolder, settings, false, fetchDeadline);
      if (!extraList) {
        // No configured URL for this extra/year is a plain not-found;
        // anything else means the first fetch is still running.
        return EXTRA_LISTS[extraM[2].toLowerCase()]?.urls?.[extraM[1]] ? loadingPage(`Best Albums of ${extraM[1]}`) : null;
      }
      return await renderListPage(Number(extraM[1]), extraList, dataFolder, apiForLibrary, pageStartedAt);
    }

    const listM = p.match(/^list\/(\d{4})\/([a-z0-9._:-]+)$/i);
    if (listM) {
      const apiForLibrary = userApi || api;
      if (!apiForLibrary) {
        return {
          header: { title: 'Year-End Lists', label: 'Unavailable' },
          sections: [{ type: 'text', body: 'This page needs API access to check your library, but no API token was provided.' }],
        };
      }
      const list = await getListPage(Number(listM[1]), listM[2], dataFolder, fetchDeadline);
      if (!list) return loadingPage(`Best Albums of ${listM[1]}`);
      return await renderListPage(Number(listM[1]), list, dataFolder, apiForLibrary, pageStartedAt);
    }

    return null;
  },
};
