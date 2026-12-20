# Landing page (`index.html` / `src/pages/landing/`)

Cross-cutting notes live in `AGENTS.md`. The masthead sits above the banner
spotlight at every width, giving the featured artwork the full content width.
The three destination cards and archive ticker
follow the spotlight in reading order at every width.

**Spotlight** is whichever phase `liveBannerState()` says is running, not
a hand-maintained card. 5-star and 4-star cards are `timeline.html?char=` links. `<a href>`
is natively draggable — capture the pointer on down and set
`draggable=false`, or the browser's own drag fires `pointercancel` and
the spring never starts. Both rarities capture on the link itself. A click after
≥8px of movement is ignored so a drag doesn't navigate. Phase length is **21 days** from
`versionLaunchInstant()` for the live spotlight. Archived phases use
the shared historical phase overrides. Only
the *live* version has to be correct; irregular cycles stay on the
Timeline as written. A future irregular live version is a one-off then,
same as the 42-day estimate.

The date picker uses `?date=YYYY-MM-DD` to select a historical phase.
Previous and Next move between phase starts. Back to today restores the
live spotlight. Timeline and Calendar links carry the exact phase and
selected date respectively. The next server reset always reflects now.

Release/rerun badges use `countAppearancesThrough()` (scan up to this
phase) rather than Timeline's full index. Region background comes from
`majors.json` for the current major, not a hardcoded image.
Preexisting 1.0-roster characters get no Release/Rerun tag — their real
debut isn't a tracked banner.

## Spotlight cards

The featured pair stays side by side at every width. A single featured
banner is centered at the same size as either card in a pair. Four-stars keep the smaller card treatment,
with two per row below 600px and three across above.

**Splash crop:** the absolute image scales by card height and can bleed past
its sides. A flex child at `height: 100%` inside an aspect-ratio wrapper can
inflate the wrapper. Missing Wish art leaves a short note in the art slot.

Five-star spotlight cards reuse the character detail panel's elemental
particle presets at lower density and opacity. The shared CSS enables them
on desktop only and respects reduced-motion preferences.

**`attachSpringDrag`:** one continuous damped spring, never snaps to the
cursor. Mouse only, with reduced motion respected (touch would fight page scroll). Both rarities call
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
