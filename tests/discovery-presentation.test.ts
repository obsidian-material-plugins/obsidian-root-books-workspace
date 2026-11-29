import assert from "node:assert/strict";
import test from "node:test";
import {
	moveProperty,
	summarizeProviderStates,
} from "../src/discovery-presentation";

test("a host summary exposes mixed, missing and unverified providers honestly", () => {
	assert.equal(
		summarizeProviderStates(["enabled", "disabled"]),
		"Mixed · see details",
	);
	assert.equal(
		summarizeProviderStates(["enabled", "unknown"]),
		"Mixed · see details",
	);
	assert.equal(summarizeProviderStates(["enabled", "enabled"]), "On");
	assert.equal(summarizeProviderStates(["missing"]), "Not installed");
	assert.equal(summarizeProviderStates(["not-configured"]), "Not configured");
	assert.equal(summarizeProviderStates(["inconsistent"]), "Check project");
	assert.equal(summarizeProviderStates([]), "Unknown");
});

test("order drafts move one complete key without mutating saved preferences or inserting defaults", () => {
	const saved = Object.freeze(["sorting-spec", "panel", "new-note-template"]);
	const moved = moveProperty(saved, "panel", -1);
	assert.deepEqual(saved, ["sorting-spec", "panel", "new-note-template"]);
	assert.deepEqual(moved, ["panel", "sorting-spec", "new-note-template"]);
	assert.deepEqual(moveProperty(saved, "sorting-spec", -1), saved);
	assert.deepEqual(moveProperty(saved, "new-note-template", 1), saved);
	assert.deepEqual(moveProperty(saved, "absent", 1), saved);
});
