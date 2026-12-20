import assert from "node:assert/strict";
import { test } from "node:test";
import checkVersions from "../checks/versions.js";
import checkPhaseOverrides from "../checks/phase-overrides.js";
import checkBannerHistory from "../checks/banner-history.js";

function version(overrides = {}) {
	return {
		version: "1.0",
		title: "Welcome to Teyvat",
		date: "2020-09-28",
		banner: [{ "5": ["Venti"], "4": [] }],
		...overrides,
	};
}

test("version validation checks launch dates, order, and unique IDs", () => {
	let problems = checkVersions({ data: [
		version(),
		version({ date: "2020-09-27" }),
		version({ version: "1.1", date: "2020-02-30" }),
	] }).join("\n");
	assert.match(problems, /duplicate version ID "1.0"/);
	assert.match(problems, /launch date must be later than 2020-09-28/);
	assert.match(problems, /expected a valid launch date/);
});

test("version validation reports malformed rosters and special Wish references", () => {
	let problems = checkVersions({ data: [version({
		banner: [null, { "5": "*", "4": [] }, { "5": ["Venti"], "4": ["Venti"] }],
		chronicled: { phase: 4, "5": ["Venti"], "4": [] },
		lightrace: { phase: "1", "5": ["Venti"], "4": "*" },
	})] }).join("\n");
	assert.match(problems, /phase 1: expected a roster object/);
	assert.match(problems, /phase 2 "5" must be an array of names/);
	assert.match(problems, /phase 3: duplicate character "Venti"/);
	assert.match(problems, /chronicled: phase must be an integer from 1 to 3/);
	assert.match(problems, /chronicled: expected a non-empty theme/);
	assert.match(problems, /lightrace: phase must be an integer from 1 to 3/);
});

test("version validation accepts empty rosters and the four-star full-roster marker", () => {
	assert.deepEqual(checkVersions({ data: [version({
		lightrace: { phase: 1, "5": ["Venti"], "4": "*" },
	})] }), []);
});

test("phase overrides require an existing phase and correctly typed values", () => {
	let validPhaseKeys = new Set(["1.0-1"]);
	let problems = checkPhaseOverrides({
		phaseOverrides: { "1.0-1": { date: "2021-02-29", filler: "true" }, "1.0-2": null },
		validPhaseKeys,
	}).join("\n");
	assert.match(problems, /"1.0-1" must have a valid date/);
	assert.match(problems, /"1.0-1" filler must be a boolean/);
	assert.match(problems, /"1.0-2" doesn't match any phase/);
	assert.match(problems, /"1.0-2" must be an override object/);
	assert.deepEqual(checkPhaseOverrides({
		phaseOverrides: { "1.0-1": { date: "2020-02-29", filler: true } },
		validPhaseKeys,
	}), []);
});

test("banner history validation rejects overlapping phases and inconsistent rosters", async () => {
	const data = [
		version({ banner: [{ "5": ["Venti"], "4": [] }, { "5": [], "4": ["Venti"] }] }),
		version({ version: "1.1", date: "2020-11-11", chronicled: { phase: 1, theme: "Mondstadt", "5": ["Klee"], "4": [] } }),
	];
	const problems = (await checkBannerHistory({ data, characters: {}, phaseOverrides: { "1.0-2": { date: "2020-09-28" } } })).join("\n");
	assert.match(problems, /phase date .* out of chronological order/);
	assert.match(problems, /Venti: conflicting rarities/);
	assert.match(problems, /Klee: .* precedes the character's debut/);
});
