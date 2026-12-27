# QL → Tidarr Overflow

When Qobuz Librarian's download queue grows past a threshold (default 15 active jobs), this plugin moves the newest pending album downloads to Tidarr (Tidal) so both services download in parallel. QL processes albums strictly one at a time; Tidarr runs alongside it.

Per overflow job it:

1. Searches Tidal through Tidarr's own Lidarr indexer endpoint and requires an exact normalized artist + album match (ALBUM/EP only).
2. Submits the album to Tidarr's queue (`POST /api/save`, quality `high` = FLAC 16-bit/44.1 kHz).
3. Only then cancels the QL job.

Anything that cannot be matched exactly, or that Tidarr refuses, simply stays in QL — QL remains the fallback. Successful overflows are logged under `plugin:ql-tidarr-overflow` in Aurral's log.

## At-add routing (Aurral downloads)

As a download source placed **before** Qobuz Librarian in your source priority, this plugin decides at grab time: QL queue at or below the threshold → no result, so the download goes to QL as usual; queue above the threshold → the Tidarr match is offered instead. No Tidal match also means no result, and the Qobuz Librarian plugin itself refuses queueing past its own `queueThreshold`, so Aurral then falls through to the next source (e.g. slskd).

The scheduled sweep remains as a safety net for albums queued directly in QL's web UI, which never passes through Aurral. On the NUC itself, a small host watcher (`tools/ql-tidarr-overflow.py`, systemd timer every 60 s) does the same job every minute — it reads QL's job database directly, so it is not delayed by Aurral's worker queue. Both share one tracking state file; whichever sees a Tidarr download finish cancels the QL job.

## Setup

Both services should file into the same library folder with the same naming (e.g. QL's beets templates and Tidarr's TIDDL templates both producing `Letter/Artist/[Year] Album/NN. Title` under the final library folder that Aurral watches). Aurral then indexes downloads from either path identically.

Settings:

| Setting | What it does |
| --- | --- |
| **QL URL** | Web URL of Qobuz Librarian. |
| **QL session cookie** | Same `ql_session_8666` cookie as in the Qobuz Librarian plugin settings. |
| **Tidarr URL** | Web URL of Tidarr. |
| **Tidarr API key** | Contents of Tidarr's `.tidarr-api-key` file. |
| **Queue threshold** | Active QL jobs (running + pending) that stay in QL. Newer pending jobs beyond this overflow. |
| **Dry run** | Log what would move, without submitting or cancelling. Leave on until the log looks right. |
