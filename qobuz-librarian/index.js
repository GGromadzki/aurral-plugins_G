// Qobuz Librarian download source for Aurral (album-only, self-filing).
//
// QL's public API is read-only (job state), so downloads are queued through
// the web UI's own POST /download endpoint, which respects QL's run lock,
// duplicate guards and persistent queue. The pending id carries the QL job
// id; status polls GET /api/jobs/{id}/status and reports how many tracks
// QL's beets import filed into the library.

import { readdir } from "node:fs/promises";
import path from "node:path";

const TERMINAL_HINT =
  "Qobuz Librarian is in CLI/terminal mode, where web downloads are paused. " +
  "Switch it back to web mode (QL Settings → Mode → Resume web app).";

function base(settings) {
  return String(settings?.url || "").trim().replace(/\/+$/, "");
}

function sessionPair(settings, url) {
  const raw = String(settings?.sessionCookie || "").trim();
  if (!raw) return "";
  if (!raw.includes("=")) {
    let port = "8666";
    try { port = new URL(url).port || port; } catch { /* keep default */ }
    return `ql_session_${port}=${raw}`;
  }
  const pairs = raw.split(/;\s*/).map((p) => p.trim()).filter(Boolean);
  const hit = pairs.find((p) => /^ql_session(_\d+)?=/.test(p));
  return hit || pairs[0] || "";
}

function setCookies(response) {
  if (typeof response.headers.getSetCookie === "function")
    return response.headers.getSetCookie();
  const one = response.headers.get("set-cookie");
  return one ? [one] : [];
}

function cookieValue(cookies, name) {
  for (const c of cookies) {
    const m = c.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
    if (m) return m[1];
  }
  return "";
}

async function ql(pathname, settings, { method = "GET", form, json } = {}) {
  const url = `${base(settings)}${pathname}`;
  const headers = {};
  const pair = sessionPair(settings, url);
  if (pair) headers.Cookie = pair;
  let body;
  if (form) {
    body = new URLSearchParams(form);
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  } else if (json) {
    body = JSON.stringify(json);
    headers["Content-Type"] = "application/json";
  }
  return fetch(url, {
    method,
    headers,
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(50_000),
  });
}

// POSTs in QL need the session cookie plus the double-submit CSRF token
// (ql_csrf_<port> cookie, echoed as X-CSRF-Token; pages also carry it in a
// csrf-token meta tag). Fetch a page to obtain it.
function csrfCookieName(settings) {
  try {
    const port = new URL(base(settings)).port;
    return port ? `ql_csrf_${port}` : "ql_csrf";
  } catch {
    return "ql_csrf";
  }
}

async function csrfToken(settings) {
  const res = await ql("/queue", settings);
  const cookies = setCookies(res);
  const fromCookie =
    cookieValue(cookies, csrfCookieName(settings)) ||
    cookieValue(cookies, "ql_csrf");
  if (fromCookie) return fromCookie;
  const html = await res.text().catch(() => "");
  const meta = html.match(/<meta name="csrf-token" content="([^"]+)"/);
  if (meta) return meta[1];
  const m = html.match(/name="_csrf_token"\s+value="([^"]+)"/);
  if (m) return m[1];
  throw new Error(
    "Qobuz Librarian CSRF cookie not received — the QL session cookie is missing or expired",
  );
}

async function postForm(settings, pathname, form, extraHeaders = {}) {
  const token = await csrfToken(settings);
  const pair = sessionPair(settings, `${base(settings)}${pathname}`);
  const headers = {
    "Content-Type": "application/x-www-form-urlencoded",
    "X-CSRF-Token": token,
    ...extraHeaders,
  };
  if (pair) headers.Cookie = `${pair}; ${csrfCookieName(settings)}=${token}`;
  return fetch(`${base(settings)}${pathname}`, {
    method: "POST",
    headers,
    body: new URLSearchParams({ ...form, _csrf_token: token }),
    redirect: "manual",
    signal: AbortSignal.timeout(50_000),
  });
}

async function readyCheck(settings) {
  const res = await fetch(`${base(settings)}/readyz`, {
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res?.ok) return null;
  return res.json().catch(() => null);
}

async function requireWebMode(settings) {
  const ready = await readyCheck(settings);
  if (Array.isArray(ready?.checks) && ready.checks.includes("terminal_mode"))
    throw new Error(TERMINAL_HINT);
}

// --- QL search page (server-rendered HTML) ---------------------------------

function decodeEntities(text) {
  return String(text || "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function stripTags(html) {
  return decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`${name}="([^"]*)"`));
  return m ? decodeEntities(m[1]) : "";
}

