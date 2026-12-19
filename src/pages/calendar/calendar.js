import "../../shared/chrome.js";
import { faceImg, joinNames, onDelegatedActivate, namecardPath } from "../../shared/dom.js";
import { previewNow } from "../../shared/dates.js";
import { swapWithFade, createDetailDialog, initPanelGrabberDrag } from "../../shared/panel.js";
import { buildCharacterDetails } from "../../shared/character-details.js";
import { loadJSON } from "../../shared/data.js";
import { initCharSearch } from "../../shared/search.js";
import { unpackCharacters, titlesFromVersions } from "../../shared/characters.js";
import { buildBannerHistory } from "../../shared/banner-history.js";
import { smoothScrollToEl } from "../../shared/scroll.js";

// Year-view calendar — the same banner history as a spreadsheet-shaped grid
// instead of a line. Three event layers are plotted: version launches,
// character debuts, and birthdays.
const CALENDAR_MIN_YEAR = 2020; // 1.0's real launch year
// Sunday-first (matches Date.getDay()'s native order) — not the Monday-first
// convention clocks.js uses, which is specific to Genshin's reset schedule.
const CALENDAR_WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
// Month view has real room for these — the compact 12-card grid doesn't.
const CALENDAR_WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Relative to previewNow(), not hardcoded, so the ?fakeDate= dev override
// can exercise the upper bound too.
function calendarMaxYear() {
	return previewNow().getFullYear() + 1;
}

function clampYear(year) {
	return Math.min(calendarMaxYear(), Math.max(CALENDAR_MIN_YEAR, year));
}

// One `date` param: year, month, or day (jump + open the panel). `year=` still
// reads for old bookmarks, then rewrite drops it. fakeDate stays separate
// — that's "what time it is", not "where you're looking."
function parseCalendarDateParam(raw) {
	if (!raw) return null;
	let m = String(raw).match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
	if (!m) return null;
	let year = clampYear(parseInt(m[1], 10));
	let month = m[2] != null ? parseInt(m[2], 10) - 1 : null;
	let day = m[3] != null ? parseInt(m[3], 10) : null;
	if (month != null && (month < 0 || month > 11)) {
		month = null;
		day = null;
	}
	if (day != null) {
		let dim = new Date(year, month + 1, 0).getDate();
		if (day < 1 || day > dim) day = null;
	}
	return { year, month, day };
}

function calendarDateParam() {
	if (panelStack[0] && panelStack[0].type === "day") return panelStack[0].isoDate;
	if (viewMode === "month" && currentMonth !== undefined) return `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}`;
	return String(currentYear);
}

function syncCalendarUrl() {
	let url = new URL(location.href);
	url.searchParams.delete("year");
	url.searchParams.set("date", calendarDateParam());
	history.replaceState(null, "", url.pathname + url.search + url.hash);
}

// "YYYY-MM-DD" -> version string. Built once at bootstrap.
let versionLaunches = new Map();
// Major version ("6", "7", ...) -> {region, bgImage, ...}, for the day
// panel's region-art header.
let versionMeta = {};
let versionTitles = {};
let debutsByDate = new Map();

// Character name -> element, for the day-panel card's element icon.
let characterElements = {};
// Character name -> "5"/"4" (first sighting is authoritative).
let characterRarity = {};
// "MM-DD" -> "YYYY-MM-DD" per character, characterBirthdays inverted for
// direct lookup. Feb 29 needs no special-casing — buildMonthCard only ever
// creates that cell in real leap years.
let birthdaysByMonthDay = new Map();
// First regular banner date or launch date for preexisting characters.
let characterDebutDate = {};
// character-notes flags now live on characters.json — kept at module scope since
// renderCharacterPanel() needs it too, not just the build functions below.
let characterNotes = {};
// Character name -> array of alternate names, for the shared char-search
// (see initCharSearch() in src/shared/search.js — same data Timeline's search uses).
let characterAliases = {};
// Derived once from the shared banner history at startup.
let characterAppearances = {};
let appearanceDateRange;
let bannersByDate = new Map();

function buildBirthdaysByMonthDay(birthdays) {
	let map = new Map();
	for (let name of Object.keys(birthdays)) {
		let monthDay = birthdays[name];
		if (!map.has(monthDay)) map.set(monthDay, []);
		map.get(monthDay).push(name);
	}
	return map;
}

function getBirthdaysForDate(isoDate) {
	let names = birthdaysByMonthDay.get(isoDate.slice(5));
	if (!names) return null;
	let filtered = names.filter(name => isoDate >= (characterDebutDate[name] ?? "9999-99-99"));
	return filtered.length > 0 ? filtered : null;
}

async function loadCalendarData() {
	let [data, majors, characters, phaseNotes] = await Promise.all([
		loadJSON("data/versions.json"), loadJSON("data/majors.json").catch(() => ({})),
		loadJSON("data/characters.json"), loadJSON("data/phase-overrides.json"),
	]);
	if (!data.length) throw new Error("No banner history");
	let unpacked = unpackCharacters(characters);
	let history = buildBannerHistory(data, unpacked.notes, phaseNotes);
	versionLaunches = new Map(data.map(entry => [entry.date, entry.version]));
	versionMeta = majors;
	versionTitles = titlesFromVersions(data);
	characterNotes = unpacked.notes;
	characterElements = unpacked.elements;
	characterAliases = unpacked.aliases;
	birthdaysByMonthDay = buildBirthdaysByMonthDay(unpacked.birthdays);
	characterAppearances = history.appearances;
	appearanceDateRange = history.dateRange;
	characterRarity = Object.fromEntries(Object.entries(history.appearances).map(([name, entries]) => [name, entries[0].rarity]));
	characterDebutDate = history.firstRegularDates;
	debutsByDate = history.debutsByDate;
	bannersByDate = history.byDate;
}

