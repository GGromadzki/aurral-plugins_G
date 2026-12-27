# Album Notes

At the top of album pages: a star rating and a link to the album's Wikipedia article. No article text is fetched.

## How the rating is found

In order, first hit wins:

1. MusicBrainz release-group rating,
2. MusicBrainz release rating,
3. Discogs community rating (only with a token set, see below),
4. Review scores parsed from the album's Wikipedia article.

Alongside the Wikipedia link, the section adds a **Check on RYM** link to the album's Rate Your Music page (`rateyourmusic.com/release/album/<artist>/<album>/`). The URL comes from the release group's MusicBrainz URL relations when editors linked it, otherwise it is constructed from the artist and album slugs.

If nothing is found, the section simply doesn't render.

## Settings

| Setting | What it does |
| --- | --- |
| **Wikipedia language** | Language of the Wikipedia article the link points to: `en` (English, most album articles) or `pl` (Polski). |
| **Discogs token (optional fallback rating)** | Free token from discogs.com/settings/developers. Only used when MusicBrainz has no rating for the album; without it this fallback is skipped. |

No settings are required — the rating and article link work out of the box.
