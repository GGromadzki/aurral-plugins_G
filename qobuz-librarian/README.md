# Qobuz Librarian

Downloads albums through a self-hosted [Qobuz Librarian](https://github.com/jarynclouatre/qobuz-librarian) server (streamrip + beets). QL files each album into the library itself, and Aurral plays it from there.

Album-only: it registers as a download source for albums, fed by a Qobuz album URL (`https://open.qobuz.com/album/…`). It queues the download through the QL web UI (session cookie + CSRF, the same flow a browser uses), then follows the job until QL has filed the album into the music folder.

## Settings

| Setting | What it does |
| --- | --- |
| **QL URL** | Address of the Qobuz Librarian web UI, e.g. `http://localhost:8666`. Must be reachable from the Aurral container. |
| **QL session cookie** | Value of the `ql_session_<port>` cookie in your browser (DevTools → Application → Cookies for the QL address) while signed in to QL. Needed because the plugin queues downloads through the web UI. Refresh it when the QL session expires. |
| **QL music folder (in Aurral)** | Path inside the Aurral container where the QL music folder is mounted. Only used to count filed files when QL reports none. |

## Requirements

- A running Qobuz Librarian server with your Qobuz account signed in, reachable from Aurral.
- The QL music folder mounted into the Aurral container at the same path Aurral uses as (part of) its library, so filed albums become playable without copying.

## Notes

- QL does the filing (its beets import). The plugin only queues the job and reports completion.
- Quality is whatever your QL/streamrip configuration downloads (set your preferred format/bit depth in QL itself).
