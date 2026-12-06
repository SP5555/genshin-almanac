import "../../shared/chrome.js";
import { formatDate, joinNames, slug } from "../../shared/dom.js";
import { countAppearancesThrough, previewNow, liveBannerState } from "../../shared/dates.js";
import { unpackCharacters } from "../../shared/characters.js";
import { listedNames } from "../../shared/roster.js";
import { swapWithFade } from "../../shared/panel.js";

// Glow matches the element SVGs. See data/SOURCES.md before adding a splash.
const ELEMENT_COLORS = {
	Anemo:   { glow: "rgba(50,215,160,0.45)" },
	Cryo:    { glow: "rgba(128,255,255,0.45)" },
	Dendro:  { glow: "rgba(144,204,0,0.45)" },
	Electro: { glow: "rgba(204,128,255,0.45)" },
	Geo:     { glow: "rgba(255,172,0,0.45)" },
	Hydro:   { glow: "rgba(0,192,255,0.45)" },
	Pyro:    { glow: "rgba(255,102,64,0.45)" },
};
function splashPath(character) {
	return `assets/splash/${slug(character)}.webp`;
}

function timelineCharHref(name) {
	return `timeline.html?char=${encodeURIComponent(name)}`;
}

function calendarDateHref(isoDate) {
	return `calendar.html?date=${isoDate}`;
}

// A native link drag fires pointercancel and kills the spring.
function characterLink(name) {
	let a = document.createElement("a");
	a.href = timelineCharHref(name);
	a.draggable = false;
	a.addEventListener("dragstart", e => e.preventDefault());
	return a;
}

// After a real drag, the following `click` would otherwise follow an <a>.
// Threshold is "finger slipped", not "started a gesture."
const CLICK_DRAG_PX = 8;
function ignoreClickIfDragged(el, thresholdPx = CLICK_DRAG_PX) {
	let origin = null;
	let dragged = false;
	el.addEventListener("pointerdown", e => {
		origin = { x: e.clientX, y: e.clientY };
		dragged = false;
	});
	el.addEventListener("pointermove", e => {
		if (!origin) return;
		if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) >= thresholdPx) dragged = true;
	});
	let clearOrigin = () => { origin = null; };
	el.addEventListener("pointerup", clearOrigin);
	el.addEventListener("pointercancel", clearOrigin);
	el.addEventListener("click", e => {
		if (!dragged) return;
		e.preventDefault();
		e.stopPropagation();
		dragged = false;
	}, true);
}

// Face-icon fallback looked like a broken load. We wait for the real
// in-game wish art instead of hanging a stand-in, so say that rather
// than swapping in the square portrait.
const SPLASH_MISSING_COPY = "Wish art isn't in yet — we'd rather wait for the real portrait than hang a stand-in. It'll show up right here.";
const SPLASH_MISSING_COPY_COMPACT = "Wish art's still packing — no stand-ins. It'll land right here.";
let splashNameSeq = 0;

function attachSplashArt(img, wrap, character, compact, nameId) {
	img.src = splashPath(character);
	img.alt = character;
	img.loading = "lazy";
	img.draggable = false;
	img.onerror = () => {
		img.onerror = null;
		img.remove();
		wrap.classList.add("is-missing-splash");
		let note = document.createElement("p");
		note.className = "spotlight-splash-missing";
		note.textContent = compact ? SPLASH_MISSING_COPY_COMPACT : SPLASH_MISSING_COPY;
		if (nameId) note.setAttribute("aria-labelledby", nameId);
		wrap.appendChild(note);
	};
}

