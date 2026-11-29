import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { setTimeout as nodeTimeout } from "node:timers";
import type { App } from "obsidian";
import type { WatchedTarget } from "../src/types";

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
const { openTargetSetting, openTargetSettings } =
	await import("../src/integrations");
const target: WatchedTarget = {
	kind: "obsidian",
	id: "app",
	name: "Options",
	purpose: "",
	requireEnabled: false,
	checks: [],
};

function fixture(schemeLabel = "Base colour scheme") {
	let focused: string | null = null;
	let renders = 0;
	let navigationClicks = 0;
	let returnSlips = 0;
	const view = {
		setInterval: () => 1,
		clearInterval: () => undefined,
		setTimeout: (callback: () => void, delay: number) => {
			const timer = nodeTimeout(callback, delay);
			timer.unref();
			return timer;
		},
	};
	const doc = {
		defaultView: view,
		querySelector: () => null,
		querySelectorAll: () => [],
		body: {
			createEl: () => {
				returnSlips++;
				return {
					setAttribute: () => undefined,
					addEventListener: () => undefined,
					remove: () => undefined,
				};
			},
		},
	};
	function row(name: string) {
		const generation = renders;
		const control = { focus: () => (focused = `${name}:${generation}`) };
		return {
			ownerDocument: doc,
			classList: { add: () => undefined, remove: () => undefined },
			scrollIntoView: () => undefined,
			querySelector: (selector: string) =>
				selector === ".setting-item-name"
					? { textContent: name }
					: control,
		};
	}
	let rows: ReturnType<typeof row>[] = [];
	const content = {
		isConnected: true,
		ownerDocument: doc,
		querySelectorAll: (selector: string) =>
			selector === ".setting-item" ? rows : [],
	};
	function render() {
		renders++;
		focused = null;
		rows = [row(schemeLabel), row("Themes")];
	}
	const manager = {
		pluginTabs: [] as Array<{ id: string }>,
		activeTab: { id: "root-books-workspace", containerEl: content },
		win: { document: doc },
		open: () => undefined,
		openTabById: (id: string) => {
			manager.activeTab.id = id;
			render();
		},
		modalEl: {
			isConnected: true,
			ownerDocument: doc,
			querySelectorAll: () => [
				{
					textContent: "Appearance",
					click: () => {
						navigationClicks++;
						manager.activeTab.id = "appearance";
						render();
					},
				},
			],
		},
	};
	Object.assign(globalThis, {
		window: { activeDocument: doc, setTimeout: nodeTimeout },
		document: doc,
	});
	return {
		app: { setting: manager } as unknown as App,
		manager,
		focused: () => focused,
		renders: () => renders,
		navigationClicks: () => navigationClicks,
		returnSlips: () => returnSlips,
	};
}

test("Options focus survives delayed page replacement and selects the scheme, not Themes", async () => {
	for (const label of ["Base colour scheme", "Base color scheme"]) {
		const f = fixture(label);
		assert.equal(
			await openTargetSetting(
				f.app,
				target,
				"Theme",
				"appearance.theme",
				"Theme",
				"appearance",
			),
			true,
		);
		assert.equal(f.navigationClicks(), 2);
		assert.equal(f.focused(), `${label}:${f.renders()}`);
	}
});

test("leaving the destination cancels delayed navigation and focus", async () => {
	const f = fixture();
	const result = openTargetSetting(
		f.app,
		target,
		"Theme",
		"appearance.theme",
		"Theme",
		"appearance",
	);
	nodeTimeout(() => (f.manager.activeTab.id = "editor"), 150);
	assert.equal(await result, false);
	assert.equal(f.manager.activeTab.id, "editor");
	assert.equal(f.navigationClicks(), 1);
	assert.equal(f.focused(), null);
});

test("closing Settings cancels the pending destination focus", async () => {
	const f = fixture();
	const result = openTargetSetting(
		f.app,
		target,
		"Theme",
		"appearance.theme",
		"Theme",
		"appearance",
	);
	nodeTimeout(() => (f.manager.modalEl.isConnected = false), 150);
	assert.equal(await result, false);
	assert.equal(f.navigationClicks(), 1);
	assert.equal(f.focused(), null);
});

test("core recovery uses the actual Core plugins page with a return action, and preserves registered settings pages", async () => {
	for (const [enabled, hasSettings] of [
		[false, false],
		[true, false],
		[true, true],
	]) {
		const f = fixture();
		Object.assign(f.app, {
			internalPlugins: { plugins: { core: { enabled } } },
		});
		f.manager.pluginTabs = hasSettings ? [{ id: "core" }] : [];
		const requested: string[] = [];
		const open = f.manager.openTabById;
		f.manager.openTabById = (id) => {
			requested.push(id);
			// Native routing accepts the old name but the actual page reports plugins.
			open(id === "core-plugins" ? "plugins" : id);
		};
		openTargetSettings(f.app, {
			...target,
			kind: "core-plugin",
			id: "core",
			requireEnabled: true,
		});
		await new Promise((resolve) => nodeTimeout(resolve, 120));
		assert.equal(requested[0], enabled && hasSettings ? "core" : "plugins");
		assert.equal(f.returnSlips(), 1);
	}
});
