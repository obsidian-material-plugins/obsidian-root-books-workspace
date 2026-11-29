import assert from "node:assert/strict";
import test from "node:test";
import {
	BUNDLED_CATALOG_DATE,
	BUNDLED_CATALOG_REVISION,
	bundledCompatibleSettings,
	compatibleCapabilities,
	compatibleSettings,
} from "../src/compatible-catalog";
import base from "../src/compatible-plugin-registry.json";
import type { CompatibleRegistry } from "../src/catalog-types";
import { parseCompatibleRegistry } from "../src/catalog-validation";

test("the offline catalog exposes reviewed provider hosts and contract ownership", () => {
	const entries = bundledCompatibleSettings();
	const preview = entries.find(
		({ key }) => key === "exercise-preview-size-limit",
	);
	assert.ok(preview);
	assert.equal(preview.ownerContract, "exercise-preview-limit");
	assert.equal(preview.ownerVersion, 2);
	assert.equal(preview.scope, "global");
	assert.equal(preview.availableIn, "Obsidian and Quartz");
	assert.deepEqual(preview.providerIds, [
		"obsidian-exerciser",
		"quartz-exerciser",
	]);
	assert.ok(preview.description.trim().split(/\s+/).length <= 50);
	assert.ok(!entries.some(({ key }) => key === "prefix-new-dates"));
	const sorting = entries.find(({ key }) => key === "sorting-spec");
	assert.ok(sorting);
	assert.equal(sorting.scope, "both-targeted");
	assert.deepEqual(sorting.providerIds, [
		"obsidian-custom-sort",
		"quartz-custom-sort",
	]);
	assert.ok(BUNDLED_CATALOG_REVISION > 0);
	assert.match(BUNDLED_CATALOG_DATE, /^\d{4}-\d{2}-\d{2}$/);
});

test("per-note discovery offers both hosts without inventing orderable keys", () => {
	const registry = structuredClone(base) as CompatibleRegistry;
	registry.providers = registry.providers.filter((provider) =>
		provider.propertyIds.includes("exercise-preview-size-limit"),
	);
	registry.properties = [];
	registry.capabilities = [
		{
			id: "exercise-projects",
			name: "Exercise projects",
			description: "Exercise manifest support.",
			owner: { id: "exercise-manifest", version: 1 },
			kind: "per-note",
		},
	];
	for (const provider of registry.providers) {
		provider.implements = { id: "exercise-manifest", version: 1 };
		provider.propertyIds = [];
		provider.capabilityIds = ["exercise-projects"];
	}
	const validated = parseCompatibleRegistry(JSON.stringify(registry));
	assert.deepEqual(compatibleSettings(validated), []);
	const [entry] = compatibleCapabilities(validated);
	assert.equal(entry?.key, null);
	assert.equal(entry?.scope, "per-note");
	assert.equal(entry?.name, "Exercise projects");
	assert.equal(entry?.availableIn, "Obsidian and Quartz");
	assert.deepEqual(entry?.providerIds, [
		"obsidian-exerciser",
		"quartz-exerciser",
	]);
});
