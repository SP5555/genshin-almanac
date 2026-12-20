import "../../shared/chrome.js";
import { faceImg, formatDate, onDelegatedActivate, namecardPath } from "../../shared/dom.js";
import { previewNow, liveBannerState } from "../../shared/dates.js";
import { buildCharacterDetails } from "../../shared/character-details.js";
import { loadJSON } from "../../shared/data.js";
import { createDetailDialog, initPanelGrabberDrag } from "../../shared/panel.js";
import { initCharSearch, initSearch, searchStrip } from "../../shared/search.js";
import { unpackCharacters, titlesFromVersions } from "../../shared/characters.js";
import { buildBannerHistory } from "../../shared/banner-history.js";
import { smoothScrollToEl } from "../../shared/scroll.js";

const detailDialog = createDetailDialog(document.getElementById("detailPanel"), document.getElementById("detailPanelBackdrop"));

var characterIndex = {};
var characterNotes = {};
let characterElements = {};
let bannersByVersion;
let appearanceDateRange;
var versionMeta = {};
var versionTitles = {};
var characterAliases = {};

function groupByMajor(data) {
	let groups = [];
	let byMajor = {};
	for (let i = 0; i < data.length; i++) {
		let entry = data[i];
		let major = entry.version.split(".")[0];
		if (!byMajor[major]) {
			byMajor[major] = { major, versions: [] };
			groups.push(byMajor[major]);
		}
		byMajor[major].versions.push(entry);
	}
	return groups;
}

function buildNode(banner) {
	let { version, phaseLabel, roster, isFiller, variant, five, four, allFour, fourStarCount } = banner;
	let card = document.createElement("div");
	card.className = "trail-node phase-card" + (isFiller ? " is-filler" : "") + (variant ? ` is-${variant}` : "");
	card.dataset.version = version;
	card.dataset.phaseLabel = phaseLabel;

	let badge = document.createElement(variant === "lightrace" ? "h4" : "div");
	badge.className = variant === "lightrace" ? "timeline-collection-title" : "phase-tag";
	badge.textContent = variant === "chronicled" ? "Chronicled Wish" : phaseLabel;
	card.appendChild(badge);

	if (variant === "chronicled") {
		let theme = document.createElement("h4");
		theme.className = "timeline-collection-title";
		theme.textContent = roster.theme;
		card.appendChild(theme);
	}

	let body = document.createElement("div");
	body.className = "phase-card-body";

	let fiveGroup = document.createElement("div");
	fiveGroup.className = "phase-five-group";
	let fiveUnits = [];
	for (let { name: character, rateDown, preexisting, isRelease, rerun } of five) {
		let unit = document.createElement("div");
		unit.className = "phase-five-unit char-trigger" + (isRelease ? " is-release" : "");
		unit.tabIndex = 0;
		unit.setAttribute("role", "button");
		unit.setAttribute("aria-label", `View ${character}'s appearance history`);
		unit.dataset.character = character;
		let avatarWrap = document.createElement("div");
		avatarWrap.className = "avatar-wrap avatar-wrap-lg" + (isRelease ? " is-release" : "");
		avatarWrap.appendChild(faceImg(character, "phase-face-lg" + (isRelease ? " is-release" : "")));
		unit.appendChild(avatarWrap);
		let namecard = document.createElement("img");
		namecard.className = "timeline-namecard";
		namecard.alt = "";
		namecard.loading = "lazy";
		namecard.decoding = "async";
		namecard.src = namecardPath(character);
		unit.appendChild(namecard);

		let text = document.createElement("div");
		text.className = "phase-five-text";
		let name = document.createElement("span");
		name.className = "char-name" + (isRelease ? " is-release" : "");
		name.textContent = character;
		text.appendChild(name);
		if (!preexisting) {
			let tag = document.createElement("span");
			tag.className = "rerun-tag" + (isRelease ? " is-first" : "");
			tag.textContent = isRelease ? "Release" : `Rerun ${rerun}`;
			text.appendChild(tag);
		}
		if (rateDown) {
			let poolTag = document.createElement("span");
			poolTag.className = "rate-down-tag";
			poolTag.textContent = "Rate-down";
			poolTag.title = "Not a truly exclusive/limited character — already available via the standard rate-down pool";
			text.appendChild(poolTag);
		}
		unit.appendChild(text);

		fiveUnits.push(unit);
	}

	fiveUnits.forEach(u => fiveGroup.appendChild(u));
	body.appendChild(fiveGroup);

	if (allFour) {
		let divider = document.createElement("div");
		divider.className = "phase-divider";
		body.appendChild(divider);
		let summary = document.createElement("div");
		summary.className = "phase-four-summary";
		summary.textContent = `Every 4-star character released so far (${fourStarCount})`;
		body.appendChild(summary);
	} else if (four.length > 0) {
		let divider = document.createElement("div");
		divider.className = "phase-divider";
		body.appendChild(divider);

		let fourGroup = document.createElement("div");
		fourGroup.className = "phase-four-group";
		let fourUnits = [];
		for (let { name: character, isRelease: isFourRelease } of four) {
			let row = document.createElement("div");
			row.className = "phase-four-unit char-trigger";
			row.tabIndex = 0;
			row.setAttribute("role", "button");
			row.setAttribute("aria-label", `View ${character}'s appearance history`);
			row.dataset.character = character;
			let avatarWrapSm = document.createElement("div");
			avatarWrapSm.className = "avatar-wrap avatar-wrap-sm" + (isFourRelease ? " is-release" : "");
			avatarWrapSm.appendChild(faceImg(character, "char-face-sm" + (isFourRelease ? " is-release" : "")));
			row.appendChild(avatarWrapSm);
			let name = document.createElement("span");
			name.className = "char-name" + (isFourRelease ? " is-release" : "");
			name.textContent = character;
			row.appendChild(name);
			fourUnits.push(row);
		}

		fourUnits.forEach(unit => fourGroup.appendChild(unit));
		body.appendChild(fourGroup);
	}

	card.appendChild(body);

	return card;
}