// One entry per rendered album row that carries a download form (owned-and-
// complete editions have none, matching QL's own refusal to re-download).
function parseSearchHtml(html) {
  const out = [];
  const blocks = html.split(/data-search-item(?=[\s>])/).slice(1);
  for (const block of blocks) {
    const form = block.match(/<form[^>]*data-search-download-form[^>]*>/);
    if (!form) continue;
    const head = block.slice(0, 900);
    const key = head.match(/data-search-key="album-([^"]+)"/);
    const hidden = block.match(/name="album_id"\s+value="([^"]+)"/);
    const id = key?.[1] || hidden?.[1] || "";
    if (!id) continue;
    const artist = attr(form[0], "data-search-artist");
    let title = "";
    const t = block.match(/<p class="ql-table-title">([\s\S]*?)<\/p>/);
    const st = block.match(/<p class="ql-subtitle">([\s\S]*?)(?:<\/p>|<span class="ql-subver">)/);
    if (t) title = stripTags(t[1]);
    else if (st) title = stripTags(st[1]);
    if (!title) title = attr(form[0], "data-search-title");
    const yearM = block.match(/ql-table-mono[^>]*>\s*(\d{4})\s*</);
    const tracksM = block.match(/aria-label="(\d+) tracks? on /);
    out.push({
      id,
      title,
      artist,
      year: yearM ? Number(yearM[1]) : null,
      trackCount: tracksM ? Number(tracksM[1]) : null,
    });
  }
  const seen = new Set();
  return out.filter((e) => e.title && !seen.has(e.id) && seen.add(e.id));
}

async function searchPage(settings, form) {
  // QL's /search is an htmx endpoint: without HX-Request it just redirects
  // to "/" instead of rendering results.
  const res = await postForm(
    settings, "/search",
    {
      q: "", kind: "album", artist_id: "", artist_name: "", album_id: "",
      back_kind: "", back_q: "", back_album_id: "", back_track_q: "",
      ...form,
    },
    { "HX-Request": "true" },
  );
  const location = res.headers.get("location") || "";
  if (res.status === 401 || location.startsWith("/login"))
    throw new Error("Qobuz Librarian rejected the session cookie — sign in to QL again and update the cookie in this plugin's settings");
  if (res.status >= 300 && res.status < 400)
    throw new Error(`Qobuz Librarian search redirected to ${location || res.status}`);
  const html = await res.text();
  if (!res.ok) throw new Error(`Qobuz Librarian search answered ${res.status}`);
  return html;
}

function normalize(text) {
  return String(text || "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ").trim();
}

// Fallback when QL reports no filed count: count audio files in the album
// folder inside the mounted QL music dir. (The guard above keeps this
// plugin out of an overloaded QL queue in the first place.)
async function countFiledFiles(settings, artist, title) {
  const root = String(settings?.musicDir || "/ql-music").trim();
  if (!root || !title) return 0;
  const exts = new Set([".flac", ".mp3", ".m4a", ".ogg", ".opus", ".wav"]);
  let best = 0;
  const walk = async (dir, depth) => {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); }
    catch { return; }
    let here = 0;
    for (const e of entries) {
      if (e.isFile() && exts.has(path.extname(e.name).toLowerCase())) here++;
      else if (e.isDirectory() && depth > 0) {
        // Album folders may carry a "[year] " prefix (final library scheme).
        const cleanName = e.name.replace(/^\[\d{4}\]\s*/, "");
        const nameHit = normalize(cleanName).startsWith(normalize(title));
        const child = await walk(path.join(dir, e.name), depth - 1);
        if (nameHit) best = Math.max(best, child);
      }
    }
    return here;
  };
  await walk(root, 3);
  return best;
}

