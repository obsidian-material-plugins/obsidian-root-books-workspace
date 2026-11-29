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
const { loadWatchProfile } = await import("../src/integrations");
const { WatchProfileController } = await import("../src/profile-review");
const { watchTargetKey } = await import("../src/watch-profile");
const current = "vault-config/obsidian-to-quartz-watch-profile.json";
const inert = "vault-config/root-books-watch-profile.json";
function fixture() {
	const disk = new Map<string, string>([[inert, "authored inert bytes"]]);
	const probes: string[] = [];
	const writes: string[] = [];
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
		},
	} as unknown as App;
	return { app, disk, probes, writes };
}
test("watch loading never probes or interprets the obsolete filename", async () => {
	const f = fixture();
	const result = await loadWatchProfile(f.app);
	assert.equal(result.hasOverride, false);
	assert.equal(result.error, undefined);
	assert.equal(f.probes.includes(inert), false);
	assert.deepEqual(f.writes, []);
	assert.equal(f.disk.get(inert), "authored inert bytes");
});
test("explicit current profile save and reset preserve unrelated old bytes", async () => {
	const f = fixture();
	const controller = new WatchProfileController(f.app, async () => {});
	const capture = await controller.capture();
	const target = capture.targets[0]!;
	await controller.saveEdit(
		capture,
		{ ...target, purpose: "Reviewed save" },
		watchTargetKey(target),
		() => {},
	);
	assert.equal(
		(JSON.parse(f.disk.get(current)!) as { schemaVersion: number })
			.schemaVersion,
		3,
	);
	assert.equal((await loadWatchProfile(f.app)).hasOverride, true);
	await controller.apply(await controller.reviewReset(), () => {});
	assert.equal(f.disk.has(current), false);
	assert.equal(f.disk.get(inert), "authored inert bytes");
	assert.equal(f.probes.includes(inert), false);
	assert.deepEqual(f.writes, [
		current,
		"vault-config/obsidian-to-quartz-watch-recovery.json",
		current,
	]);
});
test("invalid current profiles report their path without reading an alternate file", async () => {
	const f = fixture();
	f.disk.set(current, "{");
	const result = await loadWatchProfile(f.app);
	assert.equal(result.hasOverride, false);
	assert.match(result.error ?? "", /obsidian-to-quartz-watch-profile/);
	assert.equal(f.probes.includes(inert), false);
	assert.deepEqual(f.writes, []);
});
