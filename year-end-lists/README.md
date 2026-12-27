# Year-End Lists

Browse year-end best-album lists from music publications, via [yearendlists.com](https://www.yearendlists.com). Lists are shown per year (publications sorted alphabetically), with each album marked as already in your library or missing. Missing albums can be sent to your configured download sources with one click, and the footer of each list links to the original source.

A **Lists** entry appears in the Aurral sidebar (home title: *Lists*).

## How lists are fetched

- Publication pages are fetched directly. Sources that block direct fetches (403) are not included, rather than rendering them with a headless browser.
- Past years are fetched on demand and cached; the current year refreshes on a schedule and via the *Update lists for current year* action.

## Settings

| Setting | What it does |
| --- | --- |
| **Default year** | Year shown when opening the Lists home page. |

## Notes

- Library matching needs API access; use an admin/dev API token for the Aurral user browsing the lists.
- Download buttons hand the album to your other download-source plugins (priority order is yours to set in their settings).
