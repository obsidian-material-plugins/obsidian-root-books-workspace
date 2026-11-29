import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import type { App } from "obsidian";
import type { WatchedTarget } from "../src/types";
import { watchAuditIssueKeys } from "../src/integration-audit";
registerHooks({
	resolve(specifier, context, next) {
		return specifier === "obsidian"
			? {
					url: new URL("./obsidian-runtime-stub.ts", import.meta.url)
						.href,
					shortCircuit: true,
				}
			: next(specifier, context);
	},
});
const { auditWatchTargets, availableTargetSettingPaths, enableWatchedTarget } =
	await import("../src/integrations");
const target: WatchedTarget = {
	kind: "community-plugin",
	id: "example",
	name: "Example",
	purpose: "Fixture",
	requireEnabled: true,
	checks: [
		{ path: "flag", label: "Flag", comparison: "equals", expected: false },
	],
};
function fixture() {
	const disk = new Map<string, string>([
		["config/plugins/example/data.json", '{"flag":false}'],
	]);
	const probes: string[] = [];
	const enabled = new Set<string>();
	let enables = 0;
	const manifests: Record<
		string,
		{ id: string; name: string; version: string }
	> = { example: { id: "example", name: "Example", version: "1.0.0" } };
	const app = {
		vault: {
			configDir: "config",
			adapter: {
				exists: async (path: string) => {
					probes.push(path);
					return disk.has(path);
				},
				read: async (path: string) => disk.get(path)!,
				write: () => assert.fail("Audits never write"),
			},
		},
		plugins: {
			manifests,
			enabledPlugins: enabled,
			plugins: {},
			enablePluginAndSave: async (id: string) => {
				enables++;
				enabled.add(id);
			},
		},
		internalPlugins: {
			plugins: { core: { enabled: true, options: undefined } },
		},
	} as unknown as App;
	return { app, disk, probes, enabled, manifests, enables: () => enables };
}
test("unreadable community values are unavailable rather than missing or a fabricated mismatch", async () => {
	const f = fixture();
	f.enabled.add("example");
	f.disk.set("config/plugins/example/data.json", "{");
	const [audit] = await auditWatchTargets(f.app, [target]);
	assert.ok(audit?.unavailable);
	assert.match(
		audit.unavailable ?? "",
		/config\/plugins\/example\/data\.json/,
	);
	assert.equal(audit?.configured, false);
	assert.deepEqual(watchAuditIssueKeys(audit), [
		"community-plugin:example:unavailable",
	]);
	await assert.rejects(
		availableTargetSettingPaths(f.app, "community-plugin", "example"),
	);
	f.disk.set("config/plugins/example/data.json", '{"flag":false}');
	const [recovered] = await auditWatchTargets(f.app, [target]);
	assert.equal(recovered?.configured, true);
	assert.deepEqual(watchAuditIssueKeys(recovered), []);
});
test("core and safe Obsidian option file errors remain distinct and never read Keychain data", async () => {
	const f = fixture();
	f.disk.set("config/core.json", "[]");
	f.disk.set("config/appearance.json", '{"duplicate":1,"duplicate":2}');
	for (const watched of [
		{ ...target, kind: "core-plugin" as const, id: "core" },
		{
			...target,
			kind: "obsidian" as const,
			id: "app",
			requireEnabled: false,
		},
	]) {
		const [audit] = await auditWatchTargets(f.app, [watched]);
		assert.ok(audit?.unavailable);
		assert.match(
			audit.unavailable ?? "",
			watched.kind === "core-plugin"
				? /config\/core\.json must contain a JSON object/
				: /config\/appearance\.json must contain valid JSON without duplicate keys/,
		);
		assert.doesNotMatch(audit.unavailable ?? "", /Profile JSON/);
	}
	assert.equal(
		f.probes.some((path) => path.toLowerCase().includes("keychain")),
		false,
	);
	assert.equal(f.enables(), 0);
});
test("missing and disabled targets retain their actual status and read-only audit behavior", async () => {
	const f = fixture();
	const [disabled, missing] = await auditWatchTargets(f.app, [
		target,
		{ ...target, id: "missing" },
	]);
	assert.equal(disabled?.installed, true);
	assert.equal(disabled?.enabled, false);
	assert.equal(disabled?.unavailable, undefined);
	assert.deepEqual(watchAuditIssueKeys(disabled), [
		"community-plugin:example:disabled",
	]);
	assert.equal(missing?.installed, false);
	assert.equal(missing?.unavailable, undefined);
	assert.equal(f.enables(), 0);
});
test("explicit Enable revalidates installation and avoids enabling a missing or already-enabled target", async () => {
	const f = fixture();
	assert.equal(
		await enableWatchedTarget(f.app, {
			kind: "community-plugin",
			id: "missing",
		}),
		false,
	);
	assert.equal(f.enables(), 0);
	assert.equal(await enableWatchedTarget(f.app, target), true);
	assert.equal(f.enables(), 1);
	assert.equal(await enableWatchedTarget(f.app, target), true);
	assert.equal(f.enables(), 1);
	delete f.manifests.example;
	f.enabled.delete("example");
	assert.equal(await enableWatchedTarget(f.app, target), false);
	assert.equal(f.enables(), 1);
});

