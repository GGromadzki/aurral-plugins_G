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
  items.sort((a, b) => {
    const ap = norm(a.publication);
    const bp = norm(b.publication);
    if (ap < bp) return -1;
    if (ap > bp) return 1;
    const at = norm(a.listTitle || a.slug);
    const bt = norm(b.listTitle || b.slug);
    return at < bt ? -1 : at > bt ? 1 : 0;
  });
  return items;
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
  all.sort((a, b) => {
    const ap = norm(a.publication);
    const bp = norm(b.publication);
    if (ap < bp) return -1;
    if (ap > bp) return 1;
    const at = norm(a.listTitle || a.slug);
    const bt = norm(b.listTitle || b.slug);
    return at < bt ? -1 : at > bt ? 1 : 0;
  });
  return all;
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
    const { writeFile, mkdir } = await import('node:fs/promises');
    const { dirname } = await import('node:path');
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(value), 'utf8');
  } catch {}
}

async function apiGet(userApi, path) {
  const url = `${userApi.url}${path}`;
  const res = await fetch(url, { headers: { 'X-Api-Key': userApi.key } });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`Aurral API ${res.status} for ${path}: ${t.slice(0, 200)}`);
  }
  return res.json();
}

async function getArtistIndex(userApi, dataFolder) {
  const cachePath = `${dataFolder}/artists-index.json`;
  const cache = await readJsonSafe(cachePath, null);
  const now = Date.now();
  if (cache && cache.ts && (now - cache.ts) < 30 * 60 * 1000 && Array.isArray(cache.items)) {
    return cache.items;
  }

  // Fetch all artist pages in parallel (retry each page once on failure).
  const first = await apiGet(userApi, '/library?kind=artists&pageSize=100&page=1');
  const total = Number(first.total || 0);
  const pageSize = Number(first.pageSize || 100);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const rest = [];
  for (let p = 2; p <= pages; p++) rest.push(p);
  const fetchPage = async (p) => {
    try {
      return await apiGet(userApi, `/library?kind=artists&pageSize=100&page=${p}`);
    } catch {
      return apiGet(userApi, `/library?kind=artists&pageSize=100&page=${p}`).catch(() => null);
    }
  };
  const restResults = await Promise.all(rest.map(fetchPage));
  const all = [];
  let complete = true;
  const pushItems = (payload) => {
    if (!payload) { complete = false; return; }
    const items = Array.isArray(payload?.items) ? payload.items : (Array.isArray(payload?.artists) ? payload.artists : []);
    for (const it of items) {
      if (!it || !it.id || !it.name) continue;
      all.push({ id: String(it.id), name: String(it.name), mbid: it.mbid || null });
    }
  };
  pushItems(first);
  for (const r of restResults) pushItems(r);
  if (total > 0 && all.length < total) complete = false;

  // Only cache a complete index; a partial one would silently miss artists
  // for the whole TTL and report their albums as not in the library.
  if (complete) {
    const out = { ts: now, total, items: all };
    await writeJsonSafe(cachePath, out);
  }
  return all;
}

function artistTokens(s) {
  return norm(s).split(' ').filter(Boolean);
}

function isTokenSubset(a, b) {
  if (!a.length || !b.length) return false;
  const bs = new Set(b);
  return a.every((t) => bs.has(t));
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

function findArtistCandidates(artistIndex, listArtist) {
  const wanted = norm(listArtist);
  if (!wanted) return { exact: [], subset: [] };
  const wantedBase = wanted.replace(/^(?:the\s+)?/, '').split(/\s+(?:feat|ft|featuring)\s+/)[0].trim();
  const wantedToks = wantedBase.split(' ').filter(Boolean);
  const exact = [];
  const subset = [];
  for (const a of artistIndex) {
    const n = norm(a.name);
    if (!n) continue;
    const base = n.replace(/^(?:the\s+)?/, '').split(/\s+(?:feat|ft|featuring)\s+/)[0].trim();
    if (n === wanted || base === wantedBase) {
      exact.push(a);
      continue;
    }
    const toks = base.split(' ').filter(Boolean);
    if (toks.length && wantedToks.length && (isTokenSubset(toks, wantedToks) || isTokenSubset(wantedToks, toks))) {
      subset.push(a);
    }
  }
  return { exact, subset: subset.slice(0, 3) };
}

async function getArtistAlbums(userApi, artistId) {
  const data = await apiGet(userApi, `/library/albums?artistId=${encodeURIComponent(artistId)}&limit=200`);
  const arr = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : Array.isArray(data?.albums) ? data.albums : []);
  return arr.map((a) => ({
    id: a.id,
    title: String(a.title || a.albumName || ''),
    artistName: String(a.artistName || ''),
    releaseGroupMbid: a.releaseGroupMbid || null,
    mbid: a.mbid || null,
    releaseDate: a.releaseDate || null,
  }));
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
  while (toks.length > 1 && EDITION_WORDS.has(toks[toks.length - 1])) toks.pop();
  const baseToks = norm(noSubtitle).split(' ').filter(Boolean);
  while (baseToks.length > 1 && EDITION_WORDS.has(baseToks[baseToks.length - 1])) baseToks.pop();
  add(baseToks.join(' '));
  return keys;
}

