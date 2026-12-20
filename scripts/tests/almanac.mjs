import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildBannerHistory } from "../../src/shared/banner-history.js";
import { unpackCharacters } from "../../src/shared/characters.js";
import { cstDateToUtcInstant, liveBannerState, nextVersionUpdate } from "../../src/shared/dates.js";
import { serverResets } from "../../src/shared/server-resets.js";

const readData = file => JSON.parse(readFileSync(new URL(`../../data/${file}.json`, import.meta.url)));
const versions = readData("versions");
const notes = unpackCharacters(readData("characters")).notes;
const overrides = readData("phase-overrides");
const history = buildBannerHistory(versions, notes, overrides);

test("historic phase labels and dates survive normalization", () => {
	const phases = history.byVersion.get("1.3").filter(banner => !banner.variant);
	assert.deepEqual(phases.map(banner => banner.phaseLabel), ["Phase 1", "Filler", "Phase 2"]);
	assert.equal(phases[1].date, overrides["1.3-2"].date);
	assert.equal(phases[2].date, overrides["1.3-3"].date);
});

test("special Wishes share the date index without losing their identity", () => {
	const chronicled = history.byVersion.get("4.5").find(banner => banner.variant === "chronicled");
	const sameDay = history.byDate.get(chronicled.date);
	assert.ok(sameDay.includes(chronicled));
	assert.ok(sameDay.some(banner => !banner.variant));

	const lightrace = history.byVersion.get("6.7").find(banner => banner.variant === "lightrace");
	assert.equal(lightrace.allFour, true);
	assert.equal(lightrace.four.length, 0);
	assert.ok(lightrace.fourStarCount > 0);
});

test("banner rows and character histories share the same appearance records", () => {
	for (const banners of history.byVersion.values()) {
		for (const banner of banners) {
			for (const entry of [...banner.five, ...banner.four]) {
				assert.equal(history.appearances[entry.name][entry.rerun], entry);
			}
		}
	}
	assert.equal(history.appearances.Venti[0].isRelease, true);
	assert.equal(history.appearances.Barbara[0].isRelease, false);
	assert.equal(history.firstRegularDates.Barbara, versions[0].date);
});

test("a staged version becomes live at maintenance time", () => {
	const entries = versions.slice(0, 2);
	const [first, second] = entries;
	const maintenance = cstDateToUtcInstant(second.date);
	assert.equal(nextVersionUpdate(entries, maintenance - 1).isUpcoming, true);
	assert.equal(liveBannerState(entries, maintenance - 1).entry, first);
	assert.equal(nextVersionUpdate(entries, maintenance).isUpcoming, false);
	assert.equal(liveBannerState(entries, maintenance).entry, second);
});

test("the next update is the first recorded launch after the preview date", () => {
	const maintenance = cstDateToUtcInstant(versions[1].date).getTime();
	const pending = nextVersionUpdate(versions, maintenance - 1);
	assert.equal(pending.liveEntry, versions[0]);
	assert.equal(pending.nextEntry, versions[1]);
	assert.equal(pending.targetMs, maintenance);
	const launched = nextVersionUpdate(versions, maintenance);
	assert.equal(launched.nextEntry, versions[2]);
	const prelaunch = nextVersionUpdate(versions, cstDateToUtcInstant(versions[0].date) - 1);
	assert.equal(prelaunch.liveEntry, null);
	assert.equal(prelaunch.liveAnchorMs, null);
	assert.equal(prelaunch.nextEntry, versions[0]);
});

test("regular rerun counts include special Wishes recorded in earlier versions", () => {
	const entry = history.byVersion.get("7.3")[0].four.find(appearance => appearance.name === "Layla");
	assert.equal(entry.rerun, 5);
	assert.ok(history.appearances.Layla.slice(0, entry.rerun).some(appearance => appearance.variant));
});

test("Asia and TW/HK/MO can share the next daily reset", () => {
	const resets = serverResets(new Date("2026-12-12T18:00:00Z"));
	assert.deepEqual(resets.filter(reset => reset.isNext).map(reset => reset.server.name), ["Asia", "TW, HK, MO"]);
	assert.equal(resets[2].time.toISOString(), "2026-12-12T20:00:00.000Z");
});