// Shareable query params on this page only (`?char=`, `?v=`). Always
// `replaceState` — a `pushState` overlay made Close = `history.back()`,
// which also restores the pre-open scroll and undoes `jumpToCard()`.
// Calendar's panel stack and `?date=` stay separate. Other params
// (`fakeDate`) are left untouched.
function setQueryParam(key, value) {
	let url = new URL(location.href);
	if (value == null || value === "") url.searchParams.delete(key);
	else url.searchParams.set(key, value);
	history.replaceState({ almanac: true }, "", url.pathname + url.search + url.hash);
}

function resolveCharacter(raw) {
	if (!raw) return null;
	if (characterIndex[raw]) return raw;
	let want = raw.toLowerCase().replace(/\s+/g, "");
	for (let name of Object.keys(characterIndex)) {
		if (name.toLowerCase().replace(/\s+/g, "") === want) return name;
		if ((characterAliases[name] || []).some(a => a.toLowerCase().replace(/\s+/g, "") === want)) return name;
	}
	return null;
}

function jumpToVersion(version, { instant = false } = {}) {
	let patch = document.getElementById(`patch-${version}`);
	let target = patch || document.getElementById(`v-section-${version}`);
	if (!target) return;
	smoothScrollToEl(target, { offset: -12, instant });
}

function openCharPanel(character, src = "ui", trigger) {
	let history = characterIndex[character];
	if (!history?.length) return;
	let view = buildCharacterDetails({
		name: character, history, rarity: history[0].rarity, notes: characterNotes[character] || {},
		element: characterElements[character],
		dateRange: appearanceDateRange, onJump: entry => jumpToCard(entry.version, entry.phaseLabel), actionLabel: "Jump to banner",
	});
	detailDialog.setView(view, character);
	detailDialog.show(trigger);

	if (src === "pop") return;
	setQueryParam("char", character);
}

function closeCharPanel() {
	detailDialog.hide();
}

function requestClosePanel() {
	if (!document.getElementById("detailPanel").classList.contains("is-open")) return;
	closeCharPanel();
	setQueryParam("char", null);
}

function onTimelinePopState() {
	let char = resolveCharacter(new URLSearchParams(location.search).get("char"));
	if (char) openCharPanel(char, "pop");
	else closeCharPanel();
}

function jumpToCard(version, phaseLabel, { instant = false } = {}) {
	let card = document.querySelector(
		`.phase-card[data-version="${CSS.escape(version)}"][data-phase-label="${CSS.escape(phaseLabel)}"]`
	);
	if (!card) {
		jumpToVersion(version, { instant });
		return;
	}
	smoothScrollToEl(card, { offset: -20, instant });
	card.classList.add("is-highlighted");
	setTimeout(() => card.classList.remove("is-highlighted"), 1800);
	setQueryParam("v", version);
	setQueryParam("phase", phaseLabel);
}

