#!/usr/bin/env node
// Cross-checks data/*.json against each other and against assets/. Each
// concern lives in its own file under scripts/checks/ — this file just loads
// the shared data once, hands it to every check, and reports the results.
const { readJSON, assetPath, slug, buildCanonicalData } = require("./checks/util");

const checkVersions = require("./checks/versions");
const checkBannerHistory = require("./checks/banner-history");

const checks = [
	require("./checks/characters"),
	require("./checks/phase-overrides"),
	require("./checks/character-assets"),
	require("./checks/majors"),
	require("./checks/artifacts"),
];

let data = readJSON("versions.json");
let characters = readJSON("characters.json");
let phaseOverrides = readJSON("phase-overrides.json");
let majors = readJSON("majors.json");
let artifacts = readJSON("artifacts.json");
function reportProblems(problems) {
	console.error(`Found ${problems.length} issue(s):\n`);
	problems.forEach(problem => console.error(`  - ${problem}`));
	process.exit(1);
}

// The cross-file checks assume well-formed rosters and version IDs.
let versionProblems = checkVersions({ data });
if (versionProblems.length) reportProblems(versionProblems);

let { canonicalNames, validPhaseKeys } = buildCanonicalData(data);
let ctx = { data, characters, phaseOverrides, majors, artifacts, canonicalNames, validPhaseKeys, assetPath, slug };
let problems = checks.flatMap(check => check(ctx));
if (problems.length) reportProblems(problems);

checkBannerHistory(ctx).then(historyProblems => {
	if (historyProblems.length) reportProblems(historyProblems);
	console.log(`All good — ${canonicalNames.size} characters and ${artifacts.length} artifact sets cross-checked against version data and artwork.`);
}).catch(error => {
	console.error(error);
	process.exitCode = 1;
});
