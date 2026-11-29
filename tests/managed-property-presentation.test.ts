import assert from "node:assert/strict";
import test from "node:test";
import registryData from "../src/compatible-plugin-registry.json";
import type { CompatibleRegistry } from "../src/catalog-types";
import { effectivePropertyDescriptors } from "../src/property-metadata";
import { planManagedProperties } from "../src/managed-property-plan";
import { propertyPresentation } from "../src/managed-property-presentation";

const registry = registryData as CompatibleRegistry;
const descriptors = effectivePropertyDescriptors(registry);
const present = (source: string, global: boolean) =>
	propertyPresentation(
		planManagedProperties(source, global, descriptors),
		descriptors,
		registry,
	);
test("local panel presentation keeps Book's contract and declares no unreviewed implementation", () => {
	for (const lines of [
		[
			"panel: |-\n  icon: lucide:alert-triangle\n  accent: '#e04b0b'",
			"title: Authored",
		],
		[
			"title: Authored",
			"panel: |-\n  icon: lucide:alert-triangle\n  accent: '#e04b0b'",
			"unrelated: true",
		],
		[
			"title: Authored",
			"panel: |-\n  icon: lucide:alert-triangle\n  accent: '#e04b0b'",
		],
	]) {
		const result = present(`---\n${lines.join("\n")}\n---\n`, false);
		assert.equal(result.properties.length, 1);
		assert.equal(result.properties[0]!.key, "panel");
		assert.equal(result.properties[0]!.contract, "book-appearance/v2");
		assert.equal(
			result.properties[0]!.scope,
			"Local book settings note only",
		);
		assert.deepEqual(result.properties[0]!.providers, []);
		assert.deepEqual(result.issues, []);
	}
});
test("global labels follow source order without claiming invalid or wrong-scope settings", () => {
	const result = present(
		"---\nadd-date-to-new-notes: false\ntitle: Authored\nexercise-preview-size-limit: 50 MB\npanel: 'icon: lucide:book'\ntemplate-date-format: false\n---\n",
		true,
	);
	assert.deepEqual(
		result.properties.map((p) => p.key),
		["add-date-to-new-notes", "exercise-preview-size-limit"],
	);
	assert.equal(
		result.properties[0]!.scope,
		"Global and local settings notes; inherited",
	);
	assert.equal(result.properties[1]!.providers.length, 2);
	assert.match(result.properties[1]!.providers[0]!, /Obsidian/);
	assert.equal(result.issues.length, 2);
});
test("provider details require an exact reviewed property and owner version", () => {
	const source = "---\nexercise-preview-size-limit: 50 MB\n---\n";
	const plan = planManagedProperties(source, true, descriptors);
	const wrong = structuredClone(registry);
	wrong.providers.forEach((provider) => {
		provider.implements.version += 1;
	});
	assert.deepEqual(
		propertyPresentation(plan, descriptors, wrong).properties[0]!.providers,
		[],
	);
	const wrongKey = structuredClone(registry);
	wrongKey.providers.forEach((provider) => {
		provider.propertyIds = ["unrelated"];
	});
	assert.deepEqual(
		propertyPresentation(plan, descriptors, wrongKey).properties[0]!
			.providers,
		[],
	);
});
test("metadata refresh uses reviewed copy without requiring a hardcoded key entry", () => {
	const fresh = structuredClone(registry);
	fresh.properties[0]!.description = "Updated reviewed explanation.";
	const result = propertyPresentation(
		planManagedProperties(
			"---\nexercise-preview-size-limit: 50 MB\n---\n",
			true,
			fresh.properties,
		),
		fresh.properties,
		fresh,
	);
	assert.equal(
		result.properties[0]!.description,
		"Updated reviewed explanation.",
	);
	assert.deepEqual(present("---\ntitle: Authored\n---\n", true), {
		properties: [],
		issues: [],
	});
});
