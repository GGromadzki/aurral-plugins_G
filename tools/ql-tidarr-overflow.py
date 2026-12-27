#!/usr/bin/env python3
"""QL -> Tidarr overflow watcher (host side).

When Qobuz Librarian has more active download jobs than THRESHOLD, move the
newest pending ones to Tidarr (Tidal) so both download in parallel. A QL job
is canceled only after Tidarr reports the album finished; a Tidarr failure
leaves the QL job queued as the fallback. Albums with no exact Tidal match
stay in QL.

Shares its tracking state file with the Aurral plugin of the same name.
Runs via systemd timer every minute; secrets (QL session cookie, Tidarr API
key) are fetched at runtime and never logged.
"""
import fcntl
import json
import os
import re
import sqlite3
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import unicodedata
import urllib.request

QL_URL = 'http://192.168.100.14:8666'
TIDARR_URL = 'http://192.168.100.14:8484'
AURRAL_URL = 'http://192.168.100.14:3001'
AURRAL_DB = '/home/nucgrzegorz/Docker/Aurral/config/aurral.db'
TIDARR_KEY_FILE = '/home/nucgrzegorz/Docker/Tidarr/.tidarr-api-key'
STATE_FILE = '/home/nucgrzegorz/Docker/Aurral/config/plugin-data/ql-tidarr-overflow/overflow-state.json'
THRESHOLD = 10
MAX_PER_RUN = 10
TRACKING_TIMEOUT_MS = 6 * 60 * 60 * 1000
UA = {'User-Agent': 'ql-tidarr-overflow/1.0'}


def log(*args):
    print(*args, flush=True)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def http(url, headers=None, data=None, timeout=30, follow=True):
    req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})},
                                 method='POST' if data is not None else 'GET')
    opener = urllib.request.build_opener() if follow else urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(req, timeout=timeout) as r:
            return r.status, r.headers, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read().decode('utf-8', 'replace')


def norm(s):
    s = str(s or '').lower()
    s = ''.join(c if ord(c) < 0x300 or ord(c) > 0x36f else '' for c in unicodedata.normalize('NFKD', s))
    s = s.replace('&', ' and ')
    s = re.sub(r"['’`]", '', s)
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def xml_unescape(s):
    return (s.replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"')
             .replace('&apos;', "'").replace('&amp;', '&'))


def get_ql_cookie():
    con = sqlite3.connect(f'file:{AURRAL_DB}?mode=ro', uri=True)
    tok = con.execute('SELECT token FROM sessions ORDER BY created_at DESC LIMIT 1').fetchone()[0]
    st, _, body = http(f'{AURRAL_URL}/api/plugins', {'Authorization': f'Bearer {tok}'})
    if st != 200:
        raise RuntimeError(f'Aurral plugins answered {st}')
    for p in json.loads(body).get('plugins', []):
        if p.get('id') == 'qobuz-librarian':
            raw = str((p.get('settings') or {}).get('sessionCookie') or '').strip()
            if not raw:
                break
            if '=' not in raw:
                return f'ql_session_8666={raw}'
            for part in raw.split(';'):
                part = part.strip()
                if part.startswith('ql_session'):
                    return part
            return raw.split(';')[0].strip()
    raise RuntimeError('QL cookie not found in Aurral plugin settings')


def ql_jobs():
    code = ("import sqlite3,json; c=sqlite3.connect('file:/data/jobs.db?mode=ro',uri=True); "
            "print(json.dumps(c.execute(\"SELECT id,artist,title,status,created_at FROM jobs "
            "WHERE status IN ('pending','running')\").fetchall()))")
    out = subprocess.check_output(['docker', 'exec', 'qobuz-librarian', 'python3', '-c', code],
                                  text=True, timeout=60)
    return [tuple(r) for r in json.loads(out.strip().splitlines()[-1])]


def tidarr_queue(key):
    st, _, body = http(f'{TIDARR_URL}/api/queue/list?limit=200', {'x-api-key': key})
    if st != 200:
        raise RuntimeError(f'Tidarr queue answered {st}')
    return json.loads(body).get('queue') or []


def parse_tidarr_items(xml):
    out, seen = [], set()
    for block in re.findall(r'<item>([\s\S]*?)</item>', xml or ''):
        enc = re.search(r'<enclosure[^>]*url="([^"]*)"', block)
        idm = re.search(r'/download/(\d+)/', enc.group(1)) if enc else None
        if not idm or idm.group(1) in seen:
            continue
        seen.add(idm.group(1))

        def attr(name):
            m = re.search(rf'<newznab:attr name="{name}" value="([^"]*)"', block)
            return xml_unescape(m.group(1)) if m else ''
        out.append({'id': idm.group(1), 'artist': attr('artist'), 'album': attr('album'),
                    'year': attr('year'), 'tracks': attr('tracks'), 'type': attr('type')})
    return out


def find_tidal(key, artist, title):
    q = urllib.parse.quote(f'{artist} {title}'.strip())
    st, _, body = http(f'{TIDARR_URL}/api/lidarr?t=search&q={q}', {'x-api-key': key})
    if st != 200:
        raise RuntimeError(f'Tidarr search answered {st}')
    want_a, want_t = norm(artist), norm(title)
    for c in parse_tidarr_items(body):
        if (c['type'] or '').upper() in ('', 'ALBUM', 'EP') and norm(c['artist']) == want_a and norm(c['album']) == want_t:
            return c
    return None


