import "../../shared/chrome.js";
import { loadJSON } from "../../shared/data.js";
import { previewNow, LIVE_WINDOW_DAYS, nextVersionUpdate } from "../../shared/dates.js";
import { joinNames } from "../../shared/dom.js";
import { SERVERS, RESET_LOCAL_HOUR, serverResets } from "../../shared/server-resets.js";

const MINUTE_MS = 60000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const resetTimeFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

// Monday-first. Deliberately *not* using --four/--five here — those are the
// site's star-rarity colors elsewhere, and no weekday actually outranks
// another (Mon/Thu, Tue/Fri, and Wed/Sat are just three equal rotations).
// Only Sunday is genuinely different in kind (every domain open at once), so
// it's the only day that gets its own color; the other six share one neutral.
const WEEKDAY_STRIP = [
	{ name: "Monday", letter: "M", color: "var(--line)" },
	{ name: "Tuesday", letter: "T", color: "var(--line)" },
	{ name: "Wednesday", letter: "W", color: "var(--line)" },
	{ name: "Thursday", letter: "T", color: "var(--line)" },
	{ name: "Friday", letter: "F", color: "var(--line)" },
	{ name: "Saturday", letter: "S", color: "var(--line)" },
	{ name: "Sunday", letter: "S", color: "var(--five)" },
];

// In-game "today" (talent/weapon material domain rotations, etc.) flips at the
// 4am reset, not at midnight — so someone playing at 2am Monday server time is
// still on "Sunday" until reset hits. Shift the server-local clock back by the
// reset hour before reading the weekday so it lines up with that rule. Returns
// a Monday-first index (0 = Monday .. 6 = Sunday) to match WEEKDAY_STRIP.
function serverWeekdayIndex(offsetHours, now) {
	let serverNowMs = now.getTime() + offsetHours * 3600000;
	let gameDay = new Date(serverNowMs - RESET_LOCAL_HOUR * 3600000);
	return (gameDay.getUTCDay() + 6) % 7;
}

function pad2(n) {
	return String(n).padStart(2, "0");
}

// Remaining time is labeled (14h 32m 08s), never colon-separated — colons
// on this page mean a clock time ("Resets 4:32 PM"). Seconds always show.
function splitDuration(ms, { withDays = false } = {}) {
	let totalSec = Math.max(0, Math.floor(ms / 1000));
	let d = 0;
	let h;
	if (withDays) {
		d = Math.floor(totalSec / 86400);
		h = Math.floor((totalSec % 86400) / 3600);
	} else {
		h = Math.floor(totalSec / 3600);
	}
	return { d, h, m: Math.floor((totalSec % 3600) / 60), s: totalSec % 60 };
}

function durPartHtml(unit, initial, { optional = false, label = unit } = {}) {
	return `<span class="dur-part"${optional ? " hidden" : ""} data-unit="${unit}"><span class="dur-num">${initial}</span><span class="dur-unit">${label}</span></span>`;
}

function writeDuration(el, ms, { withDays = false } = {}) {
	let { d, h, m, s } = splitDuration(ms, { withDays });
	let dPart = el.querySelector('[data-unit="d"]');
	if (dPart) {
		dPart.hidden = !(withDays && d > 0);
		dPart.querySelector(".dur-num").textContent = String(d);
	}
	el.querySelector('[data-unit="h"] .dur-num').textContent = pad2(h);
	el.querySelector('[data-unit="m"] .dur-num').textContent = pad2(m);
	el.querySelector('[data-unit="s"] .dur-num').textContent = pad2(s);
}

function readoutHtml() {
	return `<div class="clock-readout" data-role="countdown">
		<span class="clock-readout-cell" data-unit="h"><span class="dur-num">00</span><span class="clock-readout-unit">hrs</span></span>
		<span class="clock-readout-cell" data-unit="m"><span class="dur-num">00</span><span class="clock-readout-unit">min</span></span>
		<span class="clock-readout-cell" data-unit="s"><span class="dur-num">00</span><span class="clock-readout-unit">sec</span></span>
	</div>`;
}

function buildClockCard(server) {
	let card = document.createElement("article");
	card.className = "clock-card";
	card.innerHTML = `
		<div class="clock-card-header">
			<h3 class="clock-server-name">${server.name}</h3>
			<p class="clock-server-offset">UTC${server.offset < 0 ? "−" : "+"}${Math.abs(server.offset)}</p>
		</div>
		<p class="clock-next-label" data-role="next" hidden>Next to reset</p>
		${readoutHtml()}
		<p class="clock-local-time" data-role="local-time"></p>
		<div class="clock-weekstrip" data-role="weekstrip">
			${WEEKDAY_STRIP.map(d => `
				<span class="clock-weekday-letter" style="--letter-color: ${d.color}" title="${d.name}">${d.letter}</span>
			`).join("")}
		</div>
	`;
	return card;
}