const fullDate = new Intl.DateTimeFormat("en-US", { dateStyle: "full" });

function describeDate(cell, top, isoDate, { debuts, banners, birthdayNames, launchVersion }) {
	let markers = document.createElement("span");
	markers.className = "calendar-day-markers";
	markers.setAttribute("aria-hidden", "true");
	let descriptions = [fullDate.format(new Date(isoDate + "T00:00:00"))];
	if (launchVersion) descriptions.push(`Version ${launchVersion} launch`);
	for (let [type, present, description] of [
		["five", debuts?.five.length, "5-star debut"],
		["four", debuts?.four.length, "4-star debut"],
		["banner", !debuts && banners, "Banner without debut"],
		["birthday", birthdayNames, "Birthday"],
	]) {
		if (!present) continue;
		let dot = document.createElement("span");
		dot.className = `calendar-day-marker-dot is-${type}`;
		markers.appendChild(dot);
		descriptions.push(description);
	}
	if (markers.childElementCount) top.appendChild(markers);
	cell.setAttribute("aria-label", descriptions.join(", "));
}

function buildMonthCard(year, month, today) {
	let card = document.createElement("div");
	card.className = "calendar-month-card";
	// Lets jumpToDate()/jumpToToday() find this month's card by month index.
	card.dataset.month = month;

	let header = document.createElement("div");
	header.className = "calendar-month-header";
	let title = document.createElement("h2");
	title.className = "calendar-month-title";
	title.textContent = new Date(year, month, 1).toLocaleDateString("en-US", { month: "long" });
	header.appendChild(title);

	let openMonth = document.createElement("button");
	openMonth.type = "button";
	openMonth.className = "calendar-open-month";
	openMonth.setAttribute("aria-label", `Open ${title.textContent} ${year} in month view`);
	openMonth.textContent = "↗";
	openMonth.addEventListener("click", () => {
		currentMonth = month;
		setViewMode("month");
		monthStrip.children[month].focus({ preventScroll: true });
		smoothScrollToEl(document.querySelector(".calendar-toolbar"), { offset: -12 });
	});
	header.appendChild(openMonth);
	card.appendChild(header);

	let weekdayRow = document.createElement("div");
	weekdayRow.className = "calendar-weekday-row";
	CALENDAR_WEEKDAY_LETTERS.forEach(letter => {
		let el = document.createElement("span");
		el.className = "calendar-weekday-letter";
		el.textContent = letter;
		weekdayRow.appendChild(el);
	});
	card.appendChild(weekdayRow);

	let dayGrid = document.createElement("div");
	dayGrid.className = "calendar-day-grid";
	// getDay() is already Sunday-first — matches CALENDAR_WEEKDAY_LETTERS directly.
	let firstWeekday = new Date(year, month, 1).getDay();
	let daysInMonth = new Date(year, month + 1, 0).getDate(); // day 0 of next month = last day of this one

	for (let i = 0; i < firstWeekday; i++) {
		let blank = document.createElement("div");
		blank.className = "calendar-day-cell is-empty";
		dayGrid.appendChild(blank);
	}
	for (let day = 1; day <= daysInMonth; day++) {
		let cell = document.createElement("div");
		cell.className = "calendar-day-cell is-clickable";
		cell.tabIndex = -1;
		cell.setAttribute("role", "button");
		if (today.getFullYear() === year && today.getMonth() === month && today.getDate() === day) {
			cell.classList.add("is-today");
			cell.setAttribute("aria-current", "date");
		}
		// Number + dots share one row (glued together) rather than the dots
		// floating in the opposite corner — a corner-positioned dot read as
		// belonging to the wrong day at this cell width.
		let top = document.createElement("span");
		top.className = "calendar-day-top";
		let num = document.createElement("span");
		num.className = "calendar-day-number";
		num.textContent = String(day);
		top.appendChild(num);

		let isoDate = toIsoDate(new Date(year, month, day));
		cell.dataset.date = isoDate;
		let launchVersion = versionLaunches.get(isoDate);
		if (launchVersion) {
			cell.classList.add("has-event");
			let label = document.createElement("span");
			label.className = "calendar-day-event";
			label.textContent = launchVersion;
			cell.appendChild(label);
		}

		describeDate(cell, top, isoDate, {
			debuts: debutsByDate.get(isoDate), banners: bannersByDate.get(isoDate),
			birthdayNames: getBirthdaysForDate(isoDate), launchVersion,
		});

		cell.appendChild(top);
		dayGrid.appendChild(cell);
	}

	card.appendChild(dayGrid);
	return card;
}

function renderCalendarYear(year) {
	let grid = document.getElementById("calendarMonthGrid");
	grid.classList.remove("is-month-mode");
	grid.replaceChildren();
	let today = previewNow();
	for (let month = 0; month < 12; month++) {
		grid.appendChild(buildMonthCard(year, month, today));
	}
}

