const { isIsoDate, isRecord } = require("./util");

module.exports = function checkPhaseOverrides({ phaseOverrides, validPhaseKeys }) {
	if (!isRecord(phaseOverrides)) return ["phase-overrides.json: expected an object keyed by version and phase"];

	let problems = [];
	for (let [key, override] of Object.entries(phaseOverrides)) {
		let label = `phase-overrides.json: "${key}"`;
		if (!validPhaseKeys.has(key)) problems.push(`${label} doesn't match any phase in versions.json`);
		if (!isRecord(override)) {
			problems.push(`${label} must be an override object`);
			continue;
		}
		if (override.date !== undefined && !isIsoDate(override.date)) {
			problems.push(`${label} must have a valid date (YYYY-MM-DD)`);
		}
		if (override.filler !== undefined && typeof override.filler !== "boolean") {
			problems.push(`${label} filler must be a boolean`);
		}
	}
	return problems;
};
