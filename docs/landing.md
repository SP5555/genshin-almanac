# Landing page (`index.html` / `src/pages/landing/`)

Cross-cutting notes live in `AGENTS.md`. No `.page-nav` entry for this
page — the brand link already goes here. The `h1` matches the other
pages' named titles. The tagline is a first-impression line picked at
random from five on each load (inline script next to the `<p>`, not the
deferred module, so it doesn't flash the fallback). Link cards stay
in-voice rather than feature blurbs.

**Spotlight** is whichever phase `liveBannerState()` says is running, not
a hand-maintained card. 5-star and 4-star cards are `timeline.html?char=` links. `<a href>`
is natively draggable — capture the pointer on down and set
`draggable=false`, or the browser's own drag fires `pointercancel` and
the spring never starts. Both rarities capture on the link itself. A click after
≥8px of movement is ignored so a drag doesn't navigate. Phase length is **21 days** from
`versionLaunchInstant()` (no historical phase-overrides on this page). Only
the *live* version has to be correct; irregular cycles stay on the
Timeline as written. A future irregular live version is a one-off then,
same as the 42-day estimate.

Release/rerun badges use `countAppearancesThrough()` (scan up to this
phase) rather than Timeline's full index. Region background comes from
`majors.json` for the current major, not a hardcoded image.
Preexisting 1.0-roster characters get no Release/Rerun tag — their real
debut isn't a tracked banner.

## Spotlight cards

Each 5-star is its own card, with the same spring drag as a 4-star card.
The row is what makes them the featured pair: two across from 600px up,
stacked full-width below that, and a lone 5-star capped at 640px and
centered so a one-character phase stays one card. Names are larger, and
the border is gold. Element wash and watermark are per card (`--el-glow`,
`--el-icon`), the same layers as the 4-stars. A debut still sorts first.

**Splash crop:** `object-fit` always clips to its own box. Cover-without-
crop is an absolutely-positioned `<img>` inside a height-sized
`aspect-ratio` wrapper, bleeding past the sides. A flex child at
`height: 100%` is circular against a purely `aspect-ratio` container and
inflates it. Both rarities use `1 / 1`. The `<img>` is taller than that
square by the card's vertical padding (`top` shifted up to match), with
`width: auto`, so the portrait fills the card and the 2:1 ratio stays
intact. A 5-star card is wider (two across, or one 640px card), so its
square is still the larger poster. Missing Wish art keeps the empty slot
with a short note (`aria-labelledby` the name). Don't swap in the face icon.

**4-star cards:** fluid width (`flex: 1 1 45%` below 600px, `flex: 1 1 0`
above) so "2 on top, 1 on bottom" is plain flexbox. The lone third card
is `max-width: calc(50% - 6px)` + centered — stretching it made that one
character look bigger. Label is `position: absolute` on the art, same as
the 5-star cards: preexisting characters have a one-line label, and a
negative margin sized for two lines clips the art.

**`attachSpringDrag`:** one continuous damped spring, never snaps to the
cursor. Mouse only (touch would fight page scroll). Both rarities call
it with the card as the hit area and a nested drag layer as the target.
5-star cards pass the slowed pair (`FIVE_SPRING_STIFFNESS` /
`FIVE_SPRING_DAMPING`, slowdown 2): same damping ratio as the 4-stars,
twice the real time.
Reuse traps: (1) `targetEl` must have **no CSS transition on `transform`**
— give hover-zoom its own nested element; (2) only read `baseTransform`
while `simRAF === null`, or the in-flight offset doubles.

**Physics:** `stepSpring` is the closed-form damped oscillator over any
`dt` (frame-rate independent). `damping` is velocity-*retention* — higher
loosens it. `deriveSpringConstants()` is only valid while underdamped.

## Trivia ticker

Plain text, no drag. Mix of computed launch-anniversaries and 3 samples
from `data/trivia.json`. Fade/resize via `swapWithFade()`. Anniversary
cards link to `calendar.html?date=` (that version's `versions.json` date);
sampled facts stay unlinked.

Anniversaries are **nearest-match, not exact-date** — most calendar days
have no launch. Nearest past *and* nearest future, collapsing to one card
on an exact hit. Word as years elapsed, not the raw date. A launch
earlier in the *current* calendar year is excluded from "nearest past"
(unless it's today), or it would read "0 years since." Debut lists skip
`preexisting` characters and never scan Chronicled banners. Pure-rerun
versions just omit the clause.

The progress bar's CSS `animationend` *is* the auto-advance timer. Pause
is `animation-play-state` via one `setPaused(bool)`. Skip auto-advance
(and the bar) under `prefers-reduced-motion`.

## Sidebar

Single column below 900px; at ≥900px the spotlight `flex: 1` + 320px sidebar.
Link cards use a permanently-visible gold chevron (no hover on mobile).
Three cards at 600–899px would orphan the third — same `max-width:
calc(50% - 7px)` + center as the 4-star lone card, **reset in the
sidebar at ≥900px** or the third card stays capped there too.