// One large month instead of 12 small cards — same weekday-row/day-grid
// shape as buildMonthCard's, just building buildBigDayCell()s and with no
// card/title wrapper (the month name+year already lives in the
// month-stepper's own label).
function renderCalendarMonth(year, month) {
	let grid = document.getElementById("calendarMonthGrid");
	grid.classList.add("is-month-mode");
	grid.replaceChildren();
	let today = previewNow();

	// Same glass-card language as the compact grid's 12 small cards — one
	// big one instead of 12, filling the same container width they
	// collectively did.
	let card = document.createElement("div");
	card.className = "calendar-month-card is-big";

	let weekdayRow = document.createElement("div");
	weekdayRow.className = "calendar-weekday-row";
	CALENDAR_WEEKDAY_NAMES.forEach(name => {
		let el = document.createElement("span");
		el.className = "calendar-weekday-letter";
		el.textContent = name;
		weekdayRow.appendChild(el);
	});
	card.appendChild(weekdayRow);

	let dayGrid = document.createElement("div");
	dayGrid.className = "calendar-day-grid";
	let firstWeekday = new Date(year, month, 1).getDay();
	let daysInMonth = new Date(year, month + 1, 0).getDate();
	for (let i = 0; i < firstWeekday; i++) {
		let blank = document.createElement("div");
		blank.className = "calendar-day-cell is-big is-empty";
		dayGrid.appendChild(blank);
	}
	for (let day = 1; day <= daysInMonth; day++) {
		dayGrid.appendChild(buildBigDayCell(year, month, day, today));
	}
	card.appendChild(dayGrid);

	grid.appendChild(card);
}

// Month view's enlarged cell — same per-day data/dot logic as
// buildMonthCard, plus real text where the compact grid only has room for
// a dot: a debut gets its version+phase badge and character names spelled
// out (5-star gold, 4-star dim); a banner with no real debut (rerun/
// Chronicled/Lightrace) gets the badge alone, keeping the same "quiet, not
// the headline" restraint as the .is-banner dot it pairs with — full
// rosters stay one click away in the day panel either way. Root keeps
// .calendar-day-cell.is-clickable so the existing delegated listener in
// initDayPanel() (bound to #calendarMonthGrid) picks it up with no new
// wiring.
function buildBigDayCell(year, month, day, today) {
	let cell = document.createElement("div");
	cell.className = "calendar-day-cell is-big is-clickable";
	cell.tabIndex = -1;
	cell.setAttribute("role", "button");
	if (today.getFullYear() === year && today.getMonth() === month && today.getDate() === day) {
		cell.classList.add("is-today");
		cell.setAttribute("aria-current", "date");
	}

	let top = document.createElement("span");
	top.className = "calendar-day-top";
	let num = document.createElement("span");
	num.className = "calendar-day-number";
	num.textContent = String(day);
	top.appendChild(num);

	let isoDate = toIsoDate(new Date(year, month, day));
	cell.dataset.date = isoDate;
	let debuts = debutsByDate.get(isoDate);
	let banners = bannersByDate.get(isoDate);
	let birthdayNames = getBirthdaysForDate(isoDate);
	let launchVersion = versionLaunches.get(isoDate);
	if (launchVersion) cell.classList.add("has-launch");

	describeDate(cell, top, isoDate, { debuts, banners, birthdayNames, launchVersion });
	cell.appendChild(top);

	if (debuts || banners) cell.classList.add("has-event");

	if (debuts || banners || birthdayNames || launchVersion) {
		let body = document.createElement("div");
		body.className = "calendar-day-body";
		if (launchVersion) {
			let launch = document.createElement("strong");
			launch.className = "calendar-agenda-launch";
			launch.textContent = versionTitles[launchVersion] || `Version ${launchVersion} launch`;
			body.appendChild(launch);
		}

		if (debuts) {
			let badge = document.createElement("span");
			badge.className = "calendar-day-badge";
			badge.textContent = `${debuts.version} · ${debuts.phaseLabel}`;
			body.appendChild(badge);

			if (debuts.five.length > 0) {
				let line = document.createElement("span");
				line.className = "calendar-day-five-line";
				line.textContent = joinNames(debuts.five.map(d => d.name));
				body.appendChild(line);
			}
			if (debuts.four.length > 0) {
				let line = document.createElement("span");
				line.className = "calendar-day-four-line";
				line.textContent = joinNames(debuts.four.map(d => d.name));
				body.appendChild(line);
			}
		} else if (banners) {
			let plainBanner = banners.find(b => !b.variant);
			if (plainBanner) {
				let badge = document.createElement("span");
				badge.className = "calendar-day-badge";
				badge.textContent = `${plainBanner.version} · ${plainBanner.phaseLabel}`;
				body.appendChild(badge);
			}
		}

		// Chronicled/Lightrace share their parent phase’s date and appear regardless of what
		// the debuts/plainBanner branch above already rendered, or a
		// Chronicled/Lightrace Wish would be entirely invisible on the
		// (very common) date it shares with a real debut. Theme left off
		// ("Chronicled Wish", not "...— Mondstadt") to keep the pill short;
		// full detail is one click away in the day panel either way.
		if (banners) {
			banners.filter(b => b.variant).forEach(variantBanner => {
				let badge = document.createElement("span");
				badge.className = "calendar-day-badge is-" + variantBanner.variant;
				badge.textContent = variantBanner.variant === "chronicled" ? "Chronicled Wish" : "Lightrace Wish";
				body.appendChild(badge);
			});
		}

		if (birthdayNames) {
			let name = document.createElement("span");
			name.className = "calendar-day-bday-name";
			name.textContent = joinNames(birthdayNames);
			body.appendChild(name);
			let caption = document.createElement("span");
			caption.className = "calendar-day-bday-caption";
			caption.textContent = birthdayNames.length === 1 ? "Birthday" : "Birthdays";
			body.appendChild(caption);
		}

		cell.appendChild(body);
	}

	return cell;
}

