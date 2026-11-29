import assert from "node:assert/strict";
import test from "node:test";
import { WatchAuditState, watchCoverageText } from "../src/watch-state";
import type { IntegrationAudit, WatchedTarget } from "../src/types";

const target: WatchedTarget = {
	kind: "community-plugin",
	id: "example",
	name: "Example",
	purpose: "Fixture",
	requireEnabled: true,
	checks: [
		{ path: "flag", label: "Flag", comparison: "equals", expected: true },
	],
};
const audit: IntegrationAudit = {
	...target,
	installed: true,
	enabled: true,
	version: "1.0.0",
	configured: true,
	issues: [],
	checks: [{ ...target.checks[0]!, actual: true, ok: true }],
};

test("coverage names the configured scope and has no all-clear before an audit", () => {
	const state = new WatchAuditState();
	state.setProfile([target], null);
	assert.match(
		watchCoverageText(state.current()),
		/1 configured target · 1 setting rule · Not checked yet/,
	);
	const receipt = state.begin();
	assert.match(watchCoverageText(state.current()), /Checking/);
	state.succeed(receipt, [audit], 100);
	assert.match(watchCoverageText(state.current()), /1 of 1 targets match/);
	assert.equal(state.current().checkedAt, 100);
});
test("failed checks retain explicitly stale results and a later success clears the error", () => {
	const state = new WatchAuditState();
	state.setProfile([target], null);
	state.succeed(state.begin(), [audit], 100);
	state.fail(state.begin(), new Error("Disk unavailable"));
	assert.equal(state.current().error, "Disk unavailable");
	assert.equal(state.current().checkedAt, 100);
	assert.match(watchCoverageText(state.current()), /last successful check/);
	state.succeed(state.begin(), [{ ...audit, configured: false }], 200);
	assert.equal(state.current().error, null);
	assert.match(watchCoverageText(state.current()), /0 of 1 targets match/);
});
test("profile replacement and stop reject late audit receipts without publishing false freshness", () => {
	const state = new WatchAuditState();
	state.setProfile([target], null);
	const old = state.begin();
	state.setProfile([], "Invalid override; bundled profile selected");
	assert.equal(state.succeed(old, [audit], 100), false);
	state.fail(old, new Error("Stale"));
	assert.equal(state.current().audits, null);
	assert.equal(state.current().error, null);
	assert.equal(
		state.current().profileIssue,
		"Invalid override; bundled profile selected",
	);
	const pending = state.begin();
	state.stop();
	assert.equal(state.succeed(pending, [audit], 200), false);
	assert.equal(state.current().checking, false);
});
test("readers cannot mutate retained audit values or profile counts", () => {
	let updates = 0;
	const state = new WatchAuditState(() => updates++);
	state.setProfile([target], null);
	state.succeed(state.begin(), [audit], 100);
	const copy = state.current();
	copy.targets = 100;
	copy.audits![0]!.checks[0]!.actual = false;
	assert.equal(state.current().targets, 1);
	assert.equal(state.current().audits![0]!.checks[0]!.actual, true);
	assert.equal(updates, 3);
});
