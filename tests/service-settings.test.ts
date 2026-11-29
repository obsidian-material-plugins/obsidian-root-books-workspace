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

import type { SettingDefinitionItem } from "obsidian";
import { CompanionHandoff } from "../src/companion-integration";
import type { CompanionApi } from "../src/companion-integration";
import { serviceSettingsAccess } from "../src/service-settings";
const { default: Coordinator } = await import("../src/main");
const { RootBooksWorkspaceSettingTab } = await import("../src/settings");
function keys(items: SettingDefinitionItem[]): string[] {
	return items.flatMap((item) =>
		"type" in item && (item.type === "group" || item.type === "page")
			? keys(item.items ?? [])
			: "control" in item && item.control
				? [item.control.key]
				: [],
	);
}
function bookApi(): CompanionApi {
	let active = true;
	return {
		apiVersion: 1,
		pluginId: "book-workspace",
		services: ["book-appearance", "book-naming"],
		contracts: [
			{ id: "companion-integration", version: 1 },
			{ id: "book-appearance", version: 2 },
			{ id: "settings-note-convention", version: 1 },
		],
		getStatus: () => ({
			apiVersion: 1,
			pluginId: "book-workspace",
			state: active ? "active" : "suspended",
			services: ["book-appearance", "book-naming"],
		}),
		startServices: async () => {
			active = true;
		},
		stopServices: async () => {
			active = false;
		},
		openSettings: () => {},
	};
}
test("QWS definitions never expose domain preferences, before or after owner registration", async () => {
	const plugin = new Coordinator(
		{ vault: { configDir: "vault-config" } } as App,
		{ id: "root-books-workspace" } as never,
	);
	let saves = 0;
	plugin.saveData = async () => {
		saves++;
	};
	const tab = new RootBooksWorkspaceSettingTab(plugin.app, plugin);
	const expected = ["notifyOnAuditIssues", "exportWatchProfileOnStartup"];
	assert.deepEqual(keys(tab.getSettingDefinitions()), expected);
	for (const key of [
		"colorTabs",
		"showBookLabel",
		"optionalFilenameTimeFormat",
	]) {
		assert.equal(tab.getControlValue(key), undefined);
		await tab.setControlValue(key, true);
	}
	assert.equal(saves, 0);
	let updates = 0;
	(
		plugin as unknown as { settingsTab: { refreshMetadata(): void } }
	).settingsTab = {
		refreshMetadata: () => {
			updates++;
		},
	};
	const api = bookApi();
	await plugin.compatiblePluginCoordinatorApi.adopt(
		api,
		api.pluginId,
		api.services,
	);
	assert.equal(updates, 1);
	await plugin.compatiblePluginCoordinatorApi.adopt(
		api,
		api.pluginId,
		api.services,
	);
	assert.equal(updates, 1);
	assert.deepEqual(keys(tab.getSettingDefinitions()), expected);
	await plugin.compatiblePluginCoordinatorApi.release(api);
	assert.equal(updates, 2);
	assert.deepEqual(keys(tab.getSettingDefinitions()), expected);
});
test("owner recovery distinguishes missing, disabled, incompatible, conflict and active", async () => {
	const handoff = new CompanionHandoff();
	assert.equal(
		serviceSettingsAccess(handoff, "book-naming").state,
		"missing",
	);
	assert.equal(
		serviceSettingsAccess(handoff, "book-naming", {
			state: "disabled",
			message: "Enable Book Settings",
		}).state,
		"disabled",
	);
	const bad = await handoff.adopt({}, "book-workspace", [
		"book-appearance",
		"book-naming",
	]);
	assert.equal(
		serviceSettingsAccess(handoff, "book-naming", bad).state,
		"incompatible",
	);
	await handoff.markAbsent(
		"book-workspace",
		["book-appearance", "book-naming"],
		"missing",
	);
	const api = bookApi();
	await handoff.adopt(api, api.pluginId, api.services);
	assert.equal(
		serviceSettingsAccess(handoff, "book-naming").state,
		"companion",
	);
	await api.stopServices();
	assert.equal(
		serviceSettingsAccess(handoff, "book-naming").state,
		"conflict",
	);
});