test("the core registry distinguishes absent plugins from disabled ones even with a synthesizing getter", async () => {
	const f = fixture();
	let lookups = 0;
	Object.assign(f.app, {
		internalPlugins: {
			plugins: { core: { enabled: false } },
			getPluginById: () => {
				lookups++;
				return { enabled: false };
			},
		},
	});
	const core = {
		...target,
		kind: "core-plugin" as const,
		id: "core",
		checks: [],
	};
	const [disabled, missing] = await auditWatchTargets(f.app, [
		core,
		{ ...core, id: "missing" },
	]);
	assert.equal(disabled?.installed, true);
	assert.equal(disabled?.enabled, false);
	assert.equal(missing?.installed, false);
	assert.equal(missing?.unavailable, undefined);
	assert.deepEqual(watchAuditIssueKeys(missing), [
		"core-plugin:missing:not-installed",
	]);
	assert.equal(lookups, 0);
});

test("core Enable rejects absent or removed registry entries and enables a registered target only once", async () => {
	const f = fixture();
	let enables = 0;
	const entries: Record<string, { enabled: boolean }> = {
		core: { enabled: false },
	};
	Object.assign(entries.core!, {
		enable: async (persist: boolean) => {
			assert.equal(persist, true);
			enables++;
			entries.core!.enabled = true;
		},
	});
	Object.assign(f.app, {
		internalPlugins: {
			plugins: entries,
			getPluginById: () => ({ enabled: false }),
			enablePluginAndSave: () =>
				assert.fail("Core Enable must use its own entry"),
		},
	});
	const core = { kind: "core-plugin" as const, id: "core" };
	assert.equal(
		await enableWatchedTarget(f.app, { ...core, id: "missing" }),
		false,
	);
	assert.equal(enables, 0);
	assert.equal(await enableWatchedTarget(f.app, core), true);
	assert.equal(await enableWatchedTarget(f.app, core), true);
	assert.equal(enables, 1);
	delete entries.core;
	assert.equal(await enableWatchedTarget(f.app, core), false);
	assert.equal(enables, 1);
});

test("a null core lookup result without a registry is absent, not installed", async () => {
	const f = fixture();
	Object.assign(f.app, { internalPlugins: { getPluginById: () => null } });
	const core = {
		...target,
		kind: "core-plugin" as const,
		id: "missing",
		checks: [],
	};
	const [audit] = await auditWatchTargets(f.app, [core]);
	assert.equal(audit?.installed, false);
	assert.deepEqual(watchAuditIssueKeys(audit), [
		"core-plugin:missing:not-installed",
	]);
	assert.equal(await enableWatchedTarget(f.app, core), false);
});

test("unsupported, refused and rejected core Enable never claim success or use community methods", async () => {
	const f = fixture();
	const entry: {
		enabled: boolean;
		enable?: (persist: boolean) => Promise<void>;
	} = { enabled: false };
	Object.assign(f.app, {
		internalPlugins: {
			plugins: { core: entry },
			enablePluginAndSave: () =>
				assert.fail("No community-style core fallback"),
		},
	});
	const core = { kind: "core-plugin" as const, id: "core" };
	assert.equal(await enableWatchedTarget(f.app, core), false);
	entry.enable = async (persist) => {
		assert.equal(persist, true);
	};
	assert.equal(await enableWatchedTarget(f.app, core), false);
	entry.enable = async () => {
		throw new Error("Host rejected enable");
	};
	await assert.rejects(
		enableWatchedTarget(f.app, core),
		/Host rejected enable/,
	);
	assert.equal(entry.enabled, false);
});