function buildSpotlightFiveCard(character, data, versionIdx, phaseIdx, notes, elements) {
	let charNotes = notes[character] || {};
	let count = countAppearancesThrough(data, versionIdx, phaseIdx, character);
	let element = elements[character];
	let colors = ELEMENT_COLORS[element];

	let card = characterLink(character);
	card.className = "spotlight-fivecard";
	if (colors) card.style.setProperty("--el-glow", colors.glow);
	if (element) {
		// Leading slash: a url() inside a custom property resolves against the
		// stylesheet that consumes var(), not the page.
		card.style.setProperty("--el-icon", `url(/assets/elements/${element.toLowerCase()}.svg)`);
	}

	let imgWrap = document.createElement("div");
	imgWrap.className = "spotlight-fivecard-img-wrap";
	let dragLayer = document.createElement("div");
	dragLayer.className = "spotlight-fivecard-drag";
	let img = document.createElement("img");
	img.className = "spotlight-fivecard-img";

	let label = document.createElement("div");
	label.className = "spotlight-fivecard-label";
	let name = document.createElement("span");
	name.className = "spotlight-fivecard-name";
	name.id = `spotlight-name-${++splashNameSeq}`;
	name.textContent = character;
	label.appendChild(name);

	attachSplashArt(img, imgWrap, character, false, name.id);
	dragLayer.appendChild(img);
	imgWrap.appendChild(dragLayer);
	card.appendChild(imgWrap);
	attachSpringDrag(card, dragLayer, {
		stiffness: FIVE_SPRING_STIFFNESS,
		damping: FIVE_SPRING_DAMPING,
	});

	let tags = document.createElement("div");
	tags.className = "spotlight-fivecard-tags";
	if (!charNotes.preexisting) {
		let tag = document.createElement("span");
		tag.className = "rerun-tag" + (count === 1 ? " is-first" : "");
		tag.textContent = count === 1 ? "Release" : `Rerun ${count - 1}`;
		tags.appendChild(tag);
	}
	if (charNotes.rateDown) {
		let poolTag = document.createElement("span");
		poolTag.className = "rate-down-tag";
		poolTag.textContent = "Rate-down";
		tags.appendChild(poolTag);
	}
	if (tags.childNodes.length) label.appendChild(tags);
	card.appendChild(label);
	return card;
}

// Per-step multipliers, not a tick rate. 5-stars divide stiffness by n² and
// raise damping to the 1/n so the same damping ratio takes n times longer.
const SPRING_STIFFNESS = 0.3104;
const SPRING_DAMPING = 0.7567769695999043;
const SPRING_STEP_MS = 1000 / 60;
const FIVE_SPRING_SLOWDOWN = 2;
const FIVE_SPRING_STIFFNESS = SPRING_STIFFNESS / (FIVE_SPRING_SLOWDOWN * FIVE_SPRING_SLOWDOWN);
const FIVE_SPRING_DAMPING = Math.pow(SPRING_DAMPING, 1 / FIVE_SPRING_SLOWDOWN);

// Underdamped only. A critically damped pair needs a different closed form.
function deriveSpringConstants(stiffness, damping, stepMs) {
	let stepSec = stepMs / 1000;
	let trace = 1 + damping - damping * stiffness;
	let determinant = damping;
	let discriminant = trace * trace - 4 * determinant;
	let magnitude = Math.sqrt(determinant);
	let theta = Math.atan2(Math.sqrt(Math.max(0, -discriminant)) / 2, trace / 2);
	return { decay: -Math.log(magnitude) / stepSec, omegaD: theta / stepSec };
}

// Closed form over dt, so a slow frame stays on the same curve.
function stepSpring(e, v, dt, decay, omegaD) {
	let decayTerm = Math.exp(-decay * dt);
	let cosT = Math.cos(omegaD * dt);
	let sinT = Math.sin(omegaD * dt);
	let b = (v + decay * e) / omegaD;
	return {
		e: decayTerm * (e * cosT + b * sinT),
		v: decayTerm * ((b * omegaD - decay * e) * cosT - (e * omegaD + decay * b) * sinT),
	};
}

// Approaches maxPull and never reaches it.
function rubberBandMagnitude(dist, maxPull) {
	return maxPull * (1 - 1 / (dist / maxPull + 1));
}

