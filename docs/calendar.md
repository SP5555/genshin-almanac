# Calendar page (`calendar.html` / `src/pages/calendar/`)

Cross-cutting notes live in `AGENTS.md`. Year-view grid of the same
banner history: version launches, character debuts, birthdays. Not a
stats dashboard.

The year grid includes a visual key for launch badges and event dots.
Each month heading links to its detailed month view. Arrow keys move the
focused day within the displayed dates, with one date in the Tab order.

**Navigation.** The year picker runs from launch year to
`previewNow().getFullYear() + 1`. The arrows step in the current view.
Selecting a month in Year view jumps to its card and keeps the year URL.
Selecting a month in Month view changes the displayed month and URL.
Launch dots come from the year’s version dates. The outline marks the
current month, while the filled state marks the selected month.

**Today** is a button (`jumpToToday()` → `jumpToDate(isoDate)`), not an
auto-scroll on load — that fights browsing from the top and bookmarked
scroll. Highlight uses `--four`, never `--five`, so it isn't confused
with `.is-today`. Any future jump-across-the-grid feature should call
`jumpToDate()`.

**Shareable `?date=`:** `2021` opens a year, `2021-02` opens a month,
and `2021-02-03` also opens the day panel. Old `?year=` bookmarks still
read and rewrite. Character drill-in uses the shared character renderer.
**Back to day** restores the day’s scroll position. A swipe dismisses the
entire panel. Day links bridge back to the banner or the dated almanac.

The day view scrolls as one page, including its date masthead. Debut art
lives inside the corresponding lineup so that each character appears
once per banner. Special Wishes get their own lineup and Timeline link,
even when they share a start date with a regular phase.

## Month view

The month grid becomes an event agenda at narrow widths. Both are the same
day elements, and a direct date jump reveals its row even on a day with no
events.

`bannersByDate.get(isoDate)` is an **array**. Rendering only
`debuts || banners[0]` hides a Chronicled/Lightrace group that shares
the date with a real debut. Render those variant badges
*unconditionally*, alongside the debut / plain-banner branch.

`jumpToDate()` must `setMonth()` first when in month view looking at a
different month — otherwise the cell isn't in the DOM and the jump
no-ops.

Weekday row: one border around the whole row, not per letter. Month view
uses full weekday names (`CALENDAR_WEEKDAY_NAMES`).