let currentYear;
let currentMonth;
let viewMode = "year";
const yearPicker = document.getElementById("calendarYearPicker");
const monthStrip = document.getElementById("calendarMonthStrip");
const toolbar = document.querySelector(".calendar-toolbar");
const previousPeriod = document.getElementById("previousPeriod");
const nextPeriod = document.getElementById("nextPeriod");

function revealSelectedMonth(button) {
	let rail = monthStrip.getBoundingClientRect();
	let tile = button.getBoundingClientRect();
	if (tile.left < rail.left || tile.right > rail.right) {
		monthStrip.scrollLeft += tile.left - rail.left - (rail.width - tile.width) / 2;
	}
}

function updateCalendarToolbar() {
	let monthMode = viewMode === "month";
	yearPicker.value = currentYear;
	previousPeriod.disabled = currentYear <= CALENDAR_MIN_YEAR && (!monthMode || currentMonth === 0);
	nextPeriod.disabled = currentYear >= calendarMaxYear() && (!monthMode || currentMonth === 11);
	previousPeriod.setAttribute("aria-label", monthMode ? "Previous month" : "Previous year");
	nextPeriod.setAttribute("aria-label", monthMode ? "Next month" : "Next year");
	toolbar.querySelectorAll("[data-view]").forEach(button => {
		button.setAttribute("aria-pressed", String(button.dataset.view === viewMode));
	});
	let now = previewNow();
	let launchMonths = new Set(
		[...versionLaunches.keys()].filter(date => date.startsWith(`${currentYear}-`))
			.map(date => Number(date.slice(5, 7)) - 1)
	);
	[...monthStrip.children].forEach((button, month) => {
		let isSelected = month === currentMonth;
		let isCurrent = currentYear === now.getFullYear() && month === now.getMonth();
		button.setAttribute("aria-pressed", String(isSelected));
		if (isCurrent) button.setAttribute("aria-current", "date");
		else button.removeAttribute("aria-current");
		button.classList.toggle("has-launch", launchMonths.has(month));
		button.setAttribute("aria-label", `${button.dataset.name}${launchMonths.has(month) ? ", version launch" : ""}`);
		if (isSelected) revealSelectedMonth(button);
	});
}

function renderCalendar() {
	if (viewMode === "month") renderCalendarMonth(currentYear, currentMonth);
	else renderCalendarYear(currentYear);
	updateCalendarToolbar();
	updateDateTabStop();
}

function setYear(year) {
	currentYear = clampYear(year);
	if (viewMode === "year") currentMonth = undefined;
	renderCalendar();
	syncCalendarUrl();
}

function setMonth(year, month) {
	currentYear = clampYear(year + Math.floor(month / 12));
	currentMonth = (month % 12 + 12) % 12;
	renderCalendar();
	syncCalendarUrl();
}

function setViewMode(mode) {
	if (mode === viewMode) return;
	viewMode = mode;
	if (viewMode === "month" && currentMonth === undefined) {
		let now = previewNow();
		currentMonth = currentYear === now.getFullYear() ? now.getMonth() : 0;
	}
	renderCalendar();
	syncCalendarUrl();
}

function stepPeriod(direction) {
	if (viewMode === "month") setMonth(currentYear, currentMonth + direction);
	else setYear(currentYear + direction);
}

function initCalendarToolbar() {
	for (let year = CALENDAR_MIN_YEAR; year <= calendarMaxYear(); year++) {
		yearPicker.add(new Option(String(year), String(year)));
	}
	for (let month = 0; month < 12; month++) {
		let date = new Date(CALENDAR_MIN_YEAR, month, 1);
		let button = document.createElement("button");
		button.type = "button";
		button.className = "calendar-month-tick";
		button.textContent = date.toLocaleDateString("en-US", { month: "short" });
		button.dataset.name = date.toLocaleDateString("en-US", { month: "long" });
		button.addEventListener("click", () => {
			if (viewMode === "month") setMonth(currentYear, month);
			else {
				currentMonth = month;
				updateCalendarToolbar();
				let card = document.querySelector(`.calendar-month-card[data-month="${month}"]`);
				let title = card.querySelector(".calendar-month-title");
				title.tabIndex = -1;
				title.focus({ preventScroll: true });
				updateDateTabStop(card.querySelector(".calendar-day-cell.is-today") || card.querySelector(".calendar-day-cell.is-clickable"));
				smoothScrollToEl(card, { offset: -16 });
			}
		});
		monthStrip.appendChild(button);
	}
	previousPeriod.addEventListener("click", () => stepPeriod(-1));
	nextPeriod.addEventListener("click", () => stepPeriod(1));
	yearPicker.addEventListener("change", () => setYear(Number(yearPicker.value)));
	toolbar.querySelectorAll("[data-view]").forEach(button => {
		button.addEventListener("click", () => setViewMode(button.dataset.view));
	});
	toolbar.querySelector(".calendar-today-btn").addEventListener("click", jumpToToday);
	toolbar.hidden = false;
}

