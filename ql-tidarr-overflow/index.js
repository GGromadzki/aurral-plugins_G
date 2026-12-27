// QL → Tidarr Overflow.
//
// Qobuz Librarian processes downloads strictly one at a time. When its queue
// grows past a threshold, the newest pending album jobs are moved to Tidarr
// (Tidal) so both download in parallel. Tidarr is configured to file into
// the same library folder with the same naming scheme as QL, so Aurral sees
// no difference. Albums with no exact Tidal match stay in QL (the fallback).
//
// Flow per overflow job: find the album on Tidal via Tidarr's own Lidarr
// indexer search (uses Tidarr's Tidal token), submit it to Tidarr's queue,
// and only then cancel the QL job. Anything that fails along the way leaves
// the job untouched in QL.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const MAX_PER_RUN = 10;
const STATE_FILE = 'overflow-state.json';
const TRACKING_TIMEOUT_MS = 6 * 60 * 60 * 1000;

function baseOf(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

// Same session-pair handling as the Qobuz Librarian plugin: accept a bare
// token or a full "ql_session_<port>=..." pair.
function sessionPair(cookie, url) {
  const raw = String(cookie || '').trim();
  if (!raw) return '';
  if (!raw.includes('=')) {
    let port = '8666';
    try { port = new URL(url).port || port; } catch { /* keep default */ }
    return `ql_session_${port}=${raw}`;
  }
  const pairs = raw.split(/;\s*/).map((p) => p.trim()).filter(Boolean);
  const hit = pairs.find((p) => /^ql_session(_\d+)?=/.test(p));
  return hit || pairs[0] || '';
}

function setCookies(response) {
  if (typeof response.headers.getSetCookie === 'function')
    return response.headers.getSetCookie();
  const one = response.headers.get('set-cookie');
  return one ? [one] : [];
}

function cookieValue(cookies, name) {
  for (const c of cookies) {
    const m = c.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
    if (m) return m[1];
  }
  return '';
}

function csrfCookieName(qlUrl) {
  try {
    const port = new URL(qlUrl).port;
    return port ? `ql_csrf_${port}` : 'ql_csrf';
  } catch {
    return 'ql_csrf';
  }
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

function xmlUnescape(s) {
  return String(s || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function readOptions(settings = {}) {
  const qlUrl = baseOf(settings.qlUrl);
  const tidarrUrl = baseOf(settings.tidarrUrl);
  if (!qlUrl) throw new Error('QL URL is not set');
  if (!tidarrUrl) throw new Error('Tidarr URL is not set');
  const threshold = Number(settings.threshold);
  return {
    qlUrl,
    tidarrUrl,
    qlCookie: String(settings.qlCookie || '').trim(),
    tidarrApiKey: String(settings.tidarrApiKey || '').trim(),
    threshold: Number.isFinite(threshold) && threshold >= 1 ? Math.floor(threshold) : 10,
    dryRun: settings.dryRun === true,
  };
}

async function qlFetch(opts, pathname, { method = 'GET', form } = {}) {
  const url = `${opts.qlUrl}${pathname}`;
  const headers = {};
  const pair = sessionPair(opts.qlCookie, url);
  if (pair) headers.Cookie = pair;
  let body;
  if (form) {
    body = new URLSearchParams(form);
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  return fetch(url, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(30_000) });
}

// QL POSTs need the double-submit CSRF token (ql_csrf cookie echoed back).
async function qlCsrfToken(opts) {
  const res = await qlFetch(opts, '/queue');
  const cookies = setCookies(res);
  const fromCookie = cookieValue(cookies, csrfCookieName(opts.qlUrl)) || cookieValue(cookies, 'ql_csrf');
  if (fromCookie) return fromCookie;
  const html = await res.text().catch(() => '');
  const meta = html.match(/<meta name="csrf-token" content="([^"]+)"/);
  if (meta) return meta[1];
  throw new Error('QL CSRF cookie not received — the QL session cookie is missing or expired');
}

async function qlPostForm(opts, pathname, form) {
  const token = await qlCsrfToken(opts);
  const pair = sessionPair(opts.qlCookie, `${opts.qlUrl}${pathname}`);
  const headers = {
    'Content-Type': 'application/x-www-form-urlencoded',
    'X-CSRF-Token': token,
  };
  if (pair) headers.Cookie = `${pair}; ${csrfCookieName(opts.qlUrl)}=${token}`;
  return fetch(`${opts.qlUrl}${pathname}`, {
    method: 'POST',
    headers,
    body: new URLSearchParams({ ...form, _csrf_token: token }),
    redirect: 'manual',
    signal: AbortSignal.timeout(30_000),
  });
}

function tidarrHeaders(opts, extra = {}) {
  const headers = { ...extra };
  if (opts.tidarrApiKey) headers['x-api-key'] = opts.tidarrApiKey;
  return headers;
}

// Parse Tidarr's Newznab search XML into deduped album candidates.
function parseTidarrItems(xml) {
  const out = [];
  const seen = new Set();
  for (const block of String(xml || '').matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = block[1];
    const enc = item.match(/<enclosure[^>]*url="([^"]*)"/);
    const idM = enc?.[1]?.match(/\/download\/(\d+)\//);
    if (!idM) continue;
    const id = idM[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const attr = (name) => {
      const m = item.match(new RegExp(`<newznab:attr name="${name}" value="([^"]*)"`));
      return m ? xmlUnescape(m[1]) : '';
    };
    out.push({
      id,
      artist: attr('artist'),
      album: attr('album'),
      year: attr('year'),
      tracks: attr('tracks'),
      type: attr('type'),
    });
  }
  return out;
}

async function findTidalAlbum(opts, artist, title) {
  const q = encodeURIComponent(`${artist} ${title}`.trim());
  const res = await fetch(`${opts.tidarrUrl}/api/lidarr?t=search&q=${q}`, {
    headers: tidarrHeaders(opts),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Tidarr search answered ${res.status}`);
  const xml = await res.text();
  const candidates = parseTidarrItems(xml).filter((c) => {
    const t = String(c.type || '').toUpperCase();
    return !t || t === 'ALBUM' || t === 'EP';
  });
  const wantArtist = norm(artist);
  const wantAlbum = norm(title);
  const exact = candidates.find((c) => norm(c.artist) === wantArtist && norm(c.album) === wantAlbum);
  return { match: exact || null, candidates: candidates.length };
}

async function submitToTidarr(opts, tidal) {
  const res = await fetch(`${opts.tidarrUrl}/api/save`, {
    method: 'POST',
    headers: tidarrHeaders(opts, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      item: {
        id: String(tidal.id),
        artist: tidal.artist,
        title: tidal.album,
        type: 'album',
        status: 'queue_download',
        quality: 'high',
        url: `https://www.tidal.com/album/${tidal.id}`,
        source: 'ql-overflow',
      },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Tidarr accepted nothing (HTTP ${res.status})`);
  return true;
}

async function tidarrQueueList(opts) {
  const res = await fetch(`${opts.tidarrUrl}/api/queue/list?limit=200`, {
    headers: tidarrHeaders(opts),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Tidarr queue answered ${res.status}`);
  const body = await res.json().catch(() => ({}));
  return Array.isArray(body?.queue) ? body.queue : [];
}

async function qlQueueCount(opts) {
  const res = await qlFetch(opts, '/api/queue/count');
  if (!res.ok) throw new Error(`QL queue count answered ${res.status}`);
  const body = await res.json().catch(() => ({}));
  return Number(body?.count || 0);
}

async function cancelQlJob(opts, jobId) {
  const res = await qlPostForm(opts, `/jobs/${jobId}/cancel`, { return_to: '' });
  const location = res.headers.get('location') || '';
  if (location.includes('error=')) throw new Error(`QL cancel redirected with an error (${location})`);
  return res.status === 303 || res.status === 200;
}

function createdTs(job) {
  const v = job?.created_at;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n < 1e12 ? n * 1000 : n;
  const d = Date.parse(String(v || ''));
  return Number.isNaN(d) ? 0 : d;
}

export default {
  async test({ settings }) {
    const opts = readOptions(settings);
    const countRes = await qlFetch(opts, '/api/queue/count');
    if (!countRes.ok) throw new Error(`QL queue count answered ${countRes.status} — check the QL session cookie`);
    const count = await countRes.json().catch(() => ({}));
    const capsRes = await fetch(`${opts.tidarrUrl}/api/lidarr?t=caps`, {
      headers: tidarrHeaders(opts),
      signal: AbortSignal.timeout(15_000),
    });
    if (!capsRes.ok) throw new Error(`Tidarr answered ${capsRes.status} on caps — check the Tidarr URL/API key`);
    return {
      message: `QL queue: ${count.count ?? '?'} active (threshold ${opts.threshold}); Tidarr reachable${opts.dryRun ? ' (dry run on)' : ''}`,
    };
  },

  // At-add routing (used when this plugin sits before Qobuz Librarian in
  // source priority): QL queue at or below the threshold passes through to
  // QL; above it, offer the Tidarr match instead. No Tidarr match means no
  // result here, so Aurral falls through to the next source.
  downloadSource: {
    async searchAlbum({ settings, album }) {
      const opts = readOptions(settings);
      const active = await qlQueueCount(opts).catch(() => 0);
      if (active <= opts.threshold) return [];
      const artist = String(album?.artist || album?.artistName || '');
      const title = String(album?.title || album?.name || '');
      if (!artist || !title) return [];
      const { match } = await findTidalAlbum(opts, artist, title).catch(() => ({ match: null }));
      if (!match) return [];
      return [{
        id: `tidal:${match.id}`,
        title: match.album,
        artist: match.artist,
        ...(match.year ? { year: Number(match.year) } : {}),
        ...(match.tracks ? { trackCount: Number(match.tracks) } : {}),
      }];
    },

    async downloadAlbum({ settings, result }) {
      const opts = readOptions(settings);
      if (opts.dryRun) throw new Error('QL→Tidarr Overflow is in dry-run mode');
      const tidalId = String(result?.id || '').replace(/^tidal:/, '');
      if (!tidalId) throw new Error('Overflow download needs a Tidarr album id');
      const tidal = {
        id: tidalId,
        artist: String(result.artist || ''),
        album: String(result.title || ''),
        tracks: String(result.trackCount || ''),
      };
      await submitToTidarr(opts, tidal);
      return { pending: `${tidalId}@${tidal.tracks}` };
    },

    async status({ settings, id }) {
      const opts = readOptions(settings);
      const [tidalId, trackCountRaw] = String(id || '').split('@');
      if (!tidalId) throw new Error('Overflow pending id is empty');
      const queue = await tidarrQueueList(opts);
      const item = queue.find((i) => String(i.id) === tidalId);
      if (!item) throw new Error('Tidarr no longer knows this download (its queue was cleared?)');
      if (item.status === 'finished')
        return { done: true, filed: Number(trackCountRaw) || Number(item.tracks || item.numberOfTracks) || 1 };
      if (item.status === 'error') throw new Error(`Tidarr download failed for album ${tidalId}`);
      return { done: false };
    },

    async discard({ settings, id }) {
      const opts = readOptions(settings);
      const tidalId = String(id || '').split('@')[0];
      if (!tidalId || opts.dryRun) return;
      try {
        await fetch(`${opts.tidarrUrl}/api/remove`, {
          method: 'DELETE',
          headers: tidarrHeaders(opts, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ id: tidalId }),
          signal: AbortSignal.timeout(15_000),
        });
      } catch { /* best effort */ }
    },
  },

  async scheduled({ settings, dataFolder }) {
    const opts = readOptions(settings);

    // Reconcile jobs submitted to Tidarr by earlier runs: cancel the QL job
    // only once Tidarr has finished. A Tidarr failure leaves the QL job
    // queued as the fallback, so an album is never lost from both queues.
    let tracked = [];
    try {
      const parsed = JSON.parse(await readFile(path.join(dataFolder, STATE_FILE), 'utf8'));
      if (Array.isArray(parsed)) tracked = parsed;
    } catch { /* no state yet */ }
    if (!opts.dryRun && tracked.length) {
      const queue = await tidarrQueueList(opts).catch(() => null);
      if (queue) {
        const keep = [];
        for (const entry of tracked) {
          const label = `${entry.artist || '?'} — ${entry.title || '?'}`;
          const item = queue.find((i) => String(i.id) === String(entry.tidalId));
          if (item?.status === 'error') {
            console.log(`Overflow: Tidarr failed ${label}; QL job ${entry.qlJobId} stays queued (fallback).`);
          } else if (!item) {
            console.log(`Overflow: Tidarr no longer lists ${label}; QL job ${entry.qlJobId} left untouched.`);
          } else if (item.status === 'finished') {
            try {
              const st = await qlFetch(opts, `/api/jobs/${encodeURIComponent(entry.qlJobId)}/status`);
              const job = st.ok ? await st.json().catch(() => ({})) : {};
              if (job.status === 'done') {
                console.log(`Overflow: Tidarr finished ${label} and QL already downloaded it too; dropping tracking.`);
              } else {
                await cancelQlJob(opts, entry.qlJobId);
                console.log(`Overflow: Tidarr finished ${label}; QL job ${entry.qlJobId} canceled.`);
              }
            } catch (e) {
              console.log(`Overflow: Tidarr finished ${label}, but QL cancel failed (${e.message}); the QL copy may duplicate.`);
            }
          } else if (Date.now() - (entry.submittedAt || 0) > TRACKING_TIMEOUT_MS) {
            console.log(`Overflow: Tidarr still busy with ${label} after 6h; giving up tracking, QL job left queued.`);
          } else {
            keep.push(entry);
          }
        }
        tracked = keep;
        await writeFile(path.join(dataFolder, STATE_FILE), JSON.stringify(tracked)).catch(() => {});
      }
    }

    const countRes = await qlFetch(opts, '/api/queue/count');
    if (!countRes.ok) throw new Error(`QL queue count answered ${countRes.status}`);
    const { count } = await countRes.json().catch(() => ({}));
    const active = Number(count || 0);
    if (!active || active <= opts.threshold) return;

    const listRes = await qlFetch(opts, '/api/jobs?status=pending&limit=100');
    if (!listRes.ok) throw new Error(`QL pending jobs answered ${listRes.status}`);
    const listed = await listRes.json().catch(() => ({}));
    const trackedIds = new Set(tracked.map((e) => e.qlJobId));
    const pending = (Array.isArray(listed?.jobs) ? listed.jobs : [])
      .filter((j) => j && j.id && (!j.kind || j.kind === 'download') && !trackedIds.has(j.id))
      .sort((a, b) => createdTs(a) - createdTs(b));
    const excess = active - opts.threshold;
    const overflow = pending.slice(Math.max(0, pending.length - excess)).slice(-MAX_PER_RUN);
    if (!overflow.length) return;
    console.log(`QL queue ${active} > threshold ${opts.threshold}: ${overflow.length} job(s) to overflow to Tidarr${opts.dryRun ? ' (dry run)' : ''}.`);

    for (const job of overflow) {
      const label = `${job.artist || '?'} — ${job.title || '?'}`;
      let found;
      try {
        found = await findTidalAlbum(opts, String(job.artist || ''), String(job.title || ''));
      } catch (e) {
        console.log(`Overflow: Tidal search failed for ${label} (${e.message}); stays in QL.`);
        continue;
      }
      if (!found.match) {
        console.log(`Overflow: no exact Tidal match for ${label} (${found.candidates} candidate(s)); stays in QL.`);
        continue;
      }
      if (opts.dryRun) {
        console.log(`Overflow (dry run): would move ${label} to Tidarr album ${found.match.id}; QL job canceled after Tidarr finishes.`);
        continue;
      }
      try {
        await submitToTidarr(opts, found.match);
      } catch (e) {
        console.log(`Overflow: Tidarr refused ${label} (${e.message}); stays in QL.`);
        continue;
      }
      tracked.push({
        qlJobId: job.id,
        tidalId: String(found.match.id),
        artist: String(job.artist || found.match.artist || ''),
        title: String(job.title || found.match.album || ''),
        submittedAt: Date.now(),
      });
      console.log(`Overflow: submitted ${label} to Tidarr (album ${found.match.id}); QL job ${job.id} will be canceled when Tidarr finishes.`);
    }
    if (!opts.dryRun) await writeFile(path.join(dataFolder, STATE_FILE), JSON.stringify(tracked)).catch(() => {});
  },
};
