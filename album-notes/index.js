// Album Notes: a compact top section on album pages with a link to the
// album's Wikipedia article and the MusicBrainz community rating in stars.
// No article content is fetched — following the link is one click away.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const CACHE_DAYS = 7;
const UA = "AurralAlbumNotes/0.2 (Aurral plugin)";

function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&amp;/g, "&")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchText(url, ms, headers = {}) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json, text/html;q=0.9, */*;q=0.5", ...headers },
    signal: AbortSignal.timeout(ms),
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.text();
}

async function fetchJson(url, ms, headers = {}) {
  return JSON.parse(await fetchText(url, ms, headers));
}

// --- cache -------------------------------------------------------------------

async function loadCache(dataFolder) {
  if (!dataFolder) return {};
  try {
    return JSON.parse(await readFile(path.join(dataFolder, "cache.json"), "utf8"));
  } catch {
    return {};
  }
}

async function saveCache(dataFolder, cache) {
  if (!dataFolder) return;
  try {
    await mkdir(dataFolder, { recursive: true });
    await writeFile(path.join(dataFolder, "cache.json"), JSON.stringify(cache));
  } catch { /* cache is optional */ }
}

const cacheKey = (album) =>
  album.releaseGroupMbid || album.mbid ||
  `${normalize(album.artist)}|${normalize(album.title)}`;

// --- Wikipedia article resolution (title only, no content) ---------------------

async function resolveWiki(album, lang) {
  const host = `${lang === "pl" ? "pl" : "en"}.wikipedia.org`;
  const queries = [
    `"${album.title}" ${album.artist || ""} album`,
    `${album.artist || ""} ${album.title} album`,
    `${album.artist || ""} ${album.title}`,
  ];
  for (const q of queries) {
    const data = await fetchJson(
      `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q.trim())}&srlimit=5&format=json`,
      2000,
    ).catch(() => null);
    const hits = data?.query?.search || [];
    const want = normalize(album.title);
    const scored = hits
      .map((h) => {
        const bare = normalize(h.title).replace(/\(album\)$/, "").trim();
        const score =
          bare === want ? 3 : bare.startsWith(want) ? 2 : bare.includes(want) ? 1 : 0;
        return { title: h.title, score };
      })
      .filter((h) => h.score > 0)
      .sort((a, b) => b.score - a.score);
    if (scored.length)
      return {
        title: scored[0].title,
        url: `https://${host}/wiki/${encodeURIComponent(scored[0].title)}`,
      };
  }
  return {
    title: null,
    url: `https://${host}/wiki/Special:Search?search=${encodeURIComponent(`${album.artist || ""} ${album.title}`.trim())}`,
  };
}

// --- MusicBrainz community rating ----------------------------------------------

// MusicBrainz throttles bursts with 503s; one delayed retry covers most.
async function fetchMbJson(url) {
  try {
    return await fetchJson(url, 2500);
  } catch (e1) {
    await new Promise((r) => setTimeout(r, 700));
    try {
      return await fetchJson(url, 2500);
    } catch (e2) {
      console.log("MusicBrainz fetch failed:", e1.message, "/", e2.message);
      return null;
    }
  }
}