// ---------- day detail panel ----------
// Reuses the shared detail-panel component from timeline.html/timeline.js
// (style.css) rather than building a second popup/bottom-sheet from scratch.

// Regular wishes show the same namecard layout for new and returning
// characters. Rarity controls the card size; release controls its glow.
function buildCharacterCard(entry, size, isDebut) {
	let name = entry.name;
	let isFive = size === "five";
	let card = document.createElement("div");
	card.className = `calendar-day-card is-${size}` + (isDebut ? " is-release" : "");
	card.dataset.character = name;
	card.tabIndex = 0;
	card.setAttribute("role", "button");
	card.setAttribute("aria-label", `View ${name}'s appearance history`);

	let art = document.createElement("div");
	art.className = "calendar-day-card-art";
	art.dataset.pageArt = "";
	art.style.backgroundImage = `url(${namecardPath(name)})`;
	card.appendChild(art);

	let scrim = document.createElement("div");
	scrim.className = "calendar-day-card-scrim";
	card.appendChild(scrim);

	let avatarWrap = document.createElement("div");
	avatarWrap.className = "avatar-wrap " + (isFive ? "avatar-wrap-lg" : "avatar-wrap-sm") + (isDebut ? " is-release" : "");
	avatarWrap.appendChild(faceImg(name, (isFive ? "phase-face-lg" : "char-face-sm") + (isDebut ? " is-release" : "")));
	card.appendChild(avatarWrap);

	let info = document.createElement("div");
	info.className = "calendar-day-card-info";
	let nameEl = document.createElement("span");
	nameEl.className = "calendar-day-card-name";
	nameEl.textContent = name;
	info.appendChild(nameEl);

	let badgesWrap = document.createElement("div");
	badgesWrap.className = "calendar-day-card-badges";
	if (isDebut || (isFive && !entry.preexisting)) badgesWrap.appendChild(appearanceTag(entry, isDebut));
	if (entry.rateDown) badgesWrap.appendChild(rateDownTag());
	let element = characterElements[name];
	if (element) {
		let elIcon = document.createElement("img");
		elIcon.className = "calendar-day-card-element";
		elIcon.src = `assets/elements/${element.toLowerCase()}.svg`;
		elIcon.alt = element;
		elIcon.title = element;
		badgesWrap.appendChild(elIcon);
	}
	info.appendChild(badgesWrap);
	card.appendChild(info);

	return card;
}

function buildCalendarCharacterView(name) {
	return buildCharacterDetails({
		name, history: characterAppearances[name] || [], rarity: characterRarity[name],
		element: characterElements[name],
		notes: characterNotes[name] || {}, dateRange: appearanceDateRange, onJump: entry => jumpToDate(entry.date), actionLabel: "Jump to date",
	});
}

// Birthdays sit in a wrapped row of portraits, with a birthday-colored
// ring regardless of the character's rarity.
function buildBirthdayChip(name) {
	let chip = document.createElement("div");
	chip.className = "calendar-birthday-chip";
	chip.dataset.character = name;
	chip.tabIndex = 0;
	chip.setAttribute("role", "button");
	chip.setAttribute("aria-label", `View ${name}'s appearance history`);
	chip.appendChild(faceImg(name, "calendar-birthday-face"));
	let nameEl = document.createElement("span");
	nameEl.className = "calendar-birthday-name";
	nameEl.textContent = name;
	chip.appendChild(nameEl);
	return chip;
}

function buildDayLineup(banner, debuts) {
	let card = document.createElement("article");
	card.className = "calendar-lineup" + (banner.variant ? ` is-${banner.variant}` : "");

	let header = document.createElement("div");
	header.className = "calendar-lineup-heading";
	let title = document.createElement("h4");
	title.textContent = `Version ${banner.version} · ${banner.phaseLabel}`;
	let link = document.createElement("a");
	link.className = "calendar-panel-date-link";
	link.href = `timeline.html?${new URLSearchParams({ v: banner.version, phase: banner.phaseLabel })}`;
	link.textContent = "Timeline ↗";
	link.setAttribute("aria-label", `View version ${banner.version}, ${banner.phaseLabel} in Timeline`);
	header.append(title, link);
	card.appendChild(header);

	let debutNames = new Set(debuts?.version === banner.version && debuts.phaseLabel === banner.phaseLabel
		? [...debuts.five, ...debuts.four].map(entry => entry.name) : []);

	for (let [entries, size] of [[banner.five, "five"], [banner.four, "four"]]) {
		if (!entries.length) continue;
		let group = document.createElement("div");
		group.className = `calendar-lineup-roster is-${size}`;
		if (banner.variant) {
			entries.forEach(entry => group.appendChild(buildPhaseUnit(entry, size)));
		} else {
			group.classList.add("calendar-lineup-cards");
			let caption = document.createElement("p");
			caption.className = "calendar-lineup-rarity";
			caption.textContent = size === "five" ? "5-star" : "4-star";
			let cards = document.createElement("div");
			cards.className = "calendar-lineup-card-grid";
			entries.forEach(entry => cards.appendChild(buildCharacterCard(entry, size, entry.isRelease || debutNames.has(entry.name))));
			group.append(caption, cards);
		}
		card.appendChild(group);
	}

	if (banner.allFour) {
		let summary = document.createElement("p");
		summary.className = "calendar-lineup-summary";
		summary.textContent = `Every 4-star character released so far (${banner.fourStarCount})`;
		card.appendChild(summary);
	}

	return card;
}

