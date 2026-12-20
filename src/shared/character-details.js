import { previewNow } from "./dates.js";
import { formatDate } from "./dom.js";
import { buildCharacterHeader } from "./glow.js";
import { buildAppearanceRow } from "./appearance-row.js";
import { createCoverView } from "./panel.js";

function buildCharacterSummary(entries, preexisting, launchDate) {
	let debut = entries.find(entry => entry.isRelease);
	let latest = entries[entries.length - 1];
	let first = debut || entries[0];
	let stats = [
		[preexisting || debut ? "Debut" : "First tracked", preexisting ? "Launch roster" : first ? `Version ${first.version}` : "—", preexisting ? launchDate : first?.date],
		["Latest appearance", latest ? `Version ${latest.version}` : "—", latest?.date],
		["Appearances", String(entries.length)],
	];
	let summary = document.createElement("dl");
	summary.className = "character-summary";
	for (let [label, value, date] of stats) {
		let stat = document.createElement("div");
		let term = document.createElement("dt");
		term.textContent = label;
		let detail = document.createElement("dd");
		detail.textContent = value;
		if (date) {
			let time = document.createElement("time");
			time.dateTime = date;
			time.textContent = formatDate(date);
			detail.append(" ", time);
		}
		stat.append(term, detail);
		summary.appendChild(stat);
	}
	return summary;
}

function buildAppearanceStrip(entries, dateRange, onJump, actionLabel) {
	let figure = document.createElement("figure");
	figure.className = "character-appearance-strip";

	let caption = document.createElement("figcaption");
	caption.textContent = "Appearances over time";
	figure.appendChild(caption);

	let times = entries.map(entry => Date.parse(entry.date));
	let firstYear = Number(dateRange.first.slice(0, 4));
	let start = Date.UTC(firstYear, 0, 1);
	let end = Math.max(previewNow().getTime(), Date.parse(dateRange.last));
	let lastYear = new Date(end).getUTCFullYear();
	let positionOf = time => (time - start) / (end - start);

	let years = document.createElement("div");
	years.className = "character-appearance-years";
	years.setAttribute("aria-hidden", "true");
	let yearLabelStep = Math.ceil((lastYear - firstYear + 1) / 8);
	for (let year = firstYear; year <= lastYear; year++) {
		let tick = document.createElement("span");
		tick.style.left = `${positionOf(Date.UTC(year, 0, 1)) * 100}%`;
		if ((year - firstYear) % yearLabelStep === 0) tick.textContent = year;
		years.appendChild(tick);
	}
	figure.setAttribute("aria-label", `Appearances over time, ${firstYear} to ${lastYear}`);
	figure.appendChild(years);
	let rail = document.createElement("div");
	rail.className = "character-appearance-track";
	let lanes = [];
	let longest = { duration: 0 };

	entries.forEach((entry, index) => {
		let position = positionOf(times[index]);
		let lane = lanes.findIndex(last => position - last >= 0.12);
		if (lane === -1) lane = lanes.length;
		lanes[lane] = position;

		let duration = times[index] - times[index - 1];
		if (duration > longest.duration) longest = { duration, end: index };
		let marker = document.createElement("button");
		marker.type = "button";
		marker.className = "character-appearance-marker";
		if (entry.isRelease) marker.classList.add("is-release");
		if (entry.variant) marker.classList.add(`is-${entry.variant}`);
		marker.style.setProperty("--position", `${position * 100}%`);
		marker.style.setProperty("--lane", lane);
		let label = `Version ${entry.version}, ${entry.phaseLabel}, ${formatDate(entry.date)}`;
		marker.title = label;
		marker.setAttribute("aria-label", `${actionLabel}, ${label}`);
		marker.addEventListener("click", () => onJump(entry));
		rail.appendChild(marker);
	});

	rail.style.setProperty("--lanes", lanes.length);
	if (longest.duration) {
		let gap = document.createElement("span");
		gap.className = "character-appearance-gap";
		gap.style.left = `${positionOf(times[longest.end - 1]) * 100}%`;
		gap.style.width = `${longest.duration / (end - start) * 100}%`;
		rail.prepend(gap);

		let note = document.createElement("span");
		note.className = "character-appearance-gap-label";
		let days = longest.duration / 86400000;
		note.textContent = `Longest gap · ${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"}`;
		caption.appendChild(note);
	}
	figure.appendChild(rail);

	return figure;
}

export function buildCharacterDetails({ name, history, rarity, notes, element: characterElement, dateRange, onJump, actionLabel }) {
	let entries = [...history].sort((a, b) => a.date.localeCompare(b.date));
	let { element, cover, body: content } = createCoverView();
	element.classList.add("is-character-view");
	element.dataset.panelCover = "";
	buildCharacterHeader(cover, name, rarity, notes, characterElement);
	let overview = document.createElement("div");
	overview.className = "character-overview";
	overview.appendChild(buildCharacterSummary(entries, notes.preexisting, dateRange.first));
	content.appendChild(overview);

	if (notes.preexisting) {
		let note = document.createElement("p");
		note.className = "detail-panel-note";
		note.textContent = "Already in the game at launch — these appearances are technically reruns, not a debut.";
		overview.appendChild(note);
	}

	let historySection = document.createElement("section");
	historySection.className = "character-history";
	if (entries.length) historySection.appendChild(buildAppearanceStrip(entries, dateRange, onJump, actionLabel));

	let heading = document.createElement("h3");
	heading.className = "character-history-heading";
	heading.textContent = "Banner history";
	historySection.appendChild(heading);

	let list = document.createElement("div");
	list.className = "char-appear-list";
	entries.forEach(entry => {
		list.appendChild(buildAppearanceRow(entry, () => onJump(entry), actionLabel));
	});
	historySection.appendChild(list);
	content.appendChild(historySection);
	return element;
}
