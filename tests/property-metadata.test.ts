import assert from "node:assert/strict";
import test from "node:test";
import {
	effectivePropertyDescriptors,
	portablePropertyMetadata,
} from "../src/property-metadata";
import {
	normalizePropertyOrder,
	organizeSettingsFrontmatter,
} from "../src/property-organizer";
import { planManagedProperties } from "../src/managed-property-plan";

test("canonical local prefix and book/workflow fields use validated metadata in markers and ordering", () => {
	const descriptors = effectivePropertyDescriptors();
	const prefix = descriptors.find(
		(property) => property.key === "add-date-to-new-notes",
	)!;
	assert.equal(prefix.scope, "both-inherited");
	assert.equal(prefix.owner.id, "note-workflow");
	const source =
		"---\nadd-date-to-new-notes: true\ntitle: Authored\n---\nBody\n";
	assert.deepEqual(
		planManagedProperties(source, false, descriptors).issues,
		[],
	);
	assert.equal(
		planManagedProperties(source, false, descriptors).properties[0]?.key,
		prefix.key,
	);
	const result = organizeSettingsFrontmatter(source, {
		position: "bottom",
		order: [],
		isGlobal: false,
		completeGlobal: true,
		properties: portablePropertyMetadata(descriptors),
	});
	assert.ok(!result.includes("new-note-template:"));
	assert.ok(result.indexOf("title:") < result.indexOf(prefix.key));
});

test("a newly reviewed key participates without a fixed allowlist and a removed descriptor leaves authored values intact", () => {
	const properties = [
		{
			key: "reviewed-new-key",
			owner: "reviewed-owner",
			scope: "global" as const,
		},
	];
	const order = normalizePropertyOrder(["reviewed-new-key"], properties);
	const source =
		"---\nreviewed-new-key: |\n  retain this text\ntitle: Authored\n---\nBody\n";
	const result = organizeSettingsFrontmatter(source, {
		position: "bottom",
		order,
		properties,
		isGlobal: true,
		completeGlobal: false,
	});
	assert.ok(result.indexOf("title:") < result.indexOf("reviewed-new-key:"));
	assert.ok(result.includes("reviewed-new-key: |\n  retain this text"));
	assert.equal(
		organizeSettingsFrontmatter(source, {
			position: "bottom",
			order,
			properties: [],
			isGlobal: true,
			completeGlobal: false,
		}),
		source,
	);
});