def submit_tidarr(key, tidal):
    payload = json.dumps({'item': {
        'id': str(tidal['id']), 'artist': tidal['artist'], 'title': tidal['album'],
        'type': 'album', 'status': 'queue_download', 'quality': 'high',
        'url': f"https://www.tidal.com/album/{tidal['id']}", 'source': 'ql-overflow',
    }}).encode()
    st, _, body = http(f'{TIDARR_URL}/api/save',
                       {'x-api-key': key, 'Content-Type': 'application/json'}, data=payload)
    if st not in (200, 201):
        raise RuntimeError(f'Tidarr save answered {st}: {body[:200]}')


def ql_cancel(cookie, job_id):
    st, headers, body = http(f'{QL_URL}/queue', {'Cookie': cookie})
    csrf = ''
    for c in headers.get_all('Set-Cookie') or []:
        m = re.search(r'ql_csrf(?:_\d+)?=([^;]+)', c)
        if m:
            csrf = m.group(1)
    if not csrf:
        m = re.search(r'<meta name="csrf-token" content="([^"]+)"', body)
        csrf = m.group(1) if m else ''
    if not csrf:
        raise RuntimeError('no QL CSRF token (cookie expired?)')
    data = urllib.parse.urlencode({'_csrf_token': csrf, 'return_to': ''}).encode()
    st, headers, _ = http(
        f'{QL_URL}/jobs/{job_id}/cancel',
        {'Cookie': f'{cookie}; ql_csrf_8666={csrf}', 'Content-Type': 'application/x-www-form-urlencoded',
         'X-CSRF-Token': csrf},
        data=data, follow=False)
    location = headers.get('Location') or ''
    if 'error=' in location:
        raise RuntimeError(f'QL cancel error redirect: {location[:160]}')
    if st not in (200, 303):
        raise RuntimeError(f'QL cancel answered {st}')


def load_state():
    try:
        with open(STATE_FILE) as f:
            d = json.load(f)
        return d if isinstance(d, list) else []
    except Exception:
        return []


def save_state(entries):
    os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
    tmp = STATE_FILE + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(entries, f)
    os.replace(tmp, STATE_FILE)


def main():
    lock_path = '/tmp/ql-tidarr-overflow.lock'
    lock_fd = os.open(lock_path, os.O_CREAT | os.O_RDWR)
    try:
        fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return 0

    cookie = get_ql_cookie()
    key = open(TIDARR_KEY_FILE).read().strip()
    tracked = load_state()

    # Reconcile earlier submissions: cancel QL only after Tidarr finishes.
    if tracked:
        try:
            queue = tidarr_queue(key)
        except Exception as e:
            log(f'overflow: cannot read Tidarr queue ({e}); skipping reconcile')
            queue = None
        if queue is not None:
            jobs_now = {j[0]: j for j in ql_jobs()}
            keep = []
            for e in tracked:
                label = f"{e.get('artist') or '?'} — {e.get('title') or '?'}"
                item = next((i for i in queue if str(i.get('id')) == str(e.get('tidalId'))), None)
                if item and item.get('status') == 'finished':
                    if e.get('qlJobId') in jobs_now:
                        try:
                            ql_cancel(cookie, e['qlJobId'])
                            log(f'overflow: Tidarr finished {label}; QL job {e["qlJobId"]} canceled.')
                        except Exception as ex:
                            log(f'overflow: Tidarr finished {label}, but QL cancel failed ({ex}); may duplicate.')
                    else:
                        log(f'overflow: Tidarr finished {label}; QL job already gone.')
                elif item and item.get('status') == 'error':
                    log(f"overflow: Tidarr failed {label}; QL job {e.get('qlJobId')} stays queued (fallback).")
                elif not item:
                    log(f"overflow: Tidarr no longer lists {label}; QL job {e.get('qlJobId')} left untouched.")
                elif time.time() * 1000 - (e.get('submittedAt') or 0) > TRACKING_TIMEOUT_MS:
                    log(f'overflow: Tidarr still busy with {label} after 6h; giving up tracking, QL job left queued.')
                else:
                    keep.append(e)
            tracked = keep
            save_state(tracked)

    jobs = ql_jobs()
    active = len(jobs)
    if active <= THRESHOLD:
        return 0
    tracked_ids = {e.get('qlJobId') for e in tracked}
    pending = sorted((j for j in jobs if j[3] == 'pending' and j[0] not in tracked_ids),
                     key=lambda j: j[4] or 0)
    excess = active - THRESHOLD
    # pending is oldest-first; the overflow set is its newest tail.
    overflow = (pending[len(pending) - excess:] if excess <= len(pending) else pending)[-MAX_PER_RUN:]
    if not overflow:
        return 0
    log(f'overflow: QL active {active} > {THRESHOLD}: moving {len(overflow)} job(s) to Tidarr.')
    for job_id, artist, title, _status, _created in overflow:
        label = f'{artist or "?"} — {title or "?"}'
        try:
            tidal = find_tidal(key, str(artist or ''), str(title or ''))
        except Exception as e:
            log(f'overflow: Tidal search failed for {label} ({e}); stays in QL.')
            continue
        if not tidal:
            log(f'overflow: no exact Tidal match for {label}; stays in QL.')
            continue
        try:
            submit_tidarr(key, tidal)
        except Exception as e:
            log(f'overflow: Tidarr refused {label} ({e}); stays in QL.')
            continue
        tracked.append({'qlJobId': job_id, 'tidalId': str(tidal['id']),
                        'artist': artist or tidal['artist'], 'title': title or tidal['album'],
                        'submittedAt': int(time.time() * 1000)})
        save_state(tracked)
        log(f'overflow: submitted {label} to Tidarr (album {tidal["id"]}); QL job {job_id} will be canceled when Tidarr finishes.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
