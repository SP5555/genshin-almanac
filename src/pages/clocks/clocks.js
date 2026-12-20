import "../../shared/chrome.js";
import { loadJSON } from "../../shared/data.js";
import { previewNow, LIVE_WINDOW_DAYS, nextVersionUpdate } from "../../shared/dates.js";
import { joinNames } from "../../shared/dom.js";
import { SERVERS, RESET_LOCAL_HOUR, serverResets } from "../../shared/server-resets.js";

const MINUTE_MS = 60000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const resetTimeFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
const serverDateFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

// These are illustrative skies based on server-local hours, not weather.
const SKY_STOPS = [
	{ hour: 0, top: "#161c45", horizon: "#394a76" },
	{ hour: 5, top: "#302e59", horizon: "#9a645b" },
	{ hour: 7, top: "#526c94", horizon: "#b77f57" },
	{ hour: 12, top: "#285982", horizon: "#5487a7" },
	{ hour: 17, top: "#426080", horizon: "#a56c56" },
	{ hour: 19, top: "#373059", horizon: "#99655e" },
	{ hour: 24, top: "#161c45", horizon: "#394a76" },
];

function renderServerSky(card, hour) {
	let nextIndex = SKY_STOPS.findIndex(stop => stop.hour > hour);
	let start = SKY_STOPS[nextIndex - 1];
	let end = SKY_STOPS[nextIndex];
	let fraction = (hour - start.hour) / (end.hour - start.hour) * 100;
	for (let color of ["top", "horizon"]) {
		card.style.setProperty(`--sky-${color}`, `color-mix(in srgb, ${end[color]} ${fraction}%, ${start[color]})`);
	}
	let night = hour < 6 || hour >= 18;
	card.classList.toggle("is-night", night);
	let skyHour = night ? (hour + 6) % 24 : hour - 6;
	let elevation = Math.sin(skyHour / 12 * Math.PI);
	card.style.setProperty("--orb-rise", `${-40 * elevation}px`);
	card.style.setProperty("--server-hour", `${hour / 24 * 100}%`);
}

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

function durPartHtml(unit, label = unit) {
	return `<span class="dur-part" hidden data-unit="${unit}"><span class="dur-num"></span><span class="dur-unit">${label}</span></span>`;
}

// Readouts stay at minute precision until the last minute of a countdown.
// An overdue update is elapsed time, so it stays at minute precision too.
function writeDuration(el, ms, { withDays = false, countUp = false } = {}) {
	let totalMinutes = Math.max(0, Math.floor(ms / MINUTE_MS));
	let days = withDays ? Math.floor(totalMinutes / 1440) : 0;
	let hours = Math.floor(totalMinutes / 60) - days * 24;
	let minutes = totalMinutes % 60;
	let finalMinute = !countUp && ms < MINUTE_MS;
	let seconds = Math.max(1, Math.floor(ms / 1000));
	let parts = {
		d: days ? String(days) : null,
		h: days || hours ? String(hours) : null,
		m: finalMinute ? null : hours || days ? pad2(minutes) : String(minutes),
		s: finalMinute ? String(seconds) : null,
	};
	for (let part of el.querySelectorAll("[data-unit]")) {
		let value = parts[part.dataset.unit];
		part.hidden = value === null;
		let number = part.querySelector(".dur-num");
		if (value !== null && number.textContent !== value) number.textContent = value;
	}
}

function readoutHtml() {
	return `<div class="clock-readout" data-role="countdown">${durPartHtml("h")}${durPartHtml("m")}${durPartHtml("s")}</div>`;
}