// Each compact Wish unit is clickable, same as the regular cards and
// birthday chips — delegated on the dialog’s view slot.
function buildPhaseUnit(entry, size) {
	let isFive = size === "five";
	let unit = document.createElement("div");
	unit.className = (isFive ? "phase-five-unit" : "phase-four-unit") + " char-trigger";
	unit.dataset.character = entry.name;
	unit.tabIndex = 0;
	unit.setAttribute("role", "button");
	unit.setAttribute("aria-label", `View ${entry.name}'s appearance history`);

	let avatarWrap = document.createElement("div");
	avatarWrap.className = "avatar-wrap " + (isFive ? "avatar-wrap-lg" : "avatar-wrap-sm") + (entry.isRelease ? " is-release" : "");
	avatarWrap.appendChild(faceImg(entry.name, (isFive ? "phase-face-lg" : "char-face-sm") + (entry.isRelease ? " is-release" : "")));
	unit.appendChild(avatarWrap);

	if (isFive) {
		let text = document.createElement("div");
		text.className = "phase-five-text";
		let name = document.createElement("span");
		name.className = "char-name" + (entry.isRelease ? " is-release" : "");
		name.textContent = entry.name;
		text.appendChild(name);
		if (!entry.preexisting) text.appendChild(appearanceTag(entry));
		if (entry.rateDown) text.appendChild(rateDownTag());
		unit.appendChild(text);
	} else {
		let name = document.createElement("span");
		name.className = "char-name" + (entry.isRelease ? " is-release" : "");
		name.textContent = entry.name;
		unit.appendChild(name);
		if (entry.isRelease) unit.appendChild(appearanceTag(entry));
	}

	return unit;
}

function rateDownTag() {
	let tag = document.createElement("span");
	tag.className = "rate-down-tag";
	tag.textContent = "Rate-down";
	tag.title = "Available via the standard rate-down pool";
	return tag;
}

function appearanceTag(entry, isDebut = entry.isRelease) {
	let tag = document.createElement("span");
	tag.className = "rerun-tag" + (isDebut ? " is-first" : "");
	tag.textContent = isDebut ? "Release" : `Rerun ${entry.rerun}`;
	return tag;
}

// UI stack for the shared detail panel — a debut/birthday card click pushes
// a character view without opening a second overlapping popup.
// openDayPanel() is the only thing that resets the stack.
let panelStack = [];
let dayScrollArea = null;
let cancelPanelSwap;
const detailDialog = createDetailDialog(document.getElementById("detailPanel"), document.getElementById("detailPanelBackdrop"));

function renderPanelTop() {
	let top = panelStack[panelStack.length - 1];
	if (!top) return;
	document.querySelectorAll(".detail-panel-back").forEach(btn => { btn.hidden = panelStack.length <= 1; });
	if (top.type === "day") {
		let { element, dateText, body } = buildDayView(top.isoDate);
		dayScrollArea = body;
		detailDialog.setView(element, dateText);
		if (top.scrollTop) restoreDayScroll(top);
	} else {
		dayScrollArea = null;
		detailDialog.setView(buildCalendarCharacterView(top.name), top.name);
	}
}

function swapPanelView() {
	let panel = document.getElementById("detailPanel");
	cancelPanelSwap?.();
	cancelPanelSwap = swapWithFade(panel, [detailDialog.slot], () => {
		renderPanelTop();
		panel.focus({ preventScroll: true });
	}, { resizeWidth: true });
}

function restoreDayScroll(view) {
	let panel = document.getElementById("detailPanel");
	let content = dayScrollArea;
	content.scrollTop = view.scrollTop;
	if (content.scrollTop >= view.scrollTop) return;

	// A taller character panel may still be shrinking, temporarily leaving
	// less room to scroll than the day view had before the drill-down.
	let initialScroll = content.scrollTop;
	requestAnimationFrame(() => {
		let resizes = panel.getAnimations().filter(animation => ["width", "height"].includes(animation.transitionProperty));
		Promise.allSettled(resizes.map(animation => animation.finished)).then(() => {
			if (panelStack[panelStack.length - 1] === view && content.scrollTop === initialScroll) {
				content.scrollTop = view.scrollTop;
			}
		});
	});
}

function pushPanelView(view) {
	let current = panelStack[panelStack.length - 1];
	if (current?.type === "day" && dayScrollArea) current.scrollTop = dayScrollArea.scrollTop;
	panelStack.push(view);
	swapPanelView();
}

function popPanelView() {
	if (panelStack.length > 1) panelStack.pop();
	swapPanelView();
}

function appendDaySection(content, title) {
	let section = document.createElement("section");
	section.className = "calendar-panel-section";
	let heading = document.createElement("h3");
	heading.textContent = title;
	section.appendChild(heading);
	content.appendChild(section);
	return section;
}

