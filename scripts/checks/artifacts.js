const fs = require("fs");
const { isRecord } = require("./util");

module.exports = function checkArtifacts({ data, artifacts, assetPath }) {
	const problems = [];
	const versions = new Set(data.map(entry => entry.version));
	const ids = new Set();
	const names = new Set();
	if (!Array.isArray(artifacts)) return ["artifacts.json must be an array"];
	for (const set of artifacts) {
		if (!isRecord(set)) {
			problems.push("artifacts.json: expected an artifact set object");
			continue;
		}
		const label = `Artifact ${set.name || set.id}`;
		if (!Number.isInteger(set.id) || ids.has(set.id)) problems.push(`${label}: invalid or duplicate ID`);
		if (typeof set.name !== "string" || !set.name.trim() || names.has(set.name)) problems.push(`${label}: invalid or duplicate name`);
		ids.add(set.id);
		names.add(set.name);
		if (!versions.has(set.version)) problems.push(`${label}: unknown release version ${set.version}`);
		if (![3, 4, 5].includes(set.rarity)) problems.push(`${label}: invalid rarity`);
		if (!Array.isArray(set.pieces) || ![1, 5].includes(set.pieces.length)) {
			problems.push(`${label}: expected one or five pieces`);
			continue;
		}
		const slots = new Set();
		for (const piece of set.pieces) {
			if (!isRecord(piece)) { problems.push(`${label}: invalid piece`); continue; }
			if (!["flower", "plume", "sands", "goblet", "circlet"].includes(piece.slot) || slots.has(piece.slot)) problems.push(`${label}: invalid or duplicate piece slot`);
			slots.add(piece.slot);
			if (typeof piece.name !== "string" || !piece.name.trim()) problems.push(`${label}: missing piece name`);
			if (typeof piece.image !== "string" || !/^[\w-]+\.(png|webp)$/.test(piece.image) || !fs.existsSync(assetPath("artifacts", piece.image))) problems.push(`${label}: missing or invalid piece image ${piece.image}`);
		}
	}
	return problems;
};
