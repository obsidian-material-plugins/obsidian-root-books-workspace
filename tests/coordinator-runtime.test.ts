import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import type { App } from "obsidian";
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

import type {
	CompanionApi,
	CompanionService,
	CompanionHandoff,
} from "../src/companion-integration";
const { readCoordinatorFence } = await import("../src/companion-integration");
const { default: Coordinator } = await import("../src/main");
const { auditCoordinatorHealth } = await import("../src/coordinator-health");
const windowBefore = Object.getOwnPropertyDescriptor(globalThis, "window");
test.beforeEach(() =>
	Object.defineProperty(globalThis, "window", {
		value: { setInterval: () => 1 },
		configurable: true,
	}),
);
test.afterEach(() => {
	if (windowBefore) Object.defineProperty(globalThis, "window", windowBefore);
	else Reflect.deleteProperty(globalThis, "window");
});
function provider(
	id: string,
	services: readonly CompanionService[],
	active = false,
) {
	let state = active
		? ("active" as const)
		: ("suspended" as "active" | "suspended");
	const calls: string[] = [];
	const api: CompanionApi = {
		apiVersion: 1,
		pluginId: id,
		services,
		contracts: [
			{ id: "companion-integration", version: 1 },
			...(services.includes("note-workflow")
				? [{ id: "note-workflow", version: 1 }]
				: [
						{ id: "book-appearance", version: 2 },
						{ id: "settings-note-convention", version: 1 },
					]),
		],
		getStatus: () => ({ apiVersion: 1, pluginId: id, services, state }),
		startServices: async () => {
			calls.push("start");
			state = "active";
		},
		stopServices: async () => {
			calls.push("stop");
			state = "suspended";
		},
		openSettings: () => {},
	};
	return { api, calls };
}
function fixture() {
	const disk = new Map([
		["index.md", "---\ntitle: Authored\n---\nBody\n"],
		[".obsidian-to-quartz-workspace.json", "inert"],
	]);
	const probes: string[] = [];
	const writes: string[] = [];
	const events: string[] = [];
	const commands: string[] = [];
	const enabled = new Set<string>();
	const plugins: Record<string, unknown> = {};
	const manifests: Record<string, unknown> = {};
	let saves = 0;
	const app = {
		vault: {
			configDir: "vault-config",
			adapter: {
				exists: async (file: string) => {
					probes.push(file);
					return disk.has(file);
				},
				read: async (file: string) => disk.get(file)!,
				write: async (file: string, raw: string) => {
					writes.push(file);
					disk.set(file, raw);
				},
				remove: async (file: string) => {
					writes.push(file);
					disk.delete(file);
				},
			},
			on: (event: string) => {
				events.push(event);
			},
			getMarkdownFiles: () => [],
		},
		plugins: { enabledPlugins: enabled, plugins, manifests },
		workspace: { onLayoutReady: () => {} },
	};
	const plugin = new Coordinator(
		app as unknown as App,
		{ id: "root-books-workspace" } as never,
	);
	plugin.addCommand = (command) => {
		commands.push(command.id);
		return command;
	};
	plugin.saveData = async () => {
		saves++;
	};
	const controls = plugin as unknown as {
		initialize(): Promise<void>;
		reconcileCompanions(): Promise<void>;
		startPropertyTools(): void;
		pollWatchAudit(): Promise<void>;
		companionHandoff: CompanionHandoff;
		noteOrganizer: { dispose(): Promise<void> } | null;
	};
	controls.startPropertyTools = () => {};
	return {
		plugin,
		controls,
		disk,
		probes,
		writes,
		events,
		commands,
		enabled,
		plugins,
		manifests,
		saves: () => saves,
		start: async () => {
			await plugin.onload();
			plugin.watchTargets = [];
			await controls.initialize();
		},
	};
}
test("QWS alone initializes read-only monitoring and task commands without domain listeners or writes", async () => {
	const f = fixture();
	const before = new Map(f.disk);
	await f.start();
	assert.equal(f.plugin.runtimeCoordinatorState().initialized, true);
	assert.equal(f.plugin.runtimeCoordinatorState().newNotePipeline, false);
	assert.equal(f.plugin.runtimeCoordinatorState().bookDecorations, false);
	assert.equal(
		f.plugin.serviceSettingsAccess("book-appearance").state,
		"missing",
	);
	assert.equal(
		f.plugin.serviceSettingsAccess("note-workflow").state,
		"missing",
	);
	assert.deepEqual(f.events, []);
	assert.deepEqual(f.commands, [
		"open-monitoring",
		"arrange-shared-properties",
		"browse-compatible-plugins",
	]);
	assert.deepEqual(f.disk, before);
	assert.deepEqual(f.writes, []);
	assert.equal(f.saves(), 0);
	assert.ok(
		!f.probes.some(
			(path) =>
				path.includes("obsidian-to-quartz-workspace") ||
				path.includes("root-books-watch-profile"),
		),
	);
	f.plugin.onunload();
	await readCoordinatorFence()?.draining;
});
test("late companion enablement starts only its API and disabling drains it without a substitute", async () => {
	const f = fixture();
	await f.start();
	const owner = provider("inherited-note-workflow", ["note-workflow"]);
	f.plugins[owner.api.pluginId] = { compatiblePluginApi: owner.api };
	f.manifests[owner.api.pluginId] = {};
	f.enabled.add(owner.api.pluginId);
	await f.controls.pollWatchAudit();
	assert.deepEqual(owner.calls, ["start"]);
	assert.equal(f.plugin.runtimeCoordinatorState().newNotePipeline, true);
	f.enabled.delete(owner.api.pluginId);
	await f.controls.pollWatchAudit();
	assert.deepEqual(owner.calls, ["start", "stop"]);
	assert.equal(f.plugin.runtimeCoordinatorState().newNotePipeline, false);
	assert.equal(
		f.plugin.serviceSettingsAccess("note-workflow").state,
		"disabled",
	);
	assert.deepEqual(f.writes, []);
	assert.deepEqual(f.events, []);
	f.plugin.onunload();
	await readCoordinatorFence()?.draining;
});
test("a companion active before QWS remains active after QWS unload", async () => {
	const f = fixture();
	const owner = provider(
		"book-workspace",
		["book-appearance", "book-naming"],
		true,
	);
	f.plugins[owner.api.pluginId] = { compatiblePluginApi: owner.api };
	f.enabled.add(owner.api.pluginId);
	await f.start();
	assert.deepEqual(owner.calls, []);
	assert.equal(
		f.plugin.runtimeCoordinatorState().bookAppearanceProvider,
		"Book Settings",
	);
	f.plugin.onunload();
	await readCoordinatorFence()?.draining;
	assert.equal(owner.api.getStatus().state, "active");
	assert.deepEqual(owner.calls, []);
});
test("incompatible and getter-bearing enabled plugins expose recovery without probing a private API", async () => {
	const f = fixture();
	f.enabled.add("book-workspace");
	f.plugins["book-workspace"] = Object.defineProperty(
		{},
		"compatiblePluginApi",
		{ get: () => assert.fail("Getter must not run") },
	);
	await f.start();
	assert.equal(
		f.plugin.serviceSettingsAccess("book-naming").state,
		"incompatible",
	);
	assert.deepEqual(f.writes, []);
	assert.equal(f.plugin.runtimeCoordinatorState().bookDecorations, false);
	f.enabled.clear();
	await f.controls.pollWatchAudit();
	f.plugin.onunload();
	await readCoordinatorFence()?.draining;
});
test("unsupported API versions never invoke provider methods or activate substitute writers", async () => {
	const f = fixture();
	const before = new Map(f.disk);
	const owner = provider("inherited-note-workflow", ["note-workflow"]);
	f.enabled.add(owner.api.pluginId);
	f.plugins[owner.api.pluginId] = {
		compatiblePluginApi: {
			...owner.api,
			apiVersion: 2,
			getStatus: () => assert.fail("Unsupported status must not run"),
		},
	};
	await f.start();
	await f.controls.pollWatchAudit();
	assert.equal(
		f.plugin.serviceSettingsAccess("note-workflow").state,
		"incompatible",
	);
	assert.equal(f.plugin.runtimeCoordinatorState().newNotePipeline, false);
	assert.deepEqual(owner.calls, []);
	assert.deepEqual(f.disk, before);
	assert.deepEqual(f.writes, []);
	assert.deepEqual(f.events, []);
	assert.ok(!f.commands.some((id) => /unique|create|rename/.test(id)));
	f.enabled.clear();
	await f.controls.pollWatchAudit();
	f.plugin.onunload();
	await readCoordinatorFence()?.draining;
});
test("public competing claims block actual owner callbacks until explicit selection", async () => {
	const f = fixture();
	const before = new Map(f.disk);
	const owner = provider("inherited-note-workflow", ["note-workflow"]);
	const other = provider("other-workflow", ["note-workflow"]);
	f.enabled.add(owner.api.pluginId);
	f.plugins[owner.api.pluginId] = { compatiblePluginApi: owner.api };
	await f.start();
	assert.equal(
		(
			await f.plugin.compatiblePluginCoordinatorApi.adopt(
				other.api,
				other.api.pluginId,
				other.api.services,
			)
		).state,
		"conflict",
	);
	assert.equal(
		f.plugin.serviceSettingsAccess("note-workflow").state,
		"conflict",
	);
	assert.equal(f.plugin.runtimeCoordinatorState().newNotePipeline, false);
	let writes = 0;
	for (const api of [owner.api, other.api]) {
		assert.equal(api.getStatus().state, "suspended");
		await assert.rejects(
			f.controls.companionHandoff.runOwner(
				api,
				"note-workflow",
				async () => {
					writes++;
				},
			),
		);
	}
	assert.equal(writes, 0);
	await f.plugin.chooseCompanionProvider("note-workflow", other.api.pluginId);
	assert.equal(other.api.getStatus().state, "active");
	assert.equal(owner.api.getStatus().state, "suspended");
	await f.controls.pollWatchAudit();
	assert.equal(
		f.plugin.serviceSettingsAccess("note-workflow").state,
		"companion",
	);
	await f.controls.companionHandoff.runOwner(
		other.api,
		"note-workflow",
		async () => {
			writes++;
		},
	);
	assert.equal(writes, 1);
	assert.deepEqual(f.disk, before);
	assert.deepEqual(f.writes, []);
	assert.deepEqual(f.events, []);
	await f.plugin.compatiblePluginCoordinatorApi.release(other.api);
	await f.controls.pollWatchAudit();
	f.plugin.onunload();
	await readCoordinatorFence()?.draining;
});
test("coordinator retains an unconfirmed failed startup through replacement and unrelated missing-owner reconciliation", async () => {
	const f = fixture();
	const owner = provider("inherited-note-workflow", ["note-workflow"]);
	const other = provider("other-workflow", ["note-workflow"]);
	let canStop = false;
	owner.api.startServices = async () => {
		throw new Error("partial start");
	};
	owner.api.stopServices = async () => {
		if (!canStop) throw new Error("still draining");
	};
	owner.api.getStatus = () => ({
		apiVersion: 1,
		pluginId: owner.api.pluginId,
		services: owner.api.services,
		state: canStop ? "suspended" : "conflict",
	});
	f.enabled.add(owner.api.pluginId);
	f.manifests[owner.api.pluginId] = {};
	f.plugins[owner.api.pluginId] = { compatiblePluginApi: owner.api };
	await f.start();
	assert.equal(
		(
			await f.plugin.compatiblePluginCoordinatorApi.adopt(
				other.api,
				other.api.pluginId,
				other.api.services,
			)
		).state,
		"conflict",
	);
	await f.controls.pollWatchAudit();
	assert.equal(
		f.plugin.serviceSettingsAccess("note-workflow").state,
		"conflict",
	);
	assert.equal(f.plugin.runtimeCoordinatorState().newNotePipeline, false);
	assert.deepEqual(other.calls, []);
	await assert.rejects(
		f.plugin.chooseCompanionProvider("note-workflow", owner.api.pluginId),
		/suspension/,
	);
	assert.deepEqual(f.writes, []);
	assert.deepEqual(f.events, []);
	canStop = true;
	f.enabled.clear();
	await f.controls.pollWatchAudit();
	assert.equal(
		f.plugin.serviceSettingsAccess("note-workflow").state,
		"disabled",
	);
	f.plugin.onunload();
	await readCoordinatorFence()?.draining;
});
test("invalid current records pause property selection while monitoring and owner reconciliation continue", async () => {
	const f = fixture();
	f.disk.set("vault-config/plugin-settings.json", "{");
	await f.start();
	assert.match(
		f.plugin.folderNoteConvention.issue ?? "",
		/plugin-settings.json/,
	);
	assert.equal(f.plugin.runtimeCoordinatorState().initialized, true);
	const health = auditCoordinatorHealth(
		f.plugin.runtimeCoordinatorState(),
		f.plugin.folderNoteConvention,
	);
	assert.ok(health.runtime.some((item) => item.status === "error"));
	assert.equal(health.books[0]?.id, "book-provider-diagnostics");
	f.disk.delete("vault-config/plugin-settings.json");
	await f.controls.pollWatchAudit();
	assert.equal(f.plugin.folderNoteConvention.issue, null);
	assert.deepEqual(f.writes, []);
	f.plugin.onunload();
	await readCoordinatorFence()?.draining;
});
test("private settings require the current schema and never import another plugin data file", async () => {
	const f = fixture();
	f.plugin.loadData = () => Promise.resolve({ schemaVersion: 6 });
	await assert.rejects(f.plugin.onload(), /schemaVersion 7/);
	assert.equal(readCoordinatorFence(), undefined);
	assert.deepEqual(f.probes, []);
	assert.deepEqual(f.writes, []);
});
test("only current coordinator preferences are saved and stale callbacks cannot save after unload", async () => {
	const f = fixture();
	let saved: unknown;
	f.plugin.loadData = () =>
		Promise.resolve({
			schemaVersion: 7,
			colorTabs: false,
			filenameCreatedOwnership: {
				"note.md": { key: "created", value: "old" },
			},
			notifyOnAuditIssues: false,
		});
	f.plugin.saveData = (value) => {
		saved = value;
		return Promise.resolve();
	};
	await f.start();
	await f.plugin.saveSettings();
	assert.deepEqual(
		Object.keys(saved as object).sort(),
		[
			"schemaVersion",
			"notifyOnAuditIssues",
			"exportWatchProfileOnStartup",
			"propertyPosition",
			"propertyOrder",
			"completeGlobalProperties",
		].sort(),
	);
	f.plugin.onunload();
	await readCoordinatorFence()?.draining;
	await assert.rejects(f.plugin.saveSettings(), /stopping/);
});
test("coordinator unload publishes and waits for pending property writes", async () => {
	const f = fixture();
	await f.start();
	let finish: () => void = () => assert.fail("missing drain");
	const pending = new Promise<void>((resolve) => {
		finish = resolve;
	});
	f.controls.noteOrganizer = { dispose: () => pending };
	f.plugin.onunload();
	const fence = readCoordinatorFence();
	assert.ok(fence?.draining);
	let done = false;
	void fence.draining.then(() => {
		done = true;
	});
	await Promise.resolve();
	assert.equal(done, false);
	finish();
	await fence.draining;
	assert.equal(done, true);
	assert.equal(readCoordinatorFence(), undefined);
});
