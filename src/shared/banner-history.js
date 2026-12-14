import { getPhaseStartDate } from "./dates.js";
import { isFullRoster, listedNames } from "./roster.js";

export function versionBanners(entry, overrides) {
	let realPhase = 0;
	let regular = entry.banner.map((roster, phaseIndex) => {
		let isFiller = !!overrides[`${entry.version}-${phaseIndex + 1}`]?.filler;
		return {
			roster, phaseIndex, isFiller, variant: null,
			phaseLabel: isFiller ? "Filler" : `Phase ${++realPhase}`,
			date: getPhaseStartDate(entry, phaseIndex, overrides),
		};
	});
	let extras = [];
	for (let variant of ["chronicled", "lightrace"]) {
		let roster = entry[variant];
		if (!roster) continue;
		let phaseIndex = roster.phase - 1;
		extras.push({
			roster, phaseIndex, isFiller: false, variant,
			phaseLabel: variant === "chronicled" ? `Chronicled Wish — ${roster.theme}` : "Lightrace Wish",
			date: getPhaseStartDate(entry, phaseIndex, overrides),
		});
	}
	// Appearance numbering follows the recorded regular phases, then extra Wishes.
	return [...regular, ...extras];
}

export function buildBannerHistory(data, notes, overrides) {
	let appearances = Object.create(null);
	let firstRegularDates = Object.create(null);
	let byVersion = new Map();
	let byDate = new Map();
	let debutsByDate = new Map();

	for (let entry of data) {
		let banners = versionBanners(entry, overrides).map(banner => {
			let { roster, phaseLabel, date, isFiller, variant } = banner;
			let version = entry.version;
			let allFour = isFullRoster(roster["4"]);
			let regularDebuts = { version, phaseLabel, five: [], four: [] };
			let record = rarity => listedNames(roster[rarity]).map(name => {
				let flags = notes[name] || {};
				let history = appearances[name] ||= [];
				let appearance = {
					name, version, phaseLabel, rarity, date, isFiller, variant, allFour,
					isRelease: !flags.preexisting && history.length === 0,
					rerun: history.length, rateDown: !!flags.rateDown, preexisting: !!flags.preexisting,
				};
				history.push(appearance);
				if (!variant && !(name in firstRegularDates)) {
					firstRegularDates[name] = date;
					if (!flags.preexisting) regularDebuts[rarity === "5" ? "five" : "four"].push(appearance);
				}
				return appearance;
			});
			let result = { ...banner, version, allFour, five: record("5"), four: record("4") };
			if (regularDebuts.five.length || regularDebuts.four.length) debutsByDate.set(date, regularDebuts);
			if (result.five.length || result.four.length) {
				if (!byDate.has(date)) byDate.set(date, []);
				byDate.get(date).push(result);
			}
			return result;
		});
		byVersion.set(entry.version, banners);
	}

	let fourStarDebuts = Object.values(appearances)
		.filter(history => history[0].rarity === "4")
		.map(history => history.reduce((date, entry) => entry.date < date ? entry.date : date, history[0].date));
	for (let banners of byVersion.values()) {
		for (let banner of banners) {
			if (banner.allFour) banner.fourStarCount = fourStarDebuts.filter(date => date <= banner.date).length;
		}
	}

	for (let name of Object.keys(notes)) {
		if (notes[name].preexisting) firstRegularDates[name] = data[0]?.date;
	}
	let first = data[0]?.date;
	let last = [...byDate.keys()].reduce((latest, date) => date > latest ? date : latest, first);
	return { appearances, byVersion, byDate, debutsByDate, firstRegularDates, dateRange: { first, last } };
}
