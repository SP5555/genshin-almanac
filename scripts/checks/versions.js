const { FULL_ROSTER, isIsoDate, isRecord } = require("./util");

function checkRoster(where, roster, problems) {
	if (!isRecord(roster)) {
		problems.push(`${where}: expected a roster object`);
		return;
	}
	let seen = new Set();
	for (let rarity of ["5", "4"]) {
		let label = `${where} "${rarity}"`;
		let slot = roster[rarity];
		if (slot === FULL_ROSTER && rarity === "4") continue;
		if (!Array.isArray(slot)) {
			problems.push(`${label} must be an array of names${rarity === "4" ? ' or "*"' : ""}`);
			continue;
		}
		for (let [index, name] of slot.entries()) {
			if (typeof name !== "string" || !name.trim() || name === FULL_ROSTER) {
				problems.push(`${label}[${index}] is not a character name`);
				continue;
			}
			if (seen.has(name)) problems.push(`${where}: duplicate character "${name}"`);
			seen.add(name);
		}
	}
}

module.exports = function checkVersions({ data }) {
	if (!Array.isArray(data) || !data.length) return ["versions.json: expected a non-empty version array"];

	let problems = [];
	let versions = new Set();
	let previousDate;
	for (let [index, entry] of data.entries()) {
		let row = `versions.json row ${index + 1}`;
		if (!isRecord(entry)) {
			problems.push(`${row}: expected a version object`);
			continue;
		}
		if (typeof entry.version !== "string" || !/^\d+\.\d+$/.test(entry.version)) {
			problems.push(`${row}: expected a version ID such as "1.0"`);
		} else if (versions.has(entry.version)) {
			problems.push(`${row}: duplicate version ID "${entry.version}"`);
		}
		versions.add(entry.version);
		let where = `${row} (${entry.version})`;
		if (typeof entry.title !== "string" || !entry.title.trim()) problems.push(`${where}: expected a non-empty title`);
		if (entry.label !== undefined && (typeof entry.label !== "string" || !entry.label.trim())) {
			problems.push(`${where}: expected a non-empty label`);
		}
		if (!isIsoDate(entry.date)) {
			problems.push(`${where}: expected a valid launch date (YYYY-MM-DD)`);
		} else {
			if (previousDate && entry.date <= previousDate) {
				problems.push(`${where}: launch date must be later than ${previousDate}`);
			}
			previousDate = entry.date;
		}
		if (!Array.isArray(entry.banner) || !entry.banner.length) {
			problems.push(`${where}: expected a non-empty banner array`);
			continue;
		}
		entry.banner.forEach((phase, i) => checkRoster(`${where} phase ${i + 1}`, phase, problems));
		for (let variant of ["chronicled", "lightrace"]) {
			let roster = entry[variant];
			if (roster === undefined) continue;
			let bannerLabel = `${where} ${variant}`;
			checkRoster(bannerLabel, roster, problems);
			if (!isRecord(roster)) continue;
			if (!Number.isInteger(roster.phase) || roster.phase < 1 || roster.phase > entry.banner.length) {
				problems.push(`${bannerLabel}: phase must be an integer from 1 to ${entry.banner.length}`);
			}
			if (variant === "chronicled" && (typeof roster.theme !== "string" || !roster.theme.trim())) {
				problems.push(`${bannerLabel}: expected a non-empty theme`);
			}
		}
	}
	return problems;
};
