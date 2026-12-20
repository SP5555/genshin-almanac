// Validate the chronology and appearance records using the same derivation
// as the website, after the individual JSON schemas have been checked.
module.exports = async function checkBannerHistory({ data, characters, phaseOverrides }) {
	const { buildBannerHistory } = await import("../../src/shared/banner-history.js");
	const { unpackCharacters } = await import("../../src/shared/characters.js");
	const { notes } = unpackCharacters(characters);
	const history = buildBannerHistory(data, notes, phaseOverrides);
	const problems = [];

	for (const [index, entry] of data.entries()) {
		const nextDate = data[index + 1]?.date;
		const phases = history.byVersion.get(entry.version).filter(banner => !banner.variant);
		let previousDate = null;
		for (const phase of phases) {
			if (phase.date < entry.date || (previousDate && phase.date <= previousDate) || (nextDate && phase.date >= nextDate)) {
				problems.push(`Version ${entry.version} ${phase.phaseLabel}: phase date ${phase.date} is out of chronological order`);
			}
			previousDate = phase.date;
		}
	}

	for (const [name, appearances] of Object.entries(history.appearances)) {
		const rarity = appearances[0].rarity;
		const firstRegularDate = history.firstRegularDates[name];
		for (const appearance of appearances) {
			if (appearance.rarity !== rarity) {
				problems.push(`${name}: conflicting rarities (${rarity} and ${appearance.rarity}) in version ${appearance.version}`);
			}
			if (appearance.variant && (!firstRegularDate || appearance.date < firstRegularDate)) {
				problems.push(`${name}: ${appearance.phaseLabel} in version ${appearance.version} precedes the character's debut`);
			}
		}
	}
	return problems;
};