// Mouse only. A touch drag would fight page scroll. Release springs back
// to the resting transform and does not navigate.
function attachSpringDrag(handleEl, targetEl, options = {}) {
	if (!window.matchMedia("(hover: hover)").matches) return;
	let {
		maxPull = 26, stiffness = SPRING_STIFFNESS, damping = SPRING_DAMPING, rest = 0.4,
		draggableClass = "is-spring-draggable", draggingClass = "is-dragging",
		// Read at drag start, not at attach: the img may not have loaded yet.
		// Skip the read while a spring is in flight, or getComputedStyle
		// folds the current offset into the new base and the card jumps.
		getBaseTransform = () => {
			let computed = getComputedStyle(targetEl).transform;
			return computed === "none" ? "" : computed;
		},
	} = options;
	let hasFixedBaseTransform = typeof options.baseTransform === "string";
	let baseTransform = hasFixedBaseTransform ? options.baseTransform : "";
	let { decay, omegaD } = deriveSpringConstants(stiffness, damping, SPRING_STEP_MS);

	if (targetEl.tagName === "IMG") targetEl.draggable = false;

	let dragging = false;
	let pending = false;
	let startX = 0, startY = 0;
	// The drag moves the target. The spring chases it, including while held.
	let targetX = 0, targetY = 0;
	let x = 0, y = 0, vx = 0, vy = 0;
	let simRAF = null;

	// Radial, so a diagonal pull cannot sit at maxPull on both axes at once.
	let rubberBand = (dx, dy) => {
		let dist = Math.hypot(dx, dy);
		if (dist === 0) return [0, 0];
		let scale = rubberBandMagnitude(dist, maxPull) / dist;
		return [dx * scale, dy * scale];
	};

	let setOffset = (px, py) => {
		targetEl.style.transform = `${baseTransform} translate(${px}px, ${py}px)`;
	};

	// No CSS transition on targetEl's transform: this writes it every frame,
	// and a transition eases each write. Don't save/restore `transition`
	// around the drag — a re-grab before settle saves the suspended "none"
	// and the restore wipes the real one. Hover-zoom goes on a nested element.
	let restVelocity = rest * (1000 / SPRING_STEP_MS);
	let lastFrameTime = null;

	let stopSim = () => {
		simRAF = null;
		lastFrameTime = null;
		// Clear it, so a CSS rule like translateX(-50%) still applies after
		// resize. A baked matrix would stay at the drag-start size.
		targetEl.style.transform = hasFixedBaseTransform ? baseTransform : "";
	};

	let tick = now => {
		let dt = lastFrameTime === null ? 0 : (now - lastFrameTime) / 1000;
		lastFrameTime = now;
		let stepX = stepSpring(x - targetX, vx, dt, decay, omegaD);
		let stepY = stepSpring(y - targetY, vy, dt, decay, omegaD);
		x = targetX + stepX.e; vx = stepX.v;
		y = targetY + stepY.e; vy = stepY.v;
		if (!dragging && Math.abs(x) < rest && Math.abs(y) < rest && Math.abs(vx) < restVelocity && Math.abs(vy) < restVelocity) {
			stopSim();
			return;
		}
		setOffset(x, y);
		simRAF = requestAnimationFrame(tick);
	};
	let startSim = () => { if (simRAF === null) simRAF = requestAnimationFrame(tick); };

	handleEl.classList.add(draggableClass);
	let beginDrag = e => {
		dragging = true;
		targetX = 0; targetY = 0;
		if (!hasFixedBaseTransform && simRAF === null) baseTransform = getBaseTransform();
		handleEl.classList.add(draggingClass);
		startSim();
	};
	handleEl.addEventListener("pointerdown", e => {
		if (e.pointerType !== "mouse") return;
		pending = true;
		startX = e.clientX; startY = e.clientY;
		handleEl.setPointerCapture(e.pointerId);
	});
	handleEl.addEventListener("pointermove", e => {
		if (pending && !dragging) {
			if (Math.hypot(e.clientX - startX, e.clientY - startY) < CLICK_DRAG_PX) return;
			pending = false;
			beginDrag(e);
		}
		if (!dragging) return;
		[targetX, targetY] = rubberBand(e.clientX - startX, e.clientY - startY);
	});
	let endDrag = () => {
		pending = false;
		if (!dragging) return;
		dragging = false;
		handleEl.classList.remove(draggingClass);
		targetX = 0; targetY = 0;
	};
	handleEl.addEventListener("pointerup", endDrag);
	handleEl.addEventListener("pointercancel", endDrag);
	ignoreClickIfDragged(handleEl);
}

