import assert from "node:assert/strict";
import test from "node:test";
import base from "../src/compatible-plugin-registry.json";
import registryCases from "./fixtures/compatible-registry-v1.json";
import descriptorCases from "./fixtures/property-descriptor-v1.json";
import {
	MAX_CATALOG_BYTES,
	parseCompatibleRegistry,
	validateCompatibleProperty,
	validateCompatiblePropertyShape,
} from "../src/catalog-validation";

interface Fixture {
	id: string;
	valid: boolean;
	error?: string;
	validation?: string;
	duplicate?: string;
	changes?: {
		path: (string | number)[];
		value?: unknown;
		repeatWord?: string;
		count?: number;
	}[];
}
function record(value: unknown): Record<string | number, unknown> {
	assert.ok(value && typeof value === "object");
	return value as Record<string | number, unknown>;
}
function changed(initial: unknown, fixture: Fixture): unknown {
	const value = structuredClone(initial);
	for (const change of fixture.changes ?? []) {
		const parent = change.path
			.slice(0, -1)
			.reduce((node: unknown, key) => record(node)[key], value);
		record(parent)[change.path.at(-1)!] = change.repeatWord
			? Array(change.count).fill(change.repeatWord).join(" ")
			: structuredClone(change.value);
	}
	if (fixture.duplicate) {
		const registry = value as typeof base;
		const property = structuredClone(
			registry.properties[0],
		)! as unknown as Record<string, unknown>;
		if (["property", "owner", "alias"].includes(fixture.duplicate)) {
			if (fixture.duplicate !== "property")
				property.id = "competing-descriptor";
			if (fixture.duplicate === "owner")
				property.owner = { id: "book-appearance", version: 2 };
			if (fixture.duplicate === "alias") {
				record(registry.properties[0]).aliases = [
					{
						key: "old-preview-limit",
						scope: "global",
						mode: "read-only-migration",
						conflict: "report",
					},
				];
				property.key = "old-preview-limit";
			}
			(registry.properties as unknown[]).push(property);
		} else if (fixture.duplicate === "third-party") {
			const provider = structuredClone(
				registry.providers[0],
			)! as unknown as Record<string, unknown>;
			provider.id = "reviewed-example-provider";
			provider.classification = "third-party";
			provider.repository =
				"https://github.com/reviewed-example/preview-provider";
			const revision = record(provider.package).revision as string;
			provider.installation = {
				kind: "documentation",
				url: `${provider.repository as string}/blob/${revision}/README.md`,
			};
			provider.verification = {
				reviewedOn: "2026-10-27",
				evidence: [
					`${provider.repository as string}/blob/${revision}/src/config.ts`,
				],
				note: "Synthetic reviewed-provider fixture; not a real installation recommendation.",
			};
			(registry.providers as unknown[]).push(provider);
		}
	}
	return value;
}
for (const fixture of registryCases.cases as Fixture[])
	test(`runtime registry contract: ${fixture.id}`, () => {
		const run = () =>
			parseCompatibleRegistry(JSON.stringify(changed(base, fixture)));
		if (fixture.valid) assert.doesNotThrow(run);
		else if (fixture.error) assert.throws(run, new RegExp(fixture.error));
		else assert.throws(run);
	});
for (const fixture of descriptorCases.cases as Fixture[])
	test(`runtime property contract: ${fixture.id}`, () => {
		const value = changed(base.properties[0], fixture);
		const run = () =>
			fixture.validation === "schema"
				? validateCompatiblePropertyShape(value)
				: validateCompatibleProperty(value);
		if (fixture.valid) assert.doesNotThrow(run);
		else if (fixture.error) assert.throws(run, new RegExp(fixture.error));
		else assert.throws(run);
	});
test("raw catalog size is checked before JSON parsing and includes UTF-8 bytes", () => {
	assert.throws(
		() => parseCompatibleRegistry(" ".repeat(MAX_CATALOG_BYTES + 1)),
		/256 KiB/,
	);
	assert.throws(
		() => parseCompatibleRegistry("😀".repeat(MAX_CATALOG_BYTES / 3)),
		/256 KiB/,
	);
	assert.throws(() => parseCompatibleRegistry("{"));
});
test("duplicate JSON keys reject the entire snapshot, including nested and escaped keys", () => {
	const raw = JSON.stringify(base);
	for (const candidate of [
		raw.replace(
			`"revision":${base.revision}`,
			`"revision":999,"revision":${base.revision}`,
		),
		raw.replace(
			`"revision":${base.revision}`,
			`"revis\\u0069on":999,"revision":${base.revision}`,
		),
		raw.replace('"host":"obsidian"', '"host":"quartz","host":"obsidian"'),
	]) {
		assert.notEqual(candidate, raw);
		assert.throws(
			() => parseCompatibleRegistry(candidate),
			/duplicate keys/,
		);
	}
});

test("catalog data cannot introduce remote schemas, executable fields, or undeclared contract versions", () => {
	for (const change of [
		{
			path: ["properties", 0, "valueSchema"],
			value: "https://attacker.invalid/schema.json",
		},
		{ path: ["properties", 0, "owner", "version"], value: 999 },
		{ path: ["$schema"], value: "https://attacker.invalid/schema.json" },
	])
		assert.throws(() =>
			parseCompatibleRegistry(
				JSON.stringify(
					changed(base, {
						id: "invalid",
						valid: false,
						changes: [change],
					}),
				),
			),
		);
});