function applyUrlState() {
	let params = new URLSearchParams(location.search);
	let v = params.get("v");
	let char = resolveCharacter(params.get("char"));
	if (v && params.has("phase")) jumpToCard(v, params.get("phase"), { instant: true });
	else if (v) jumpToVersion(v, { instant: true });
	if (char) openCharPanel(char, "load");
}

function initCharPanel() {
	onDelegatedActivate(document.getElementById("timelineRoot"), ".char-trigger", trigger => openCharPanel(trigger.dataset.character, "ui", trigger));
	document.querySelectorAll(".timeline-detail-panel .detail-panel-close").forEach(button => {
		button.addEventListener("click", requestClosePanel);
	});
	document.getElementById("detailPanelBackdrop").addEventListener("click", requestClosePanel);
	document.addEventListener("keydown", e => {
		if (e.key === "Escape") requestClosePanel();
	});
	initPanelGrabberDrag(requestClosePanel);
	window.addEventListener("popstate", onTimelinePopState);
}

function buildMarkerCol(markerEl) {
	let col = document.createElement("div");
	col.className = "vt-marker-col";
	col.appendChild(markerEl);
	return col;
}

function buildMajorRow(group) {
	let row = document.createElement("div");
	row.className = "vt-row vt-major-row container";

	let marker = document.createElement("div");
	marker.className = "vt-major-marker";
	let number = document.createElement("span");
	number.textContent = group.major;
	marker.appendChild(number);
	row.appendChild(buildMarkerCol(marker));

	let content = document.createElement("div");
	content.className = "vt-content";

	let meta = versionMeta[group.major] || {};

	let title = document.createElement("h2");
	title.className = "vt-major-title";
	title.textContent = meta.region || `Version ${meta.label || group.major}`;
	content.appendChild(title);

	if (meta.tagline) {
		let tagline = document.createElement("div");
		tagline.className = "vt-major-tagline";
		tagline.textContent = meta.tagline;
		content.appendChild(tagline);
	}

	let range = document.createElement("div");
	range.className = "vt-major-range";
	let first = group.versions[0].version;
	let last = group.versions[group.versions.length - 1].version;
	range.textContent = first === last ? first : `${first} – ${last}`;
	content.appendChild(range);

	row.appendChild(content);
	return row;
}

function markPhaseLive(card) {
	card.classList.add("is-current-phase");
	let status = document.createElement("span");
	status.className = "live-status timeline-live-status";
	status.textContent = "Now live";
	card.querySelector(".phase-tag").append(" ", status);
}

function buildPatchRow(entry, releaseContent, isLive = false) {
	let version = entry.version;
	let row = document.createElement("div");
	row.className = "vt-row vt-patch-row container";
	row.id = `patch-${version}`;

	let marker = document.createElement("div");
	marker.className = "vt-patch-marker" + (isLive ? " is-live" : "");
	marker.textContent = version;
	row.appendChild(buildMarkerCol(marker));

	let content = document.createElement("div");
	content.className = "vt-content";

	let heading = document.createElement("div");
	heading.className = "vt-patch-heading";

	let titleText = versionTitles[version];
	if (titleText) {
		let titleEl = document.createElement("h3");
		titleEl.className = "vt-patch-title";
		titleEl.textContent = titleText;
		heading.appendChild(titleEl);
	}

	if (entry.date) {
		let dateEl = document.createElement("time");
		dateEl.className = "vt-patch-date";
		dateEl.dateTime = entry.date;
		dateEl.textContent = formatDate(entry.date);
		heading.appendChild(dateEl);
	}

	if (heading.childNodes.length) content.appendChild(heading);

	content.appendChild(releaseContent);
	row.appendChild(content);
	return row;
}

function buildCharacterPhases(entry, livePhase) {
	let phasesWrap = document.createElement("div");
	phasesWrap.className = "vt-phases";
	let banners = [...bannersByVersion.get(entry.version)].sort((a, b) => a.phaseIndex - b.phaseIndex);
	for (let banner of banners) {
		let card = buildNode(banner);
		if (banner.phaseIndex === livePhase && banner.variant !== "lightrace") markPhaseLive(card);
		phasesWrap.appendChild(card);
	}

	return phasesWrap;
}