function buildClockCard(server) {
	let card = document.createElement("article");
	card.className = "clock-card";
	card.innerHTML = `
		<div class="clock-sky">
			<div class="clock-sky-orb" aria-hidden="true"></div>
			<div class="clock-card-header">
				<h3 class="clock-server-name">${server.name}</h3>
				<p class="clock-server-offset">UTC${server.offset < 0 ? "−" : "+"}${Math.abs(server.offset)}</p>
			</div>
			<time class="clock-server-time" data-role="server-time"><span data-role="clock-digits"></span><span class="clock-period" data-role="clock-period"></span></time>
			<p class="clock-server-date" data-role="server-date"></p>
		</div>
		<div class="clock-card-body">
			<div class="clock-reset-heading"><span>Resets in</span><span class="clock-next-label live-status" data-role="next" hidden>Next to reset</span></div>
			${readoutHtml()}
			<p class="clock-local-time" data-role="local-time"></p>
			<div class="clock-day-strip" aria-hidden="true">
				<div class="clock-day-rail"><span class="clock-reset-tick" title="4 AM server reset"></span><span class="clock-day-now"></span></div>
				<div class="clock-day-hours"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
			</div>
			<div class="clock-week-heading"><span>Game day</span><strong data-role="game-day"></strong></div>
			<div class="clock-weekstrip" data-role="weekstrip">
				${WEEKDAY_STRIP.map(d => `
					<span class="clock-weekday-letter" style="--letter-color: ${d.color}" title="${d.name}">${d.letter}</span>
				`).join("")}
			</div>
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

		el.querySelector('[data-role="next"]').hidden = !isNext;

		let serverNow = new Date(now.getTime() + server.offset * 3600000);
		let hour = serverNow.getUTCHours();
		let minute = serverNow.getUTCMinutes();
		let clock = el.querySelector('[data-role="server-time"]');
		clock.dateTime = now.toISOString();
		clock.querySelector('[data-role="clock-digits"]').textContent = `${hour % 12 || 12}:${pad2(minute)}`;
		clock.querySelector('[data-role="clock-period"]').textContent = hour < 12 ? "AM" : "PM";
		el.querySelector('[data-role="server-date"]').textContent = serverDateFormat.format(serverNow);
		renderServerSky(el, hour + minute / 60 + serverNow.getUTCSeconds() / 3600);

		let todayIdx = serverWeekdayIndex(server.offset, now);
		el.querySelector('[data-role="game-day"]').textContent = WEEKDAY_STRIP[todayIdx].name;
		el.querySelectorAll(".clock-weekday-letter").forEach((letter, i) => {
			letter.classList.toggle("is-today", i === todayIdx);
		});
		el.querySelector('[data-role="local-time"]').textContent =
			`${resetTimeFormat.format(reset)} your time`;
	});
}

// "PDT (UTC-7)" style label for the viewer's own detected time zone. The
// `timeZoneName: "short"` abbreviation isn't available for every IANA zone
// (some just resolve to a "GMT+X" offset already, e.g. India) — in that case
// skip the redundant offset suffix rather than showing "GMT+5:30 (UTC+5:30)".
function detectTimezoneLabel(now = previewNow()) {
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
			<span class="update-target-group">
				<time class="update-target" data-role="target"></time>
				<span class="update-target-zone" data-role="target-zone"></span>
			</span>
		</div>
		<p class="update-countdown-prefix" data-role="prefix" hidden>Overdue by</p>
		<div class="dur update-countdown" data-role="countdown">${durPartHtml("d", "days")}${durPartHtml("h", "hrs")}${durPartHtml("m", "min")}${durPartHtml("s", "sec")}</div>
		<div class="update-bar-track" aria-hidden="true"><div class="update-bar-fill" data-role="bar"></div></div>
		<div class="update-bar-label">
			<span data-role="version-start"></span><span data-role="version-end"></span>
		</div>
		<p class="update-desc" data-role="desc"></p>
	`;
	let badge = content.querySelector('[data-role="badge"]');
	let date = content.querySelector('[data-role="target"]');
	let targetZone = content.querySelector('[data-role="target-zone"]');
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
		let { nextEntry, liveEntry, isUpcoming, isOverdue, targetMs, liveAnchorMs } = nextVersionUpdate(data, nowMs);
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
			targetZone.textContent = `Local · ${detectTimezoneLabel(target)}`;
			prefix.hidden = !isOverdue;
			start.textContent = liveEntry ? liveEntry.label || `Version ${liveEntry.version}` : "";
			end.textContent = nextEntry ? nextEntry.label || `Version ${nextEntry.version}` : "Next update";
			desc.textContent = isUpcoming ? "Maintenance starts simultaneously on all four servers."
				: isOverdue ? "The estimated date has passed. The next launch date is pending."
				: `Estimated from the last launch using the usual ${LIVE_WINDOW_DAYS}-day cycle.`;
			previousTarget = targetMs;
			previousStatus = status;
		}
		writeDuration(countdown, isOverdue ? nowMs - targetMs : targetMs - nowMs, { withDays: true, countUp: isOverdue });
		let fraction = liveAnchorMs !== null && targetMs > liveAnchorMs ? Math.min(1, Math.max(0, (nowMs - liveAnchorMs) / (targetMs - liveAnchorMs))) : 0;
		bar.style.transform = `scaleX(${fraction})`;
	}

	tick();
	setInterval(tick, 1000);
}

export async function bootstrap() {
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
