# Genshin Almanac

**Everything dated, everything tracked — because nobody else kept score.**

A fan-made, zero-build almanac for Genshin Impact. Explore character
banner history from version 1.0 through artwork, a continuous timeline,
and a calendar. See the next server resets and version update in your
local time.

🔗 **[Live site](https://genshin-almanac.netlify.app)**

## What's here

- **Almanac** — see the live banner spotlight, pick a historical date, or
  step between banners. Open the same phase in Timeline or date in Calendar.
- **Timeline** — browse character banners and artifact set releases by version, including character releases,
  reruns, Chronicled Wishes, and Lightrace Wishes. Search for a character
  to see their appearances on a shared year scale, or search for an artifact set or piece.
- **Calendar** — find version launches, character debuts, and birthdays
  in the year grid or month view. The month view becomes an agenda on
  phones. Open a date for its banner lineups and birthdays.
- **Server Clocks** — compare the next 24 hours of resets for America,
  Europe, Asia, and TW/HK/MO on one timeline. The version countdown shows
  whether the next date is confirmed, estimated, or overdue.

## Running it locally

```bash
npm install
npm run dev
```

`live-server` serves the site at `http://localhost:8200`. Data loads via
`fetch()`, so double-clicking `index.html` won't work — browsers block
`fetch()` on `file://` URLs. The deployed site doesn't have this problem
since it's served over `https://`.

## Working with the data

Banner, character and artifact data live in [JSON files](data/). The site runs on
plain HTML, CSS, and JavaScript with no build step.

- `npm test` runs the regression tests for banner history, timing, and data validation.
- `npm run validate` checks the JSON and its referenced artwork.
- `npm run when -- 2026-11-04` shows the expected spotlight, live status,
  and next update. A date-only argument means 06:00 China Standard Time.
- `npm run fetch-art -- Vesna` fetches the character's face, namecard,
  and Wish splash when available. See the [data sources](data/SOURCES.md).

For browser checks, add `?fakeDate=2026-11-25T12:00:00` to a local page URL.
This previews the site at that time while the clocks keep ticking.

GitHub Actions runs the regression tests and data validation on pushes to
`main` and pull requests targeting it. See the [workflow](.github/workflows/ci.yml).

---

*Genshin Impact content and materials are trademarks and copyrights of
HoYoverse. This is an unofficial fan project, not affiliated with or
endorsed by HoYoverse.*
