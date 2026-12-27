# Aurral plugins

Community plugins for [Aurral](https://github.com/lklynet/aurral).

| Plugin | What it does |
| --- | --- |
| [Qobuz Librarian](qobuz-librarian) | Downloads albums through a self-hosted [Qobuz Librarian](https://github.com/jarynclouatre/qobuz-librarian) server (streamrip + beets). QL files each album into the library itself, and Aurral plays it from there. |
| [Album Notes](album-notes) | At the top of album pages: a star rating (MusicBrainz, then Discogs, then Wikipedia review scores) and a link to the album's Wikipedia article. No article text is fetched. |
| [Year-End Lists](year-end-lists) | Browse year-end best-album lists from music publications (via yearendlists.com), sorted alphabetically by source, with library status and one-click download. Optionally renders JS-heavy pages through a self-hosted [Crawl4AI](https://github.com/unclecode/crawl4ai) service. |

## Install

Needs an Aurral with plugins (currently nightly).

1. In **Settings > Plugins**, paste this repository's GitHub URL under **Install from a link** and select **Check**.
2. Choose the plugins you want and install them.
3. Open each one, fill in its settings, and turn it on.

## Requirements

- **Qobuz Librarian**: a running QL server reachable from Aurral, its URL, the `ql_session_<port>` cookie value from your browser (while signed in), and the QL music folder mounted into the Aurral container.
- **Album Notes**: nothing required. An optional Discogs token improves the fallback rating.
- **Year-End Lists**: nothing required for direct-fetch lists. For JS-rendered publication pages, run Crawl4AI and set its URL (and token, if your instance requires one).
