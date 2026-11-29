import assert from "node:assert/strict";
import test from "node:test";
import registry from "../src/compatible-plugin-registry.json";
import type { CompatibleRegistry } from "../src/catalog-types";
import { planManagedProperties } from "../src/managed-property-plan";

const descriptors = (registry as CompatibleRegistry).properties;
test("missing and empty frontmatter has neither marker nor error", () => {
	for (const source of [
		"Body\n",
		"---\n\n---\nBody\n",
		"---\n# comment\n---\n",
	]) {
		assert.deepEqual(planManagedProperties(source, true, descriptors), {
			properties: [],
			issues: [],
		});
	}
});
test("only present, valid keys in the right scope receive a marker range", () => {
	const source =
		'---\r\ntitle: Authored\r\nexercise-preview-size-limit: "50 MB"\r\n---\r\nBody\r\n';
	const plan = planManagedProperties(source, true, descriptors);
	assert.equal(plan.properties.length, 1);
	assert.equal(
		source.slice(plan.properties[0]!.from, plan.properties[0]!.to),
		'exercise-preview-size-limit: "50 MB"',
	);
	assert.deepEqual(plan.issues, []);
	const local = planManagedProperties(source, false, descriptors);
	assert.deepEqual(local.properties, []);
	assert.match(local.issues[0]!, /scope/);
	for (const value of ["false", "0", '""', '"bad"', "{}"]) {
		const invalid = planManagedProperties(
			`---\nexercise-preview-size-limit: ${value}\n---\n`,
			true,
			descriptors,
		);
		assert.deepEqual(invalid.properties, []);
		assert.match(invalid.issues[0]!, /invalid value/);
	}
	assert.deepEqual(
		planManagedProperties("---\ntitle: Only\n---\n", true, descriptors)
			.properties,
		[],
	);
});

test("only valid key tokens are annotated regardless of position and intervening keys", () => {
	// Synthetic descriptors test source ranges; they are never registry listings.
	const two = [
		descriptors[0]!,
		{ ...descriptors[0]!, id: "second", key: "second" },
	];
	const contiguous = planManagedProperties(
		"---\nexercise-preview-size-limit: 50\nsecond: 100\ntitle: Authored\n---\n",
		true,
		two,
	);
	assert.equal(contiguous.properties.length, 2);
	const separated = planManagedProperties(
		"---\nexercise-preview-size-limit: 50\ntitle: Authored\nsecond: 100\n---\n",
		true,
		two,
	);
	assert.deepEqual(
		separated.properties.map((p) =>
			"---\nexercise-preview-size-limit: 50\ntitle: Authored\nsecond: 100\n---\n".slice(
				p.from,
				p.keyTo,
			),
		),
		["exercise-preview-size-limit", "second"],
	);
});

test("wrong-scope keys remain feedback and never receive a valid setting annotation", () => {
	const middle = planManagedProperties(
		'---\ntitle: Authored\nsorting-spec: "< a-z"\nexercise-preview-size-limit: 50 MB\n---\n',
		false,
		descriptors,
	);
	assert.equal(middle.properties.length, 1);
	assert.match(middle.issues[0]!, /scope/);
	const bottom = planManagedProperties(
		'---\ntitle: Authored\nsorting-spec: "< a-z"\n---\n',
		false,
		descriptors,
	);
	assert.equal(bottom.properties.length, 1);
});

test("malformed, duplicate, or alias-bearing YAML is never presented as valid settings", () => {
	for (const source of [
		"---\nexercise-preview-size-limit: [\n---\n",
		"---\nexercise-preview-size-limit: 50\nexercise-preview-size-limit: 100\n---\n",
		"---\nlimit: &limit 50\nexercise-preview-size-limit: *limit\n---\n",
	]) {
		const plan = planManagedProperties(source, true, descriptors);
		assert.deepEqual(plan.properties, []);
		assert.ok(plan.issues.length);
	}
});