function buildAlmanacDateLink(isoDate) {
	let link = document.createElement("a");
	link.className = "calendar-panel-date-link calendar-almanac-link";
	link.href = `index.html?date=${isoDate}`;
	link.textContent = "See the banner on this date ↗";
	return link;
}

function buildDayView(isoDate) {
	let element = document.createElement("article");
	element.className = "calendar-day-view";
	let date = new Date(isoDate + "T00:00:00");
	let dateText = fullDate.format(date);
	let weekday = date.toLocaleDateString("en-US", { weekday: "short" });
	let launchVersion = versionLaunches.get(isoDate);
	let banners = bannersByDate.get(isoDate) || [];
	let birthdayNames = getBirthdaysForDate(isoDate);

	let hasBannerContent = Boolean(launchVersion || banners.length);
	let isEmpty = !hasBannerContent && !birthdayNames;
	element.classList.toggle("has-banner-content", hasBannerContent);
	element.toggleAttribute("data-panel-cover", hasBannerContent);
	element.classList.toggle("is-empty", isEmpty);
	let header = document.createElement("header");
	header.className = "calendar-day-masthead";
	header.classList.toggle("has-launch", Boolean(launchVersion));
	header.classList.toggle("is-empty", isEmpty);
	let tile = document.createElement("time");
	tile.className = "calendar-date-tile";
	tile.dateTime = isoDate;
	tile.setAttribute("aria-label", dateText);
	let dayName = document.createElement("span");
	dayName.textContent = weekday;
	let number = document.createElement("strong");
	number.textContent = String(date.getDate());
	let monthYear = document.createElement("span");
	monthYear.textContent = date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
	tile.append(dayName, number, monthYear);
	header.appendChild(tile);

	let bannerVersion = launchVersion || banners[0]?.version;
	if (bannerVersion) {
		let launch = document.createElement("div");
		launch.className = "calendar-day-launch";
		if (!launchVersion) launch.classList.add("calendar-day-phase");
		let patchTitle = document.createElement("h2");
		patchTitle.className = "calendar-day-patch-title";
		patchTitle.textContent = versionTitles[bannerVersion] || `Version ${bannerVersion}`;
		let versionLabel = document.createElement("p");
		versionLabel.className = "calendar-day-launch-label";
		versionLabel.textContent = launchVersion
			? (versionTitles[bannerVersion] ? `Version ${bannerVersion} launch` : "Version launch")
			: `Version ${bannerVersion} · Banner change`;
		launch.append(patchTitle, versionLabel);
		header.appendChild(launch);

		let regionArt = versionMeta[bannerVersion.split(".")[0]]?.bgImage;
		if (regionArt) {
			let url = new URL(`../../../assets/regions/${regionArt}.jpg`, import.meta.url);
			header.style.setProperty("--day-region", `url("${url.href}")`);
			header.dataset.pageArt = "";
		}
	}
	if (isEmpty) {
		let summary = document.createElement("div");
		let note = document.createElement("p");
		note.className = "calendar-day-empty";
		note.textContent = "No recorded events";
		summary.appendChild(note);
		if (isoDate <= toIsoDate(previewNow())) summary.appendChild(buildAlmanacDateLink(isoDate));
		header.appendChild(summary);
	}
	element.appendChild(header);

	let events = document.createElement("div");
	events.className = "calendar-day-events";
	if (banners.length) {
		let section = appendDaySection(events, "Banners starting");
		section.classList.add("calendar-banner-section");
		let debuts = debutsByDate.get(isoDate);
		banners.forEach(banner => section.appendChild(buildDayLineup(banner, debuts)));
	}
	if (birthdayNames) {
		let section = appendDaySection(events, "Birthdays");
		section.classList.add("calendar-birthday-section");
		let row = document.createElement("div");
		row.className = "calendar-birthday-row";
		birthdayNames.forEach(name => row.appendChild(buildBirthdayChip(name)));
		section.appendChild(row);
	}
	if (events.childElementCount) element.appendChild(events);
	if (!isEmpty && !banners.length && isoDate <= toIsoDate(previewNow())) {
		element.appendChild(buildAlmanacDateLink(isoDate));
	}
	return { element, dateText, body: element };
}

// Entry point for opening the panel fresh — resets the stack to just one
// view. Pushing/popping only re-renders content; this is the one place
// that toggles is-open/the backdrop/scroll-lock.
function openPanelFresh(view, trigger) {
	cancelPanelSwap?.();
	panelStack = [view];
	renderPanelTop();
	detailDialog.show(trigger);
}

function openDayPanel(isoDate, trigger) {
	openPanelFresh({ type: "day", isoDate }, trigger);
	syncCalendarUrl();
}

// Search-result entry point (see initCharSearch() in src/shared/search.js) — same
// fresh-open behavior as a day cell, just landing directly on a character.
function openCharacterPanel(name) {
	openPanelFresh({ type: "character", name });
	syncCalendarUrl();
}

function closeDayPanel() {
	let panel = document.getElementById("detailPanel");
	if (!panel.classList.contains("is-open")) return;
	detailDialog.hide();
	panel.style.height = "";
	panel.style.width = "";
	cancelPanelSwap?.();
	dayScrollArea = null;
	panelStack = [];
	syncCalendarUrl();
}

