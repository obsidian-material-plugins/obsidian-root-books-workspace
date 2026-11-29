import assert from "node:assert/strict";
import test from "node:test";
import {
	buildWatchTarget,
	expectedDraft,
	parseExpected,
	ruleDraft,
	WatchRuleError,
} from "../src/watch-draft";
import { normalizeWatchProfile } from "../src/types";
const target = {
	kind: "community-plugin" as const,
	id: "example",
	name: "Example",
	purpose: "Fixture",
	requireEnabled: true,
};
test("typed expectations preserve text, empty, false, zero and explicit JSON null", () => {
	for (const value of [
		"",
		'a "quoted" value',
		false,
		true,
		0,
		-1.25,
		null,
		[1, 2],
		{ key: "value" },
	])
		assert.deepEqual(parseExpected(expectedDraft(value)), value);
	for (const raw of ["", "01", "Infinity", "NaN", "1e999"])
		assert.throws(() => parseExpected({ mode: "number", raw }));
	assert.throws(
		() => parseExpected({ mode: "json", raw: '{"x":1,"x":2}' }),
		/duplicate/,
	);
});
test("all four comparisons build from detected settings without live preference mutation", () => {
	const available = [{ path: "flag", value: false }];
	for (const comparison of [
		"equals",
		"exists",
		"non-empty",
		"one-of",
	] as const) {
		const rule = ruleDraft(undefined, false);
		rule.path = "flag";
		rule.comparison = comparison;
		rule.alternatives = [expectedDraft(true), expectedDraft(false)];
		const result = buildWatchTarget(target, [rule], available);
		assert.equal(result.checks[0]?.comparison, comparison);
		assert.deepEqual(
			result.checks[0]?.expected,
			comparison === "equals"
				? false
				: comparison === "one-of"
					? [true, false]
					: undefined,
		);
	}
	assert.deepEqual(available, [{ path: "flag", value: false }]);
});
test("rule validation identifies invalid fields, duplicate paths and unsafe or newly unavailable keys", () => {
	const rule = ruleDraft(undefined, 1);
	rule.path = "count";
	rule.expected.raw = "invalid";
	assert.throws(
		() => buildWatchTarget(target, [rule], [{ path: "count", value: 1 }]),
		(error) => error instanceof WatchRuleError && error.index === 0,
	);
	rule.expected.raw = "0";
	assert.throws(
		() =>
			buildWatchTarget(
				target,
				[rule, rule],
				[{ path: "count", value: 1 }],
			),
		/already watched/,
	);
	assert.throws(
		() => buildWatchTarget(target, [rule], []),
		/no longer detected/,
	);
	const unsafe = ruleDraft({
		path: "__proto__.polluted",
		label: "Unsafe",
		comparison: "equals",
		expected: true,
	});
	assert.throws(
		() => buildWatchTarget(target, [unsafe], []),
		/invalid setting/,
	);
});
test("a saved unavailable rule retains reviewed navigation and can use advanced mixed alternatives", () => {
	const rule = ruleDraft({
		path: "flag",
		label: "Friendly flag",
		comparison: "one-of",
		expected: [false, 0, ""],
		settingsLabel: "Actual label",
		settingsChildLabel: "Manage",
		settingsTab: "editor",
		locatable: false,
	});
	const result = buildWatchTarget(
		{ ...target, kind: "obsidian", id: "app" },
		[rule],
		[],
	);
	assert.deepEqual(result.checks[0]?.expected, [false, 0, ""]);
	assert.equal(result.checks[0]?.settingsChildLabel, "Manage");
	assert.equal(result.requireEnabled, false);
	rule.advancedList = true;
	rule.expected = { mode: "json", raw: '{"not":"array"}' };
	assert.throws(
		() => buildWatchTarget(target, [rule], []),
		/array of accepted/,
	);
});
test("current profiles reject invalid or duplicate entries instead of silently dropping authored rules", () => {
	for (const targets of [
		[
			{
				...target,
				checks: [
					{
						path: "flag",
						label: "Flag",
						comparison: "one-of",
						expected: false,
					},
				],
			},
		],
		[
			{ ...target, checks: [] },
			{ ...target, checks: [] },
		],
		[{ ...target, unknown: true, checks: [] }],
	])
		assert.throws(() =>
			normalizeWatchProfile({ schemaVersion: 3, targets }),
		);
});