function buildSpotlightFourCard(character, data, versionIdx, phaseIdx, notes, elements) {
	let charNotes = notes[character] || {};
	let count = countAppearancesThrough(data, versionIdx, phaseIdx, character);
	let element = elements[character];
	let colors = ELEMENT_COLORS[element];

	let card = characterLink(character);
	card.className = "spotlight-fourcard";
	if (colors) {
		card.style.setProperty("--el-glow", colors.glow);
	}
	if (element) {
		card.style.setProperty("--el-icon", `url(/assets/elements/${element.toLowerCase()}.svg)`);
	}

	let imgWrap = document.createElement("div");
	imgWrap.className = "spotlight-fourcard-img-wrap";
	let dragLayer = document.createElement("div");
	dragLayer.className = "spotlight-fourcard-drag";
	let img = document.createElement("img");
	img.className = "spotlight-fourcard-img";

	let label = document.createElement("div");
	label.className = "spotlight-fourcard-label";
	let name = document.createElement("span");
	name.className = "spotlight-fourcard-name";
	name.id = `spotlight-name-${++splashNameSeq}`;
	name.textContent = character;
	label.appendChild(name);

	attachSplashArt(img, imgWrap, character, true, name.id);
	dragLayer.appendChild(img);
	imgWrap.appendChild(dragLayer);
	card.appendChild(imgWrap);
	attachSpringDrag(card, dragLayer);
	if (!charNotes.preexisting) {
		let tag = document.createElement("span");
		tag.className = "rerun-tag" + (count === 1 ? " is-first" : "");
		tag.textContent = count === 1 ? "Release" : `Rerun ${count - 1}`;
		label.appendChild(tag);
	}
	card.appendChild(label);

	return card;
}

const TRIVIA_INTERVAL_MS = 6000;