function buildVersionBlock(group, buildRow) {
	let block = document.createElement("div");
	block.className = "vt-block";
	block.id = `v-section-${group.major}`;
	block.appendChild(buildMajorRow(group));
	for (const entry of group.versions) block.appendChild(buildRow(entry));
	return block;
}

function buildVersionNav(groups) {
	let nav = document.getElementById("versionNav");
	groups.forEach(group => {
		let meta = versionMeta[group.major] || {};
		let a = document.createElement("a");
		a.href = `#v-section-${group.major}`;
		a.dataset.label = meta.region ? `Version ${meta.label || group.major} — ${meta.region}` : `Version ${group.major}`;
		a.dataset.target = `v-section-${group.major}`;
		a.textContent = group.major;
		a.setAttribute("aria-label", a.dataset.label);
		nav.appendChild(a);
	});

	nav.addEventListener("click", e => {
		let a = e.target.closest("a[data-target]");
		if (!a) return;
		e.preventDefault();
		let target = document.getElementById(a.dataset.target);
		smoothScrollToEl(target, { offset: -12 });
		let major = a.dataset.target.replace("v-section-", "");
		setQueryParam("v", major);
		setQueryParam("phase", null);
	});
}

function initVersionPicker(data) {
	let picker = document.getElementById("timelineVersionPicker");
	let trigger = picker.querySelector("summary");
	let value = document.getElementById("timelineVersionValue");
	let options = picker.querySelector(".timeline-version-options");
	for (let entry of data) {
		let button = document.createElement("button");
		button.type = "button";
		button.className = "dropdown-row";
		let badge = document.createElement("span");
		badge.className = "timeline-version-badge";
		badge.textContent = entry.version;
		let text = document.createElement("span");
		text.className = "char-search-result-text";
		let title = document.createElement("span");
		title.className = "timeline-version-option-title";
		title.textContent = entry.title;
		text.appendChild(title);
		if (entry.label) {
			let label = document.createElement("span");
			label.className = "timeline-version-option-label";
			label.textContent = entry.label;
			text.appendChild(label);
		}
		button.append(badge, text);
		button.addEventListener("click", () => {
			value.textContent = entry.label || `Version ${entry.version}`;
			picker.open = false;
			trigger.focus({ preventScroll: true });
			jumpToVersion(entry.version);
			setQueryParam("v", entry.version);
			setQueryParam("phase", null);
		});
		options.appendChild(button);
	}
	picker.addEventListener("keydown", event => {
		if (event.key === "Escape" && picker.open) {
			event.preventDefault();
			event.stopPropagation();
			picker.open = false;
			trigger.focus({ preventScroll: true });
		} else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			picker.open = true;
			let buttons = [...options.children];
			let index = buttons.indexOf(document.activeElement);
			let next = event.key === "ArrowDown" ? Math.min(index + 1, buttons.length - 1)
				: index === -1 ? buttons.length - 1 : Math.max(0, index - 1);
			buttons[next]?.focus();
		}
	});
	picker.addEventListener("focusout", event => {
		if (!picker.contains(event.relatedTarget)) picker.open = false;
	});
	document.addEventListener("pointerdown", event => {
		if (!picker.contains(event.target)) picker.open = false;
	});
}

function init(data) {
	let groups = groupByMajor(data);
	initVersionPicker(data);
	let root = document.getElementById("timelineRoot");
	let majorBlocks = [];
	let now = previewNow().getTime();
	let live = liveBannerState(data, now);
	if (live.isLive) {
		let link = document.getElementById("timelineLiveLink");
		let version = live.entry.version;
		let phase = bannersByVersion.get(version).find(banner => !banner.variant && banner.phaseIndex === live.phaseIdx);
		if (phase) {
			link.href = `timeline.html?${new URLSearchParams({ v: version, phase: phase.phaseLabel })}`;
			link.textContent = `Jump to live banner · ${live.entry.label || `Version ${version}`} ↘`;
			link.hidden = false;
			link.addEventListener("click", event => {
				if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
				event.preventDefault();
				jumpToCard(version, phase.phaseLabel);
			});
		}
	}

	groups.forEach(group => {
		let block = buildVersionBlock(group, entry => {
			let livePhase = entry === live.entry && live.isLive ? live.phaseIdx : null;
			return buildPatchRow(entry, buildCharacterPhases(entry, livePhase), livePhase !== null);
		});
		root.appendChild(block);
		majorBlocks.push(block);
	});

	observeVersionNav(groups, majorBlocks);
}