function updateDateTabStop(cell) {
	let grid = document.getElementById("calendarMonthGrid");
	let previous = grid.querySelector('[tabindex="0"].calendar-day-cell');
	if (!cell) {
		cell = grid.querySelector(".calendar-day-cell.is-today")
			|| [...grid.querySelectorAll(".calendar-day-cell.is-clickable")].find(node => node.getClientRects().length);
	}
	if (!cell) return;
	if (previous) previous.tabIndex = -1;
	cell.tabIndex = 0;
}

function moveDateFocus(event) {
	let cell = event.target.closest(".calendar-day-cell.is-clickable");
	let shift = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
	if (!cell || shift === undefined) return;
	event.preventDefault();
	let visible = [...event.currentTarget.querySelectorAll(".calendar-day-cell.is-clickable")]
		.filter(node => node.getClientRects().length);
	let isAgenda = viewMode === "month" && matchMedia("(max-width: 768px)").matches;
	let target = visible[visible.indexOf(cell) + (isAgenda ? Math.sign(shift) : shift)];
	if (target) {
		updateDateTabStop(target);
		target.focus();
	}
}

function initDayPanel() {
	let grid = document.getElementById("calendarMonthGrid");
	grid.addEventListener("keydown", moveDateFocus);
	grid.addEventListener("focusin", event => {
		if (event.target.matches(".calendar-day-cell.is-clickable")) updateDateTabStop(event.target);
	});
	onDelegatedActivate(grid, ".calendar-day-cell.is-clickable", cell => openDayPanel(cell.dataset.date, cell));
	document.querySelectorAll(".calendar-detail-panel .detail-panel-close").forEach(button => {
		button.addEventListener("click", closeDayPanel);
	});
	document.getElementById("detailPanelBackdrop").addEventListener("click", closeDayPanel);
	document.querySelectorAll(".detail-panel-back").forEach(btn => btn.addEventListener("click", popPanelView));
	document.addEventListener("keydown", e => {
		if (e.key === "Escape") closeDayPanel();
	});

	onDelegatedActivate(detailDialog.slot, ".calendar-day-card, .calendar-birthday-chip, .char-trigger",
		trigger => pushPanelView({ type: "character", name: trigger.dataset.character }));

	// A qualifying swipe is always a full close, same as tapping the
	// backdrop — never a stack pop. The mobile-bar's own Back button is the
	// explicit "go back one level" affordance instead.
	initPanelGrabberDrag(closeDayPanel);
}
initDayPanel();

function toIsoDate(date) {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// Generic "jump to a specific day" — switches year if needed, scrolls the
// cell into view, and gives it a temporary highlight ring (same language as
// Timeline's jumpToCard()/.is-highlighted). Not hardcoded to "today" —
// meant to be reused by any future jump feature (search, etc.).
function jumpToDate(isoDate, { instant = false } = {}) {
	let year = parseInt(isoDate.slice(0, 4), 10);
	let month = parseInt(isoDate.slice(5, 7), 10) - 1;
	// In month mode only the currently-viewed month is actually in the DOM
	// (unlike year mode, where all 12 always are) — switch month first or
	// the querySelector below finds nothing and this silently no-ops.
	if (viewMode === "month") {
		if (currentYear !== year || currentMonth !== month) setMonth(year, month);
	} else {
		if (currentYear !== year) setYear(year);
		currentMonth = month;
		updateCalendarToolbar();
	}
	let cell = document.querySelector(`.calendar-day-cell[data-date="${isoDate}"]`);
	if (!cell) return;
	document.querySelector(".calendar-day-cell.is-agenda-target")?.classList.remove("is-agenda-target");
	cell.classList.add("is-agenda-target");
	updateDateTabStop(cell);
	smoothScrollToEl(cell, { block: "center", instant });
	cell.classList.add("is-highlighted");
	setTimeout(() => cell.classList.remove("is-highlighted"), 1800);
}

// Explicit button, not an auto-scroll on load — that was tried and
// reconsidered (it fought a reader browsing from the top, or reloading a
// bookmarked link).
function jumpToToday() {
	jumpToDate(toIsoDate(previewNow()));
}

export async function bootstrap() {
	try {
		await loadCalendarData();
	} catch (error) {
		console.error(error);
		document.querySelector(".calendar-toolbar").hidden = true;
		document.querySelector("#charSearch").hidden = true;
		let grid = document.getElementById("calendarMonthGrid");
		grid.setAttribute("role", "alert");
		grid.textContent = "Calendar data couldn’t load. Refresh to try again.";
		return;
	}
	initCalendarToolbar();
	applyCalendarUrl();
	initCharSearch(() => Object.keys(characterAppearances), characterAliases, openCharacterPanel);
}

function applyCalendarUrl() {
	let params = new URLSearchParams(location.search);
	let parsed = parseCalendarDateParam(params.get("date"));
	if (!parsed) {
		let y = parseInt(params.get("year"), 10);
		parsed = {
			year: isNaN(y) ? previewNow().getFullYear() : clampYear(y),
			month: null,
			day: null
		};
	}
	currentYear = parsed.year;
	currentMonth = parsed.month ?? undefined;
	viewMode = currentMonth === undefined ? "year" : "month";
	renderCalendar();
	syncCalendarUrl();
	if (parsed.day == null || parsed.month == null) return;
	let iso = `${parsed.year}-${String(parsed.month + 1).padStart(2, "0")}-${String(parsed.day).padStart(2, "0")}`;
	jumpToDate(iso, { instant: true });
	openDayPanel(iso);
}
