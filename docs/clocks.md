# Server Clocks page (`clocks.html` / `src/pages/clocks/`)

Cross-cutting notes live in `AGENTS.md`. Independent of the other pages'
JS. One static background, same blur/tint as region art, no crossfade.

**Server facts** (game8 / Sportskeeda, cross-checked): four distinct
servers — America (UTC−5), Europe (UTC+1), Asia (UTC+8), TW/HK/MO
(UTC+8, same offset as Asia, different server). Daily reset: 04:00 each
server's own time, independently. Version maintenance: **one shared
instant** for all servers, 06:00 China Standard Time — one clock, not
four.

Reset/maintenance math is fixed-offset (`nextServerReset()`,
`cstDateToUtcInstant()`), not `Intl` time zones — no IANA zone stays at a
fixed offset (DST), unlike these synthetic server offsets. Landing,
Timeline, and the header live-dot use the same 06:00 CST launch instant
so they don't disagree with this page about whether a version is live.

Next-update: the first `versions.json` row that has not launched yet is
"Confirmed" and the target is its 06:00 CST instant. This also works when
previewing historical dates or staging several versions. Otherwise last
launch + 42 days ("Estimated"), then "Overdue" (counts
up). There is no separate confirmed-date field — pre-staging the next
version in `versions.json` is the confirmation. Anchored to 06:00 CST, not
midnight UTC (that drifted the day-count by up to 8 hours).

The reset timeline spans the next 24 elapsed hours and groups servers
with the same reset instant. The background marks local 6 AM–6 PM and
uses local-time boundaries so daylight-saving transitions can shift their
position on the elapsed-time scale. The plot turns vertical on narrow
screens. The weekday strip is Monday-first and changes at the 4 AM server
reset. Sunday keeps a distinct accent because every domain is open.

The update card pairs the viewer's local target date with the countdown
and the elapsed share of the version cycle. Both countdowns use explicit
units so they read differently from local clock times. Use minute precision
until the final minute to keep simultaneous countdowns visually calm. Overdue
time stays at minute precision. The page detects
the update status again each tick, including when a confirmed launch
passes while the page is open.