function formatMonthDayYear(dateStr) {
	return new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// 5-stars first, then 4-stars — both rarities debut here (reads more
// immersive than headlining only the 5-star), but 5-star debuts are still
// the more headline-worthy fact so they lead the list rather than being
// interleaved in banner order. Plenty of versions still won't have any
// debut at all (pure-rerun phases), which is fine — callers just omit the
// clause rather than force an empty/awkward one.
// Chronicled banners are deliberately not scanned here — by definition
// they only ever bring back characters from an already-released region,
// so they can never contain a genuine debut.
function getDebuts(data, versionIdx, notes) {
	let phases = data[versionIdx].banner;
	let seen = new Set();
	let fiveDebuts = [];
	let fourDebuts = [];
	for (let rarity of ["5", "4"]) {
		let bucket = rarity === "5" ? fiveDebuts : fourDebuts;
		for (let phase of phases) {
			for (let name of listedNames(phase[rarity])) {
				if (seen.has(name)) continue;
				seen.add(name);
				// preexisting characters (the 1.0 launch roster) technically have a
				// "first tracked appearance" too, but it isn't a real debut — same
				// distinction the Release/Rerun tags already make.
				if ((notes[name] || {}).preexisting) continue;
				if (countAppearancesThrough(data, versionIdx, phases.length - 1, name) === 1) {
					bucket.push(name);
				}
			}
		}
	}
	return [...fiveDebuts, ...fourDebuts];
}

// versions.json only has ~52 launch dates spread across 365 possible days, so a
// strict "exact date match" would be empty on ~86% of days (checked against
// the real data). Instead this always surfaces the nearest anniversary —
// past and future — falling back to a real "on this day" card on the rare
// day one lands exactly (e.g. 1.0 and 3.1 both launched on Sep 28, in
// different years).
function getAnniversaryCards(data, versionMeta, notes, now) {
	let year = now.getFullYear();
	// Normalized to local midnight — thisCycle is always midnight too, so
	// diffing against the raw now() (with its time-of-day) would round the
	// day count up or down depending on what time it is when the page loads.
	let today = new Date(year, now.getMonth(), now.getDate());
	let best = { past: null, future: null };
	for (let entry of data) {
		let launch = new Date(entry.date + "T00:00:00");
		let thisCycle = new Date(year, launch.getMonth(), launch.getDate());
		let diffDays = Math.round((thisCycle - today) / 86400000);
		// A version that itself launched earlier this same year has no real
		// anniversary yet — "N days ago" would just be describing its actual
		// original launch, and "0 years since" reads as nonsense. Skip it from
		// the day-count buckets and let the search fall through to the next
		// real (>=1 year) anniversary instead. The diffDays===0 case below is
		// exempt — a version launching exactly today is a genuine "on this
		// day" moment, not an anniversary, so that one's fine as-is.
		if (diffDays !== 0 && launch.getFullYear() === year) continue;
		if (diffDays <= 0) {
			// Ties (two versions sharing a month-day) break toward whichever
			// real occurrence is chronologically closest to now.
			if (!best.past || diffDays > best.past.diffDays ||
				(diffDays === best.past.diffDays && Math.abs(year - launch.getFullYear()) < Math.abs(year - best.past.launch.getFullYear()))) {
				best.past = { entry, launch, diffDays };
			}
		} else {
			if (!best.future || diffDays < best.future.diffDays ||
				(diffDays === best.future.diffDays && Math.abs(year - launch.getFullYear()) < Math.abs(year - best.future.launch.getFullYear()))) {
				best.future = { entry, launch, diffDays };
			}
		}
	}

	let region = entry => (versionMeta[entry.version.split(".")[0]] || {}).region || "";

	if (best.past && best.past.diffDays === 0) {
		let { entry, launch } = best.past;
		return [{
			text: `On this day in ${launch.getFullYear()}, version ${entry.version} (${region(entry)}) launched!`,
			href: calendarDateHref(entry.date)
		}];
	}

	// Guaranteed >=1 by the same-year skip above, so no "0 years" case to
	// guard against here.
	let yearsSince = launch => year - launch.getFullYear();

	// Appended only when the version actually had one — most versions are
	// pure reruns of existing characters, so forcing this clause in every
	// card would mean either an empty "introducing" or a misleading one.
	let debutClause = entry => {
		let debuts = getDebuts(data, data.indexOf(entry), notes);
		return debuts.length ? `, introducing ${joinNames(debuts)}` : "";
	};

	let cards = [];
	if (best.past) {
		let { entry, diffDays, launch } = best.past;
		let daysAgo = -diffDays;
		let years = yearsSince(launch);
		cards.push({
			text: `${daysAgo} day${daysAgo === 1 ? "" : "s"} ago — version ${entry.version} (${region(entry)}) marked ${years} year${years === 1 ? "" : "s"} since its ${formatMonthDayYear(entry.date)} launch${debutClause(entry)}.`,
			href: calendarDateHref(entry.date)
		});
	}
	if (best.future) {
		let { entry, diffDays, launch } = best.future;
		let years = yearsSince(launch);
		cards.push({
			text: `Coming up in ${diffDays} day${diffDays === 1 ? "" : "s"} — version ${entry.version} (${region(entry)}) will mark ${years} year${years === 1 ? "" : "s"} since its ${formatMonthDayYear(entry.date)} launch${debutClause(entry)}.`,
			href: calendarDateHref(entry.date)
		});
	}
	return cards;
}

function shuffle(arr) {
	let result = arr.slice();
	for (let i = result.length - 1; i > 0; i--) {
		let j = Math.floor(Math.random() * (i + 1));
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
}

function sampleTrivia(pool, n) {
	return shuffle(pool).slice(0, n);
}

function buildTriviaTicker(cards) {
	let wrap = document.createElement("div");
	wrap.className = "trivia-ticker";

	let textEl = document.createElement("p");
	textEl.className = "trivia-text";
	textEl.setAttribute("aria-live", "polite");

	let dots = document.createElement("div");
	dots.className = "trivia-dots";
	let dotEls = cards.map((_, i) => {
		let dot = document.createElement("button");
		dot.type = "button";
		dot.className = "trivia-dot" + (i === 0 ? " is-active" : "");
		dot.setAttribute("aria-label", `Show fact ${i + 1}`);
		dots.appendChild(dot);
		return dot;
	});

	// No point animating a countdown for a state that never advances — also
	// keeps the bar from implying auto-advance is happening when reduced
	// motion has actually turned it off.
	let autoAdvanceEnabled = cards.length > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

	let activeIndex = 0;

	let progress = null;
	let progressFill = null;
	if (autoAdvanceEnabled) {
		progress = document.createElement("div");
		progress.className = "trivia-progress";
		progressFill = document.createElement("div");
		progressFill.className = "trivia-progress-fill";
		progressFill.style.animationDuration = TRIVIA_INTERVAL_MS + "ms";
		// The progress bar's own CSS animation *is* the auto-advance timer —
		// advancing exactly when it visually finishes, rather than tracking
		// elapsed/remaining time by hand in JS. That also makes pausing
		// trivially correct: animation-play-state:paused (toggled by
		// setPaused() below) is a real browser-native pause/resume, so the
		// bar and the actual advance timing can never disagree.
		progressFill.addEventListener("animationend", () => goTo(activeIndex + 1));
		progress.appendChild(progressFill);
	}

	function resetProgress() {
		if (!progressFill) return;
		progressFill.classList.remove("is-animating");
		void progressFill.offsetWidth; // force reflow so the restart below actually restarts the animation
		progressFill.classList.add("is-animating");
	}

	function setPaused(paused) {
		if (progressFill) progressFill.classList.toggle("is-paused", paused);
	}

	function applyTriviaCard(card) {
		if (card.href) {
			let a = document.createElement("a");
			a.className = "trivia-text-link";
			a.href = card.href;
			a.textContent = card.text;
			textEl.replaceChildren(a);
		} else {
			textEl.textContent = card.text;
		}
	}

	function render(index) {
		swapWithFade(textEl, [textEl], () => applyTriviaCard(cards[index]));
		dotEls.forEach((d, i) => d.classList.toggle("is-active", i === index));
		resetProgress();
	}

	function goTo(i) {
		activeIndex = (i + cards.length) % cards.length;
		render(activeIndex);
	}

	dotEls.forEach((dot, i) => dot.addEventListener("click", () => goTo(i)));

	// Pausing tracks whichever signal actually means "the user is engaged
	// with this card" for the current input method. Real hover on devices
	// that have it; on touch (no hover to leave) a mouseenter/mouseleave
	// pair would pause on tap and then never get a matching leave to
	// resume — so instead, pause exactly when the most recent click
	// anywhere on the page landed inside .landing-trivia (including a dot,
	// including the label), and resume the moment a click lands outside it.
	let section = document.querySelector(".landing-trivia");
	if (window.matchMedia("(hover: hover)").matches) {
		section.addEventListener("mouseenter", () => setPaused(true));
		section.addEventListener("mouseleave", () => setPaused(false));
	} else {
		document.addEventListener("click", e => setPaused(section.contains(e.target)));
	}

	wrap.appendChild(textEl);
	if (cards.length > 1) wrap.appendChild(dots);
	if (progress) wrap.appendChild(progress);
	applyTriviaCard(cards[0]);
	resetProgress();

	return wrap;
}

function buildSpotlight(data, versionIdx, phaseIdx, notes, elements) {
	let entry = data[versionIdx];
	let phase = entry.banner[phaseIdx];
	let frag = document.createDocumentFragment();

	let isRelease = character => {
		let charNotes = notes[character] || {};
		return !charNotes.preexisting && countAppearancesThrough(data, versionIdx, phaseIdx, character) === 1;
	};
	// A debut character leads the banner. Stable sort means two reruns (or
	// two debuts) keep versions.json's original order — this only ever reorders
	// when exactly one side is a genuine release.
	let fiveStars = [...listedNames(phase["5"])].sort((a, b) => Number(isRelease(b)) - Number(isRelease(a)));

	let fiveRow = document.createElement("div");
	fiveRow.className = "spotlight-fivecards";
	fiveStars.forEach(character => {
		fiveRow.appendChild(buildSpotlightFiveCard(character, data, versionIdx, phaseIdx, notes, elements));
	});
	frag.appendChild(fiveRow);

	let fours = listedNames(phase["4"]);
	if (fours && fours.length > 0) {
		let fourRow = document.createElement("div");
		fourRow.className = "spotlight-fourcards";
		fours.forEach(character => {
			fourRow.appendChild(buildSpotlightFourCard(character, data, versionIdx, phaseIdx, notes, elements));
		});
		frag.appendChild(fourRow);
	}

	return frag;
}

async function bootstrapLanding() {
	try {
		let [dataRes, charsRes, versionRes, triviaRes] = await Promise.all([
			fetch("data/versions.json"),
			fetch("data/characters.json"),
			fetch("data/majors.json"),
			fetch("data/trivia.json"),
		]);
		if (!dataRes.ok) throw new Error(`Failed to load versions.json: ${dataRes.status}`);
		if (!charsRes.ok) throw new Error(`Failed to load characters.json: ${charsRes.status}`);
		if (!versionRes.ok) throw new Error(`Failed to load majors.json: ${versionRes.status}`);
		if (!triviaRes.ok) throw new Error(`Failed to load trivia.json: ${triviaRes.status}`);
		let data = await dataRes.json();
		let { notes, elements } = unpackCharacters(await charsRes.json());
		let versionMeta = await versionRes.json();
		let triviaPool = await triviaRes.json();

		let now = previewNow();
		// Same liveBannerState() as the header live-dot and Timeline marker.
		// Falls back to data[0] only if nothing has launched yet (empty or
		// all-future versions.json) so the card still has something to show.
		let live = liveBannerState(data, now.getTime());
		let entry = live.entry || data[0];
		let versionIdx = data.indexOf(entry);
		let phaseIdx = live.entry ? live.phaseIdx : 0;
		let phaseStartDate = live.phaseStartDate || entry.date;

		document.getElementById("spotlightHeading").textContent = `Version ${entry.version} — Phase ${phaseIdx + 1}`;
		document.getElementById("spotlightSub").textContent = `Live since ${formatDate(phaseStartDate)}`;
		let staleEl = document.getElementById("spotlightStale");
		if (live.stale) {
			staleEl.textContent = "This might be old news by now — we may be behind on the latest update.";
			staleEl.hidden = false;
		}
		document.getElementById("spotlightCard").replaceWith(buildSpotlight(data, versionIdx, phaseIdx, notes, elements));

		let triviaCards = shuffle([
			...getAnniversaryCards(data, versionMeta, notes, now),
			...sampleTrivia(triviaPool, 3).map(text => ({ text })),
		]);
		document.getElementById("triviaTicker").replaceWith(buildTriviaTicker(triviaCards));

		// Same background recipe as the Timeline's per-version region art —
		// always the *current* region rather than a hardcoded image.
		let major = entry.version.split(".")[0];
		let meta = versionMeta[major];
		if (meta && meta.bgImage) {
			document.getElementById("landingBg").style.backgroundImage =
				`linear-gradient(rgba(7,7,12,0.78), rgba(7,7,12,0.9)), url(assets/regions/${meta.bgImage}.jpg)`;
		}
	} catch (err) {
		console.error(err);
		document.getElementById("spotlightCard").textContent = "Couldn't load the current banner.";
	}
}

bootstrapLanding();