function dayNightStops(now) {
	let color = hour => hour >= 6 && hour < 18 ? "var(--reset-day)" : "var(--reset-night)";
	let stops = [`${color(now.getHours())} 0%`];
	for (let day of [0, 1]) {
		for (let hour of [6, 18]) {
			let boundary = new Date(now);
			boundary.setDate(boundary.getDate() + day);
			boundary.setHours(hour, 0, 0, 0);
			let fraction = (boundary - now) / DAY_MS;
			if (fraction <= 0 || fraction >= 1) continue;
			let position = `${fraction * 100}%`;
			stops.push(`${color(hour - 1)} ${position}`, `${color(hour)} ${position}`);
		}
	}
	return stops.join(", ");
}

let hourMarkMinute;
let hourMarks = [];

function renderHourMarks(now) {
	let minute = Math.floor(now.getTime() / MINUTE_MS);
	if (minute !== hourMarkMinute) {
		hourMarkMinute = minute;
		let rail = document.getElementById("resetHours");
		let times = [];
		// Walk elapsed minutes so skipped or repeated local hours follow
		// the visitor's actual clock, including half-hour offset changes.
		for (let step = 1; step <= DAY_MS / MINUTE_MS; step++) {
			let time = new Date((minute + step) * MINUTE_MS);
			if (time.getMinutes() === 0) times.push(time);
		}
		if (times[0]?.getTime() !== hourMarks[0]?.time.getTime() ||
			times.at(-1)?.getTime() !== hourMarks.at(-1)?.time.getTime()) {
			hourMarks = times.map(time => {
				let mark = document.createElement("span");
				mark.className = "reset-hour-mark";
				mark.classList.toggle("is-major", time.getHours() % 6 === 0);
				return { time, mark };
			});
			rail.replaceChildren(...hourMarks.map(({ mark }) => mark));
		}
	}
	for (let { time, mark } of hourMarks) {
		mark.style.setProperty("--position", `${(time - now) / DAY_MS * 100}%`);
	}
}

function renderResetTimeline(resets, now) {
	let events = document.getElementById("resetEvents");
	let groups = new Map();
	for (let { server, time, isNext } of resets) {
		let key = time.getTime();
		if (!groups.has(key)) groups.set(key, { time, isNext, names: [] });
		groups.get(key).names.push(server.name);
	}

	let groupsInOrder = [...groups.values()].sort((a, b) => a.time - b.time);
	let key = groupsInOrder.map(({ time }) => time.getTime()).join(",");
	if (events.dataset.resetTimes !== key) {
		events.replaceChildren(...groupsInOrder.map(buildResetMarker));
		events.dataset.resetTimes = key;
	}
	groupsInOrder.forEach(({ time }, index) => {
		events.children[index].style.setProperty("--position", `${(time - now) / DAY_MS * 100}%`);
	});
	document.getElementById("resetBand").style.setProperty("--day-night", dayNightStops(now));
}

function buildResetMarker({ time, isNext, names }) {
	let event = document.createElement("div");
	event.className = "reset-event";
	event.classList.toggle("is-next-reset", isNext);

	let label = document.createElement("div");
	label.className = "reset-event-label";
	let name = document.createElement("strong");
	name.textContent = joinNames(names);
	let clock = document.createElement("time");
	clock.dateTime = time.toISOString();
	clock.textContent = resetTimeFormat.format(time);
	label.append(name, clock);
	event.appendChild(label);
	return event;
}

function tickDailyClocks(cards) {
	let now = previewNow();
	let resets = serverResets(now);
	renderResetTimeline(resets, now);
	renderHourMarks(now);
	let next = resets.filter(reset => reset.isNext);
	let nextName = next.map(reset => reset.server.name).join(" / ");
	let nextTime = resetTimeFormat.format(next[0].time);
	document.getElementById("clocksNextReset").textContent = `Next reset · ${nextName} · ${nextTime}`;

	cards.forEach(({ server, el }, index) => {
		let { time: reset, isNext } = resets[index];
		let remaining = reset.getTime() - now.getTime();
		writeDuration(el.querySelector('[data-role="countdown"]'), remaining);

		el.classList.toggle("is-next-reset", isNext);
		el.querySelector('[data-role="next"]').hidden = !isNext;

		let todayIdx = serverWeekdayIndex(server.offset, now);
		el.querySelectorAll(".clock-weekday-letter").forEach((letter, i) => {
			letter.classList.toggle("is-today", i === todayIdx);
		});
		el.querySelector('[data-role="local-time"]').textContent =
			`Resets ${resetTimeFormat.format(reset)}`;
	});
}

