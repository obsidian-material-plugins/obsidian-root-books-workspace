import assert from "node:assert/strict";
import test from "node:test";
import { readBookHealthCapability } from "../src/book-health-api";
import type { CompanionApi } from "../src/companion-integration";

test("only a declared active book owner supplies bounded, copied diagnostics", () => {
	const item = {
		id: "missing",
		label: "Book notes",
		detail: "Missing Book/index.md",
		status: "error" as const,
	};
	const api = {
		pluginId: "book-workspace",
		capabilities: { bookHealth: 1 },
		getStatus: () => ({
			apiVersion: 1,
			pluginId: "book-workspace",
			state: "active",
			services: ["book-appearance"],
		}),
		readBookHealth: () => [item],
	} as unknown as CompanionApi;
	assert.deepEqual(readBookHealthCapability(api), [item]);
	assert.notEqual(readBookHealthCapability(api)?.[0], item);
	api.readBookHealth = () => [item, item];
	assert.equal(readBookHealthCapability(api)?.[0]?.status, "warning");
	delete api.capabilities;
	assert.equal(readBookHealthCapability(api), undefined);
	assert.equal(readBookHealthCapability(undefined), undefined);
});