function observeVersionNav(groups, majorBlocks) {
	buildVersionNav(groups);
	let navLinks = document.querySelectorAll("#versionNav a");
	let navObserver = new IntersectionObserver(entries => {
		entries.forEach(entry => {
			let link = document.querySelector(`#versionNav a[data-target="${entry.target.id}"]`);
			if (!link) return;
			if (entry.isIntersecting) {
				navLinks.forEach(l => l.removeAttribute("aria-current"));
				link.setAttribute("aria-current", "location");
				let major = entry.target.id.replace("v-section-", "");
				requestRegionBackground(major);
			}
		});
	}, { rootMargin: "-45% 0px -45% 0px", threshold: 0 });
	majorBlocks.forEach(block => navObserver.observe(block));
}

var wantedRegionMajor = null;
var shownRegionMajor = null;
var regionPhase = "idle"; // idle | out | in

function regionBgUrl(major) {
	let meta = versionMeta[major] || {};
	if (!meta.bgImage) return null;
	// Leading slash: a url() inside a custom property resolves against the
	// stylesheet that consumes var(), not the page. This site is served
	// from the origin root, so /assets/... does not depend on where the CSS lives.
	return `linear-gradient(rgba(7,7,12,0.78), rgba(7,7,12,0.9)), url(/assets/regions/${meta.bgImage}.jpg)`;
}

function regionLayer() {
	return document.getElementById("regionBg");
}

function preloadRegion(major) {
	let meta = versionMeta[major] || {};
	if (!meta.bgImage) return;
	let img = new Image();
	img.src = `assets/regions/${meta.bgImage}.jpg`;
}