// "PDT (UTC-7)" style label for the viewer's own detected time zone. The
// `timeZoneName: "short"` abbreviation isn't available for every IANA zone
// (some just resolve to a "GMT+X" offset already, e.g. India) — in that case
// skip the redundant offset suffix rather than showing "GMT+5:30 (UTC+5:30)".
function detectTimezoneLabel() {
	let now = previewNow();
	let short = new Intl.DateTimeFormat("en-US", { timeZoneName: "short" })
		.formatToParts(now).find(p => p.type === "timeZoneName")?.value || "";
	let offsetMin = -now.getTimezoneOffset();
	let sign = offsetMin >= 0 ? "+" : "-";
	let abs = Math.abs(offsetMin);
	let hh = Math.floor(abs / 60);
	let mm = abs % 60;
	let offsetLabel = `UTC${sign}${hh}${mm ? ":" + String(mm).padStart(2, "0") : ""}`;
	return !short || /GMT|UTC/.test(short) ? offsetLabel : `${short} (${offsetLabel})`;
}

function showTimezoneNote() {
	let now = previewNow();
	let long = new Intl.DateTimeFormat("en-US", { timeZoneName: "long" })
		.formatToParts(now).find(p => p.type === "timeZoneName")?.value || "";
	let note = document.getElementById("clocksTzNote");
	note.innerHTML = `Your time zone <strong title="${long}">${detectTimezoneLabel()}</strong>`;
}

function buildDailyClocks() {
	let grid = document.getElementById("dailyClockGrid");
	let cards = SERVERS.map(server => {
		let el = buildClockCard(server);
		grid.appendChild(el);
		return { server, el };
	});
	tickDailyClocks(cards);
	setInterval(() => tickDailyClocks(cards), 1000);
}

function buildUpdateCard(data) {
	if (!data.length) throw new Error("No version data available");

	let content = document.getElementById("updateCard");
	let card = content.closest(".update-card");
	content.innerHTML = `
		<div class="update-meta">
			<span class="update-badge" data-role="badge"></span>
			<time class="update-target" data-role="target"></time>
		</div>
		<p class="update-countdown-prefix" data-role="prefix" hidden>Overdue by</p>
		<div class="dur update-countdown" data-role="countdown">${durPartHtml("d", "0", { optional: true, label: "days" })}${durPartHtml("h", "00", { label: "hrs" })}${durPartHtml("m", "00", { label: "min" })}${durPartHtml("s", "00", { label: "sec" })}</div>
		<div class="update-bar-track" aria-hidden="true"><div class="update-bar-fill" data-role="bar"></div></div>
		<div class="update-bar-label">
			<span data-role="version-start"></span><span data-role="version-end"></span>
		</div>
		<p class="update-desc" data-role="desc"></p>
	`;
	let badge = content.querySelector('[data-role="badge"]');
	let date = content.querySelector('[data-role="target"]');
	let prefix = content.querySelector('[data-role="prefix"]');
	let countdown = content.querySelector('[data-role="countdown"]');
	let bar = content.querySelector('[data-role="bar"]');
	let start = content.querySelector('[data-role="version-start"]');
	let end = content.querySelector('[data-role="version-end"]');
	let desc = content.querySelector('[data-role="desc"]');
	let previousTarget = null;
	let previousStatus = null;

	function tick() {
		let nowMs = previewNow().getTime();
		let { lastEntry, liveEntry, isUpcoming, isOverdue, targetMs, liveAnchorMs } = nextVersionUpdate(data, nowMs);
		let status = isUpcoming ? "Confirmed" : isOverdue ? "Overdue" : "Estimated";
		if (targetMs !== previousTarget || status !== previousStatus) {
			let target = new Date(targetMs);
			card.classList.toggle("is-confirmed", isUpcoming);
			card.classList.toggle("is-overdue", isOverdue);
			badge.textContent = status;
			date.dateTime = target.toISOString();
			date.textContent = target.toLocaleString(undefined, {
				month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
			});
			prefix.hidden = !isOverdue;
			start.textContent = liveAnchorMs < targetMs ? liveEntry.label || `Version ${liveEntry.version}` : "";
			end.textContent = isUpcoming ? lastEntry.label || `Version ${lastEntry.version}` : "Next update";
			desc.textContent = isUpcoming ? "Maintenance starts simultaneously on all four servers."
				: isOverdue ? "The estimated date has passed. The next launch date is pending."
				: `Estimated from the last launch using the usual ${LIVE_WINDOW_DAYS}-day cycle.`;
			previousTarget = targetMs;
			previousStatus = status;
		}
		writeDuration(countdown, isOverdue ? nowMs - targetMs : targetMs - nowMs, { withDays: true });
		let cycle = targetMs - liveAnchorMs;
		let fraction = cycle > 0 ? Math.min(1, Math.max(0, (nowMs - liveAnchorMs) / cycle)) : 0;
		bar.style.transform = `scaleX(${fraction})`;
	}

	tick();
	setInterval(tick, 1000);
}

async function bootstrapClocks() {
	showTimezoneNote();
	buildDailyClocks();
	try {
		let data = await loadJSON("data/versions.json");
		buildUpdateCard(data);
	} catch (err) {
		console.error(err);
		document.getElementById("updateCard").textContent =
			"Couldn't load version data for the update estimate.";
	}
}

bootstrapClocks();