function albumTitleMatch(want, have) {
  const a = titleKeys(want);
  const b = titleKeys(have);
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

async function matchListItems(userApi, dataFolder, items, listYear) {
  let artistIndex;
  try {
    artistIndex = await getArtistIndex(userApi, dataFolder);
  } catch (e) {
    // If library lookup fails, return items with unknown status rather than failing the page.
    return { items: items.map((it) => ({ ...it, inLibrary: null, match: null, artistCandidate: null, error: String(e.message || e) })), warning: String(e.message || e) };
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

  const uniqueIds = [...new Set(candidatesByItem.flatMap((c) => [
    ...c.full.exact, ...c.full.subset,
    ...c.parts.flatMap((p) => [...p.exact, ...p.subset]),
  ].map((a) => String(a.id))))];
  const albumsByArtistId = new Map();
  const batchSize = 10;
  for (let i = 0; i < uniqueIds.length; i += batchSize) {
    const batch = uniqueIds.slice(i, i + batchSize);
    const results = await Promise.all(batch.map(async (id) => {
      try { return [id, await getArtistAlbums(userApi, id)]; } catch { return [id, []]; }
    }));
    for (const [id, albums] of results) albumsByArtistId.set(String(id), albums);
  }

  const out = items.map((it, idx) => {
    const { full, parts } = candidatesByItem[idx];
    const generic = isGenericTitle(it.album);
    let match = null;
    // Full-name exact first, then per-part exact, then subsets. For generic
    // one-word titles the release year must agree with the list year when
    // known, to avoid false positives.
    const tryArtists = (artists) => {
      for (const a of artists) {
        const albums = albumsByArtistId.get(String(a.id)) || [];
        const found = albums.find((al) => {
          if (!albumTitleMatch(it.album, al.title)) return false;
          if (generic) {
            const y = releaseYearOf(al);
            if (y != null && listYear != null && y !== Number(listYear)) return false;
          }
          return true;
        });
        if (found) {
          return { albumId: found.id, releaseGroupMbid: found.releaseGroupMbid, title: found.title, artistName: found.artistName, artistId: a.id, artistMbid: a.mbid || null };
        }
      }
      return null;
    };
    match = tryArtists(full.exact)
      || tryArtists(parts.flatMap((p) => p.exact))
      || tryArtists(full.subset)
      || tryArtists(parts.flatMap((p) => p.subset));
    const artistCandidate = full.exact[0] || parts.flatMap((p) => p.exact)[0] || full.subset[0] || parts.flatMap((p) => p.subset)[0] || null;
    const artistParts = parts.map((p) => ({
      name: p.name,
      candidate: p.exact[0] || p.subset[0] || null,
    }));
    return { ...it, inLibrary: !!match, match, artistCandidate, artistParts };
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

async function deezerCover(artist, album) {
  const q = encodeURIComponent(`${artist} ${album}`);
  const data = await fetchJson(`https://api.deezer.com/search/album?q=${q}&limit=5`, 1500);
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

async function itunesCover(artist, album) {
  const q = encodeURIComponent(`${artist} ${album}`);
  const data = await fetchJson(`https://itunes.apple.com/search?term=${q}&entity=album&media=music&limit=5`, 1500);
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

async function attachCovers(dataFolder, items) {
  const cachePath = `${dataFolder}/covers-v2.json`;
  const cache = (await readJsonSafe(cachePath, null)) || {};
  const now = Date.now();
  const keyOf = (it) => `${norm(it.artist)}|${norm(it.album)}`;
  const deadline = Date.now() + 1500;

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
      let url = await deezerCover(it.artist, it.album).catch(() => null);
      let source = url ? 'deezer' : null;
      if (!url && Date.now() <= deadline) {
        url = await itunesCover(it.artist, it.album).catch(() => null);
        source = url ? 'itunes' : null;
      }
      it.artworkUrl = url || null;
      it.coverSource = source;
      cache[keyOf(it)] = { url: url || null, source, ts: Date.now() };
      changed = true;
    }));
  }
  if (changed) await writeJsonSafe(cachePath, cache);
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

async function getYearLists(year, dataFolder) {
  const cachePath = `${dataFolder}/year-${year}-v3.json`;
  const cache = await readJsonSafe(cachePath, null);
  const now = Date.now();
  if (cache && cache.ts && (now - cache.ts) < 6 * 60 * 60 * 1000 && Array.isArray(cache.items)) {
    return cache.items;
  }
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
  await writeJsonSafe(cachePath, { ts: now, year, source: sourceForYear(year), items });
  return items;
}

function parseExtraList(html, kind) {
  const items = [];
  if (kind === 'slant' || kind === 'numbered') {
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
  } else if (kind === 'kerrang') {
    // Headings like "50. Artist - Album (Label)"
    const re = /<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi;
    let m;
    const byRank = new Map();
    while ((m = re.exec(html))) {
      const t = decodeHtml(m[1]);
      const mm = t.match(/^#?(\d{1,3})[.)]\s*(.+)$/);
      if (!mm) continue;
      const rest = mm[2];
      const dash = rest.indexOf(' - ');
      if (dash === -1) continue;
      const artist = rest.slice(0, dash).trim();
      const album = rest.slice(dash + 3).trim().replace(/\s*\([^)]*\)\s*$/, '').trim();
      const rank = Number(mm[1]);
      if (artist && album && !byRank.has(rank)) byRank.set(rank, { rank, artist, album });
    }
    items.push(...byRank.values());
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

async function getExtraListPage(year, key, dataFolder, settings, force = false) {
  const extra = EXTRA_LISTS[key];
  const url = extra?.urls?.[year];
  if (!extra || !url) return null;
  const cachePath = `${dataFolder}/extra-${key}-${year}.json`;
  const cache = await readJsonSafe(cachePath, null);
  const now = Date.now();
  // Year-end lists are static once published (and freshness is not required):
  // cached copies never expire; refresh only via the manual/scheduled refresh,
  // which calls this with force=true.
  const maxAgeMs = Infinity;
  if (!force && cache && cache.ts && (now - cache.ts) < maxAgeMs && Array.isArray(cache.items) && cache.items.length) {
    return cache;
  }
  const html = await fetchExtraHtml(url, extra, settings, force ? 60000 : 4500);
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = (h1 ? decodeHtml(h1[1]) : '') || `${extra.publication}: Best Albums of ${year}`;
  const items = parseExtraList(html, extra.kind);
  if (!items.length) throw new Error(`Couldn't parse any albums from ${extra.publication} ${year} list`);
  const out = { ts: now, year, slug: `extra-${key}`, url, title, items };
  await writeJsonSafe(cachePath, out);
  return out;
}

async function prefetchExtraLists(year, dataFolder, settings) {
  let ok = 0;
  let failed = 0;
  for (const key of Object.keys(EXTRA_LISTS)) {
    if (!EXTRA_LISTS[key].urls?.[year]) continue;
    try {
      await getExtraListPage(year, key, dataFolder, settings, true);
      ok += 1;
    } catch (e) {
      failed += 1;
      console.log(`Prefetch failed for ${key} ${year}: ${e.message}`);
    }
  }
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

async function getListPage(year, slug, dataFolder) {
  const cachePath = `${dataFolder}/list-${year}-${slug}.json`;
  const cache = await readJsonSafe(cachePath, null);
  const now = Date.now();
  if (cache && cache.ts && (now - cache.ts) < 6 * 60 * 60 * 1000 && Array.isArray(cache.items)) {
    return cache;
  }
  const url = `${BASE}/${year}/${slug}`;
  const html = await fetchText(url);
  const parsed = parseListPage(html);
  const out = { ts: now, year, slug, url, title: parsed.title, items: parsed.items };
  await writeJsonSafe(cachePath, out);
  return out;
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

async function renderYearPage(year, dataFolder, homeYear) {
  const items = await getYearLists(year, dataFolder);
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

async function renderListPage(year, list, dataFolder, userApi) {
  const matched = await matchListItems(userApi, dataFolder, list.items, year);
  const inLib = matched.items.filter((x) => x.inLibrary === true).length;
  const unknown = matched.items.filter((x) => x.inLibrary === null).length;

  // Pre-seed covers for library matches (Cover Art Archive via release-group
  // MBID), then fill the rest from Deezer/iTunes with caching.
  for (const it of matched.items) {
    it.artworkUrl = it.match?.releaseGroupMbid
      ? `https://coverartarchive.org/release-group/${it.match.releaseGroupMbid}/front-250.jpg`
      : null;
    it.coverSource = it.artworkUrl ? 'coverartarchive' : null;
  }
  await attachCovers(dataFolder, matched.items);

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
  const run = async () => {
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
    const parts = [];
    for (const year of [SUPPORTED_YEARS[0], SUPPORTED_YEARS[SUPPORTED_YEARS.length - 1]]) {
      const items = await fetchCategoryItems(sourceForYear(year), year, 1);
      if (!items.length) throw new Error(`No lists found for ${year} on yearendlists.com`);
      parts.push(`${year}: ${items.length} on page 1`);
    }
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
      const artistMbid = found.firstMbid || (await mbSearchArtist(artist, dataFolder));
      if (!artistMbid) throw new Error(`Couldn't resolve an artist MBID for ${artist}`);
      const body = await postRequest({
        albumMbid: found.rg.id,
        albumName: found.rg.title,
        artistMbid,
        artistName: artist,
      });
      return downloadResult(body, found.rg.title);
    },

    async refreshLists({ page, settings, dataFolder }) {
      const fromPage = String(page || '').match(/(\d{4})/);
      const year = fromPage ? Number(fromPage[1]) : normalizeYear(settings?.defaultYear);
      const { ok, failed } = await prefetchExtraLists(year, dataFolder, settings).catch(() => ({ ok: 0, failed: 0 }));
      await clearYearCaches(dataFolder, year, true);
      console.log(`Manual refresh for ${year}: ${ok} extra lists prefetched, ${failed} failed`);
      return { message: `Lists for ${year} refreshed (${ok} extra lists updated${failed ? `, ${failed} failed` : ''})`, refresh: 'page' };
    },
  },

  async scheduled({ settings, dataFolder }) {
    const nowYear = new Date().getFullYear();
    const year = SUPPORTED_YEARS.includes(nowYear) ? nowYear : SUPPORTED_YEARS[0];
    const { ok, failed } = await prefetchExtraLists(year, dataFolder, settings).catch(() => ({ ok: 0, failed: 0 }));
    await clearYearCaches(dataFolder, year, true);
    console.log(`Scheduled refresh for current year ${year}: ${ok} extra lists prefetched, ${failed} failed`);
  },

  async page({ settings, dataFolder, userApi, api, page }) {
    const defaultYear = normalizeYear(settings?.defaultYear);
    const p = String(page || 'home').replace(/^\/+|\/+$/g, '');

    if (p === 'home' || p === '') {
      return await renderYearPage(defaultYear, dataFolder, defaultYear);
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
      return await renderYearPage(year, dataFolder, defaultYear);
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
      const extraList = await getExtraListPage(Number(extraM[1]), extraM[2].toLowerCase(), dataFolder, settings);
      if (!extraList) return null;
      return await renderListPage(Number(extraM[1]), extraList, dataFolder, apiForLibrary);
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
      const list = await getListPage(Number(listM[1]), listM[2], dataFolder);
      return await renderListPage(Number(listM[1]), list, dataFolder, apiForLibrary);
    }

    return null;
  },
};