function regionReduceMotion() {
	return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Fade the current photo to the starfield, then fade in whichever region
// matches the *then*-current scroll position. Never crossfade two photos —
// flying through the whole timeline used to flash every region in sequence.
function requestRegionBackground(major) {
	if (!regionBgUrl(major)) return;
	wantedRegionMajor = major;
	preloadRegion(major);
	if (regionPhase === "idle") {
		if (wantedRegionMajor === shownRegionMajor) return;
		if (shownRegionMajor === null) startRegionFadeIn();
		else startRegionFadeOut();
	} else if (regionPhase === "in" && wantedRegionMajor !== shownRegionMajor) {
		startRegionFadeOut();
	}
}

function regionOpacity() {
	return parseFloat(getComputedStyle(regionLayer()).opacity);
}

function startRegionFadeOut() {
	let layer = regionLayer();
	if (regionReduceMotion() || regionOpacity() < 0.01) {
		layer.classList.remove("is-active");
		onRegionBlack();
		return;
	}
	regionPhase = "out";
	layer.classList.remove("is-active");
}

function startRegionFadeIn() {
	let url = regionBgUrl(wantedRegionMajor);
	if (!url) {
		regionPhase = "idle";
		shownRegionMajor = null;
		return;
	}
	let layer = regionLayer();
	layer.style.setProperty("--region-url", url);
	shownRegionMajor = wantedRegionMajor;
	if (regionReduceMotion()) {
		layer.classList.add("is-active");
		regionPhase = "idle";
		return;
	}
	regionPhase = "in";
	// Drop is-active first so a same-frame interrupt (fade-in started at
	// opacity 0, then wanted changed) still restarts the 0→1 transition.
	layer.classList.remove("is-active");
	layer.offsetHeight;
	layer.classList.add("is-active");
}

function onRegionBlack() {
	shownRegionMajor = null;
	startRegionFadeIn();
}

function onRegionTransitionEnd(e) {
	if (e.propertyName !== "opacity") return;
	if (e.target !== regionLayer()) return;
	// ::after also transitions opacity; that event fires on this element
	// with pseudoElement set. The black-frame handoff keys off the photo
	// layer itself, not the blur overlay.
	if (e.pseudoElement) return;
	let opacity = regionOpacity();
	if (regionPhase === "out") {
		if (opacity > 0.05) return;
		onRegionBlack();
	} else if (regionPhase === "in") {
		if (opacity < 0.95) return;
		regionPhase = "idle";
		if (wantedRegionMajor !== shownRegionMajor) startRegionFadeOut();
	}
}

function initRegionBackground() {
	regionLayer().addEventListener("transitionend", onRegionTransitionEnd);
}

export async function bootstrap() {
	if (new URLSearchParams(location.search).get("view") === "artifacts") {
		await bootstrapArtifacts();
		return;
	}
	try {
		let [data, characters, phases, majors] = await Promise.all([
			loadJSON("data/versions.json"),
			loadJSON("data/characters.json"),
			loadJSON("data/phase-overrides.json"),
			loadJSON("data/majors.json").catch(() => ({})),
		]);
		if (!data.length) throw new Error("No banner history");
		let unpacked = unpackCharacters(characters);
		characterNotes = unpacked.notes;
		characterElements = unpacked.elements;
		let history = buildBannerHistory(data, characterNotes, phases);
		characterIndex = history.appearances;
		bannersByVersion = history.byVersion;
		appearanceDateRange = history.dateRange;
		versionMeta = majors;
		versionTitles = titlesFromVersions(data);
		characterAliases = unpacked.aliases;

		initRegionBackground();
		init(data);
		initCharPanel();
		initCharSearch(() => Object.keys(characterIndex), characterAliases, openCharPanel);
		applyUrlState();
	} catch (err) {
		console.error(err);
		document.querySelector(".timeline-tools").hidden = true;
		let root = document.getElementById("timelineRoot");
		root.setAttribute("role", "alert");
		root.textContent = "Banner history couldn’t load. Refresh to try again.";
	}
}

async function bootstrapArtifacts() {
	const { buildArtifactRelease, buildArtifactDetails } = await import("./artifact-timeline.js");
	const [versions, artifacts, majors] = await Promise.all([
		loadJSON("data/versions.json"), loadJSON("data/artifacts.json"), loadJSON("data/majors.json"),
	]);
	const data = versions;
	versionMeta = majors;
	versionTitles = titlesFromVersions(versions);
	document.querySelector('[data-timeline-view="characters"]').removeAttribute("aria-current");
	document.querySelector('[data-timeline-view="artifacts"]').setAttribute("aria-current", "page");
	document.querySelector(".timeline-subtitle").textContent = "Discover the artifact sets introduced in Teyvat, from the first adventure to the latest update.";
	document.querySelector("#charSearch").classList.add("artifact-search");
	const searchInput = document.getElementById("charSearchInput");
	searchInput.placeholder = "Search sets or pieces…";
	searchInput.setAttribute("aria-label", "Search artifact sets or pieces");
	const root = document.getElementById("timelineRoot");
	const panel = document.getElementById("detailPanel");
	const close = () => {
		detailDialog.hide();
		setQueryParam("artifact", null);
	};
	function open(set) {
		const version = data.find(entry => entry.version === set.version);
		detailDialog.setView(buildArtifactDetails(set, version), set.name);
		detailDialog.show();
		setQueryParam("artifact", set.id);
	}
	const setsByName = new Map(artifacts.map(set => [set.name, set]));
	const pieceNames = Object.fromEntries(artifacts.map(set => [set.name, set.pieces.map(piece => piece.name)]));
	initSearch(() => [...setsByName.keys()], pieceNames, name => open(setsByName.get(name)), {
		label: "Matching artifact sets",
		imageFor(name, query) {
			const pieces = setsByName.get(name).pieces;
			const piece = pieces.find(piece => searchStrip(piece.name).includes(query)) || pieces[0];
			const image = document.createElement("img");
			image.className = "char-search-avatar artifact-search-icon";
			image.src = `assets/artifacts/${piece.image}`;
			image.alt = "";
			return image;
		},
	});
	for (const button of panel.querySelectorAll(".detail-panel-close")) {
		button.setAttribute("aria-label", "Close artifact details");
		button.addEventListener("click", close);
	}
	document.getElementById("detailPanelBackdrop").addEventListener("click", close);
	document.addEventListener("keydown", event => { if (event.key === "Escape") close(); });
	initPanelGrabberDrag(close);
	initVersionPicker(data);
	const groups = groupByMajor(data);
	const blocks = groups.map(group => buildVersionBlock(group, entry =>
		buildPatchRow(entry, buildArtifactRelease(artifacts.filter(set => set.version === entry.version), open))));
	root.append(...blocks);
	initRegionBackground();
	observeVersionNav(groups, blocks);
	const params = new URLSearchParams(location.search);
	if (params.has("v")) jumpToVersion(params.get("v"), { instant: true });
	const selected = artifacts.find(set => String(set.id) === params.get("artifact"));
	if (selected) open(selected);
}