export default {
  async test({ settings }) {
    if (!base(settings)) throw new Error("QL URL is not set");
    await requireWebMode(settings);
    const res = await ql("/api/queue/count", settings);
    if (res.status === 401)
      throw new Error("Qobuz Librarian rejected the session cookie — paste a current ql_session cookie into this plugin's settings");
    if (!res.ok) throw new Error(`Qobuz Librarian answered ${res.status} on /api/queue/count`);
    const body = await res.json().catch(() => ({}));
    return {
      message: `Connected to Qobuz Librarian${body.running ? " (a job is running)" : " (idle)"}`,
    };
  },

  downloadSource: {
    async searchAlbum({ settings, album, input }) {
      await requireWebMode(settings);
      let html;
      const wantedId = input
        ? String(input).match(/\/album\/([A-Za-z0-9]+)/)?.[1] ||
          String(input).match(/^[A-Za-z0-9]{6,}$/)?.[0] ||
          ""
        : "";
      if (input) {
        if (!wantedId)
          throw new Error("No Qobuz album id found in the pasted text — paste an open.qobuz.com album URL");
        html = await searchPage(settings, { album_id: wantedId });
      } else {
        const artist = album?.artist || album?.artistName || "";
        const title = album?.title || album?.name || "";
        if (!title) return [];
        html = await searchPage(settings, { q: `${artist} ${title}`.trim() });
      }
      let found = parseSearchHtml(html);
      if (wantedId) found = found.filter((e) => e.id === wantedId);
      const byTitle = (e) =>
        normalize(e.title) === normalize(album?.title) ||
        normalize(e.title) === normalize(album?.groupTitle);
      found.sort((a, b) => Number(byTitle(b)) - Number(byTitle(a)));
      return found.slice(0, 50).map((e) => ({
        id: e.id,
        title: e.title,
        artist: e.artist,
        ...(e.year ? { year: e.year } : {}),
        ...(e.trackCount ? { trackCount: e.trackCount } : {}),
      }));
    },

    async downloadAlbum({ settings, result, album }) {
      if (!result?.id) throw new Error("QL download needs a Qobuz album id");
      await requireWebMode(settings);
      // Queue guard: past the threshold, refuse so Aurral falls through to
      // the next source instead of piling more work into QL.
      const thresholdRaw = Number(settings?.queueThreshold);
      const threshold = Number.isFinite(thresholdRaw) && thresholdRaw >= 1 ? Math.floor(thresholdRaw) : 15;
      const countRes = await ql("/api/queue/count", settings).catch(() => null);
      if (countRes?.ok) {
        const body = await countRes.json().catch(() => ({}));
        const active = Number(body.count || 0);
        if (active > threshold)
          throw new Error(`QL queue is full (${active} active, limit ${threshold}) — falling back to the next source`);
      }
      const res = await postForm(settings, "/download", { album_id: result.id });
      const location = res.headers.get("location") || "";
      const body = location ? "" : await res.text().catch(() => "");
      const jobId =
        location.match(/\/jobs\/([^/?#]+)/)?.[1] ||
        body.match(/\/jobs\/([^/?#"&< ]+)/)?.[1] ||
        "";
      if (!jobId)
        throw new Error(
          `Qobuz Librarian refused the download (HTTP ${res.status} ${location}) — the edition may already be in the QL library, or QL is busy or paused`,
        );
      const artist = result.artist || album?.artist || "";
      const title = result.title || album?.title || "";
      const who = encodeURIComponent(`${artist}\u0001${title}`).slice(0, 200);
      return {
        pending: `${jobId}@${result.id}@${result.trackCount || ""}@${Date.now()}@${who}`,
      };
    },

    async status({ settings, id }) {
      const [jobId, , trackCountRaw, , who] = String(id || "").split("@");
      if (!jobId) throw new Error("QL pending id is empty");
      const res = await ql(`/api/jobs/${encodeURIComponent(jobId)}/status`, settings);
      if (res.status === 401)
        throw new Error("Qobuz Librarian rejected the session cookie — update it in this plugin's settings");
      if (res.status === 404)
        throw new Error("Qobuz Librarian no longer knows this job (QL data was reset?)");
      if (!res.ok) throw new Error(`Qobuz Librarian answered ${res.status} on job status`);
      const job = await res.json().catch(() => ({}));
      if (job.status === "done") {
        let filed = Number(trackCountRaw) - Number(job.tracks_missing || 0);
        if (!(filed >= 1)) {
          let artist = "", title = "";
          try { [artist, title] = decodeURIComponent(who || "").split("\u0001"); } catch { /* ignore */ }
          filed = await countFiledFiles(settings, artist, title);
        }
        if (!(filed >= 1))
          throw new Error(
            `Qobuz Librarian finished "${job.title || "the album"}" but filed no tracks${job.summary ? `: ${job.summary}` : ""}`,
          );
        return { done: true, filed };
      }
      if (job.status === "failed" || job.status === "canceled")
        throw new Error(
          `Qobuz Librarian download failed: ${job.error || job.summary || job.status}`,
        );
      return { done: false };
    },

    async discard({ settings, id }) {
      const jobId = String(id || "").split("@")[0];
      if (!jobId) return;
      try {
        await postForm(settings, `/jobs/${encodeURIComponent(jobId)}/cancel`, {});
      } catch { /* best effort: QL keeps its queue either way */ }
    },
  },
};