async function fetchMbRating(releaseGroupMbid) {
  if (!releaseGroupMbid) return null;
  const data = await fetchMbJson(
    `https://musicbrainz.org/ws/2/release-group/${encodeURIComponent(releaseGroupMbid)}?inc=ratings%2Burl-rels&fmt=json`,
  );
  const rymUrl = (data?.relations || [])
    .map((rel) => rel?.url?.resource || "")
    .find((u) => /rateyourmusic\.com\/release\//.test(u)) || null;
  const r = data?.rating;
  if (!r || !Number(r.value) || !Number(r["votes-count"])) return null;
  return { value: Number(r.value), votes: Number(r["votes-count"]), source: "MusicBrainz", rymUrl };
}

// --- Rate Your Music link ---------------------------------------------------
// Preferred: the RYM URL editors linked on the MusicBrainz release group
// (above). Fallback: RYM's slug scheme — lowercase, diacritics stripped,
// punctuation removed, spaces to hyphens:
//   https://rateyourmusic.com/release/album/<artist-slug>/<album-slug>/

function rymSlug(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function constructRymUrl(album) {
  const title = String(album?.title || "")
    .replace(/\s*\(.*?\)\s*$/, "")
    .replace(/\s*\[.*?\]\s*$/, "")
    .trim();
  // Main credit only: "A with B" / "A, B" / "A feat. B" -> RYM main artist is A.
  const artist = String(album?.artist || "")
    .split(/\s+(?:with|feat\.?|featuring)\s+/i)[0]
    .split(",")[0]
    .trim();
  const a = rymSlug(artist);
  const t = rymSlug(title);
  if (!a || !t) return null;
  return `https://rateyourmusic.com/release/album/${a}/${t}/`;
}

async function fetchMbReleaseRating(mbid) {
  if (!mbid) return null;
  const data = await fetchMbJson(
    `https://musicbrainz.org/ws/2/release/${encodeURIComponent(mbid)}?inc=ratings&fmt=json`,
  );
  const r = data?.rating;
  if (!r || !Number(r.value) || !Number(r["votes-count"])) return null;
  return { value: Number(r.value), votes: Number(r["votes-count"]), source: "MusicBrainz" };
}

// --- Discogs community rating (needs a user token; only as a fallback) ---------

async function fetchDiscogsRating(album, token) {
  const auth = { Authorization: `Discogs token=${token}` };
  const search = await fetchJson(
    `https://api.discogs.com/database/search?type=release&per_page=5&artist=${encodeURIComponent(album.artist || "")}&release_title=${encodeURIComponent(album.title)}`,
    2500,
    auth,
  ).catch(() => null);
  const results = search?.results || [];
  const want = normalize(album.title);
  const hit =
    results.find((r) => normalize(String(r.title || "").split(" - ").slice(1).join(" - ")) === want) ||
    results.find((r) => normalize(r.title || "").includes(want));
  if (!hit?.id) return null;
  const release = await fetchJson(
    `https://api.discogs.com/releases/${hit.id}`,
    2500,
    auth,
  ).catch(() => null);
  const avg = Number(release?.community?.rating?.average);
  const count = Number(release?.community?.rating?.count);
  if (!avg || !count) return null;
  return { value: Math.round(avg * 100) / 100, votes: count, source: "Discogs" };
}

// --- Wikipedia review scores (fallback only) ------------------------------------

function parseWikiScores(wikitext) {
  const m = String(wikitext || "").match(/\{\{Album ratings([\s\S]*?)\n\}\}/i);
  if (!m) return [];
  const block = m[1];
  const clean = (s) =>
    String(s || "")
      .replace(/<ref\b[^>]*?(?:\/>|>[\s\S]*?<\/ref>)/g, "")
      .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1")
      .replace(/'''?/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const scores = [];
  for (let i = 1; i <= 10; i++) {
    const rev = block.match(new RegExp(`\\|\\s*rev${i}\\s*=\\s*([^\\n]+)`));
    const score = block.match(new RegExp(`\\|\\s*rev${i}score\\s*=\\s*([^\\n]+)`));
    if (!rev || !score) continue;
    let value = clean(score[1]);
    let n5 = null;
    const rating = value.match(/\{\{Rating\|([\d.]+)\|([\d.]+)\}\}/i);
    if (rating) {
      value = `${rating[1]}/${rating[2]}`;
      n5 = (Number(rating[1]) / Number(rating[2])) * 5;
    } else {
      const frac = value.match(/^([\d.]+)\s*\/\s*([\d.]+)$/);
      if (frac) n5 = (Number(frac[1]) / Number(frac[2])) * 5;
    }
    value = clean(value);
    const label = clean(rev[1]);
    if (label && value) scores.push({ label, value, n5 });
  }
  return scores;
}

async function fetchWikiScores(wikiTitle, lang) {
  if (!wikiTitle) return [];
  const host = `${lang === "pl" ? "pl" : "en"}.wikipedia.org`;
  const text = await fetchText(
    `https://${host}/w/api.php?action=parse&page=${encodeURIComponent(wikiTitle)}&prop=wikitext&format=json&formatversion=2`,
    1800,
  ).catch(() => null);
  if (!text) return [];
  try {
    return parseWikiScores(JSON.parse(text)?.parse?.wikitext || "");
  } catch {
    return [];
  }
}

// Five-star rendering on a 0.5 grid, e.g. 4.5 -> "★★★★½☆".
function stars(n5) {
  const r = Math.min(5, Math.max(0, Math.round(Number(n5) * 2) / 2));
  const full = Math.floor(r);
  const half = r - full >= 0.5;
  const empty = 5 - full - (half ? 1 : 0);
  return "★".repeat(full) + (half ? "½" : "") + "☆".repeat(empty);
}

async function gather(album, settings, dataFolder) {
  const lang = settings?.wikiLang === "pl" ? "pl" : "en";
  const key = `${cacheKey(album)}:link2:${lang}`;
  const cache = await loadCache(dataFolder);
  const hit = cache[key];
  const retryable =
    album.releaseGroupMbid || album.mbid || settings?.discogsToken;
  if (
    hit &&
    Date.now() - hit.at < CACHE_DAYS * 86400000 &&
    (hit.rating || hit.wikiScores?.length || !retryable)
  )
    return hit;

  const started = Date.now();
  const [wikiRes, mbRes, dgRes] = await Promise.allSettled([
    resolveWiki(album, lang),
    (async () => {
      const rg = await fetchMbRating(album.releaseGroupMbid);
      return rg || fetchMbReleaseRating(album.mbid);
    })(),
    settings?.discogsToken
      ? fetchDiscogsRating(album, String(settings.discogsToken))
      : Promise.resolve(null),
  ]);
  const wiki = wikiRes.status === "fulfilled" ? wikiRes.value : null;
  const rating =
    (mbRes.status === "fulfilled" ? mbRes.value : null) ||
    (dgRes.status === "fulfilled" ? dgRes.value : null);

  let wikiScores = [];
  if (!rating && wiki?.title && Date.now() - started < 3200)
    wikiScores = await fetchWikiScores(wiki.title, lang).catch(() => []);

  const entry = {
    at: Date.now(),
    wiki,
    rating,
    wikiScores,
    rymUrl: rating?.rymUrl || constructRymUrl(album),
  };
  // Don't cache "no rating anywhere" when a retryable source exists: MB and
  // Discogs both fail transiently, and a cached null would hide the rating
  // for the whole TTL.
  if (rating || wikiScores.length || !retryable) {
    cache[key] = entry;
    const keys = Object.keys(cache);
    if (keys.length > 500)
      for (const k of keys.slice(0, keys.length - 500)) delete cache[k];
    await saveCache(dataFolder, cache);
  }
  return entry;
}

export default {
  async test({ settings }) {
    const probe = { title: "OK Computer", artist: "Radiohead" };
    const wiki = await resolveWiki(probe, settings?.wikiLang || "en").catch(() => null);
    return {
      message: `Wikipedia: ${wiki ? `found "${wiki.title}" (${wiki.url})` : "no article found"}`,
    };
  },

  sections: {
    async album({ settings, dataFolder, album }) {
      if (!album?.title) return null;
      const gathered = await gather(album, settings, dataFolder).catch(() => ({}));
      const { wiki, rating, wikiScores } = gathered;
      const rymUrl = gathered.rymUrl || constructRymUrl(album);
      if (!wiki?.url && !rating?.value && !wikiScores?.length) return null;

      const items = [];
      if (rating?.value)
        items.push({
          id: "rating",
          label: rating.source || "Rating",
          value: `${stars(rating.value)} ${rating.value}/5 (${rating.votes} votes)`,
        });
      else if (wikiScores?.length)
        for (const s of wikiScores.slice(0, 8))
          items.push({
            label: s.label,
            value: Number.isFinite(s.n5) ? `${stars(s.n5)} ${s.value}` : s.value,
          });
      else if (wiki?.title)
        items.push({ id: "wikipedia", label: "Wikipedia", value: wiki.title });

      return {
        sections: [
          {
            type: "text",
            id: "album-notes-top",
            ...(wiki?.url
              ? {
                  more: {
                    label: "Read on Wikipedia",
                    destination: { type: "url", url: wiki.url },
                  },
                }
              : {}),
            items,
          },
          ...(rymUrl
            ? [
                {
                  type: "links",
                  id: "album-notes-rym",
                  title: "Rate Your Music",
                  items: [
                    {
                      id: "rym",
                      title: "Check on RYM",
                      detail: `${album.artist || ""} — ${album.title}`,
                      destination: { type: "url", url: rymUrl },
                    },
                  ],
                },
              ]
            : []),
        ],
      };
    },
  },
};
