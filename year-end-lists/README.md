# Year-End Lists

Browse year-end best-album lists from music publications, via [yearendlists.com](https://www.yearendlists.com). Lists are shown per year (publications sorted alphabetically), with each album marked as already in your library or missing. Missing albums can be sent to your configured download sources with one click, and the footer of each list links to the original source.

A **Lists** entry appears in the Aurral sidebar (home title: *Lists*).

## How lists are fetched

- Publication pages that can be fetched directly are read as-is.
- JS-heavy or bot-protected pages are rendered through a self-hosted [Crawl4AI](https://github.com/unclecode/crawl4ai) service, when configured. Without it, those lists may be missing or incomplete.
- Past years are fetched on demand and cached; the current year refreshes on a schedule and via the *Update lists for current year* action.

## Settings

| Setting | What it does |
| --- | --- |
| **Crawl4AI URL** | Self-hosted Crawl4AI service used to render JS-heavy publication pages. Reachable from the Aurral container. |
| **Crawl4AI token (optional override)** | API token for your Crawl4AI instance. Leave empty to read it from the token file below. |
| **Crawl4AI token file** | Server-side file containing the Crawl4AI API token (e.g. a Docker secret mounted into the Aurral container). |
| **Default year** | Year shown when opening the Lists home page. |

## Notes

- Library matching needs API access; use an admin/dev API token for the Aurral user browsing the lists.
- Download buttons hand the album to your other download-source plugins (priority order is yours to set in their settings).
