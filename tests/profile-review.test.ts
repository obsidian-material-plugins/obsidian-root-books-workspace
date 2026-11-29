import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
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
const { WatchProfileController, WATCH_RECOVERY_FILENAME } =
	await import("../src/profile-review");
const profile = "config/obsidian-to-quartz-watch-profile.json";
const recovery = "config/" + WATCH_RECOVERY_FILENAME;
const list = "config/community-plugins-list.json";
const settings = "config/community-plugins-settings.json";
const target = (id = "example"): WatchedTarget => ({
	kind: "community-plugin",
	id,
	name: id,
	purpose: "Fixture",
	requireEnabled: true,
	checks: [
		{ path: "flag", label: "Flag", comparison: "equals", expected: false },
	],
});
const raw = (targets: WatchedTarget[]) =>
	JSON.stringify({ schemaVersion: 3, targets }, null, 2) + "\r\n";
function fixture(initial = raw([target(), target("unrelated")])) {
	const disk = new Map<string, string>([
		[profile, initial],
		["config/plugins/example/data.json", '{"flag":true}'],
		["config/community-plugins.json", '["example"]'],
	]);
	const writes: string[] = [];
	let changed = 0;
	let beforeWrite: (
		path: string,
		value: string | null,
	) => Promise<void> = async () => {};
	const app = {
		vault: {
			configDir: "config",
			adapter: {
				exists: async (path: string) => disk.has(path),
				read: async (path: string) => disk.get(path)!,
				write: async (path: string, value: string) => {
					await beforeWrite(path, value);
					writes.push(path);
					disk.set(path, value);
				},
				remove: async (path: string) => {
					await beforeWrite(path, null);
					writes.push(path);
					disk.delete(path);
				},
			},
		},
		plugins: {
			manifests: {
				example: { id: "example", name: "Example", version: "1.0.0" },
			},
		},
	} as unknown as App;
	const controller = new WatchProfileController(app, async () => {
		changed++;
	});
	return {
		app,
		disk,
		writes,
		controller,
		changed: () => changed,
		hook: (hook: typeof beforeWrite) => {
			beforeWrite = hook;
		},
	};
}
const active = () => {};
test("capture, review and Cancel are read-only and do not create recovery data", async () => {
	const f = fixture();
	const before = new Map(f.disk);
	await f.controller.capture();
	const review = await f.controller.reviewStop("community-plugin:example");
	assert.equal(review.changes, 2);
	assert.ok(review.details.some((text) => text.includes("stay unchanged")));
	assert.deepEqual(f.disk, before);
	assert.deepEqual(f.writes, []);
});
test("Stop watching persists exact recovery across controller reload and leaves live state alone", async () => {
	const f = fixture();
	const original = f.disk.get(profile)!;
	await f.controller.apply(
		await f.controller.reviewStop("community-plugin:example"),
		active,
	);
	assert.deepEqual(
		(
			JSON.parse(f.disk.get(profile)!) as { targets: WatchedTarget[] }
		).targets.map((t) => t.id),
		["unrelated"],
	);
	const next = new WatchProfileController(f.app, async () => {});
	await next.apply(await next.reviewRestore(), active);
	assert.equal(f.disk.get(profile), original);
	assert.equal(f.disk.has(recovery), false);
	assert.equal(
		f.disk.get("config/plugins/example/data.json"),
		'{"flag":true}',
	);
	assert.equal(f.disk.get("config/community-plugins.json"), '["example"]');
});
test("reset and recovery preserve a malformed override without interpreting or repairing it", async () => {
	const f = fixture("authored invalid JSON\r\n");
	const original = f.disk.get(profile);
	await assert.rejects(f.controller.capture());
	await f.controller.apply(await f.controller.reviewReset(), active);
	assert.equal(f.disk.has(profile), false);
	await f.controller.apply(await f.controller.reviewRestore(), active);
	assert.equal(f.disk.get(profile), original);
	f.disk.delete(profile);
	const review = await f.controller.reviewReset();
	assert.equal(review.changes, 0);
	await f.controller.apply(review, active);
	assert.equal(f.disk.has(recovery), false);
});
test("changed profile and stale recovery refuse writes to authored changes", async () => {
	const f = fixture();
	const review = await f.controller.reviewStop("community-plugin:example");
	f.disk.set(profile, raw([target("new-author")]));
	await assert.rejects(
		f.controller.apply(review, active),
		/changed after review/,
	);
	assert.deepEqual(f.writes, []);
	const fresh = await f.controller.reviewStop("community-plugin:new-author");
	await f.controller.apply(fresh, active);
	f.disk.set(profile, raw([target("later-author")]));
	await assert.rejects(
		f.controller.reviewRestore(),
		/changed after this recovery/,
	);
});
test("export reviews exact-only counts, merges pins and rolls back a failed second write before retry", async () => {
	const f = fixture(
		raw([
			{
				...target(),
				checks: [
					...target().checks,
					{ path: "present", label: "Present", comparison: "exists" },
				],
			},
		]),
	);
	f.disk.set(list, '[{"id":"unrelated","version":"pinned"}]\n');
	f.disk.set(
		settings,
		'{"unrelated":{"keep":true},"example":{"other":42}}\n',
	);
	const before = new Map(f.disk);
	const review = await f.controller.reviewExport();
	assert.ok(
		review.details.some((text) =>
			text.includes("1 exact values exported; 1"),
		),
	);
	f.hook(async (path) => {
		if (path === settings) throw new Error("Permission denied");
	});
	await assert.rejects(
		f.controller.apply(review, active),
		/Permission denied/,
	);
	assert.deepEqual(f.disk, before);
	f.hook(async () => {});
	await f.controller.apply(review, active);
	assert.deepEqual(JSON.parse(f.disk.get(list)!), [
		{ id: "unrelated", version: "pinned" },
		"example",
	]);
	assert.deepEqual(JSON.parse(f.disk.get(settings)!), {
		unrelated: { keep: true },
		example: { other: 42, flag: false },
	});
});
test("malformed or changed Community profiles are never treated as empty", async () => {
	const f = fixture();
	f.disk.set(list, "{");
	await assert.rejects(f.controller.reviewExport());
	assert.deepEqual(f.writes, []);
	f.disk.set(list, "[]");
	f.disk.set(settings, '{"example":{"flag":true,"flag":false}}');
	await assert.rejects(f.controller.reviewImport(), /duplicate/);
	f.disk.set(settings, "{}");
	const review = await f.controller.reviewExport();
	f.disk.set(settings, '{"authored":true}');
	await assert.rejects(
		f.controller.apply(review, active),
		/changed after review/,
	);
	assert.deepEqual(f.writes, []);
});
test("a file changed while an earlier write waits is preserved and owned earlier bytes are rolled back", async () => {
	const f = fixture();
	f.disk.set(list, "[]");
	f.disk.set(settings, "{}");
	const beforeList = f.disk.get(list);
	f.hook(async (path) => {
		if (path === list) f.disk.set(settings, '{"concurrent":true}');
	});
	await assert.rejects(
		f.controller.apply(await f.controller.reviewExport(), active),
		/changed after review/,
	);
	assert.equal(f.disk.get(list), beforeList);
	assert.equal(f.disk.get(settings), '{"concurrent":true}');
});
test("ambiguous partial failure keeps recovery and never overwrites unknown concurrent bytes", async () => {
	const f = fixture();
	const original = f.disk.get(profile);
	f.hook(async (path) => {
		if (path === profile) {
			f.disk.set(profile, "unknown concurrent bytes");
			throw new Error("Disk write failed");
		}
	});
	await assert.rejects(
		f.controller.apply(
			await f.controller.reviewStop("community-plugin:example"),
			active,
		),
		/Recovery needs attention/,
	);
	assert.equal(f.disk.get(profile), "unknown concurrent bytes");
	assert.equal(
		(JSON.parse(f.disk.get(recovery)!) as { before: string }).before,
		original,
	);
});
test("duplicate/forged reviews and closed surfaces cannot submit an extra action", async () => {
	const f = fixture();
	const review = await f.controller.reviewStop("community-plugin:example");
	await assert.rejects(
		f.controller.apply({ ...review }, active),
		/Review this profile/,
	);
	await assert.rejects(
		f.controller.apply(review, () => {
			throw new Error("Closed surface");
		}),
		/Closed surface/,
	);
	assert.deepEqual(f.writes, []);
	await f.controller.apply(review, active);
	const count = f.writes.length;
	await assert.rejects(
		f.controller.apply(review, active),
		/Review this profile/,
	);
	assert.equal(f.writes.length, count);
});
test("an already started operation drains while disposal rejects a queued new edit", async () => {
	const f = fixture();
	f.disk.set(list, "[]");
	f.disk.set(settings, "{}");
	let release = () => {};
	let started = () => {};
	const waiting = new Promise<void>((resolve) => (started = resolve));
	f.hook(async (path) => {
		if (path === list) {
			started();
			await new Promise<void>((resolve) => (release = resolve));
		}
	});
	const capture = await f.controller.capture();
	const first = f.controller.apply(await f.controller.reviewExport(), active);
	await waiting;
	const second = f.controller.saveEdit(
		capture,
		target("later"),
		undefined,
		active,
	);
	const rejected = assert.rejects(second, /stopping/);
	const drain = f.controller.dispose();
	release();
	await first;
	await rejected;
	await drain;
	assert.equal(f.changed(), 1);
	assert.equal(f.disk.get(profile), raw([target(), target("unrelated")]));
});
test("import is reviewed, source-checked and leaves unrelated rules and live settings intact", async () => {
	const f = fixture();
	f.disk.set(list, '[{"id":"example","version":"pinned"}]');
	f.disk.set(settings, '{"example":{"flag":true,"count":0}}');
	const oldLive = f.disk.get("config/plugins/example/data.json");
	const review = await f.controller.reviewImport();
	assert.ok(
		review.details.some((text) =>
			text.includes("1 added setting rules; 1 existing rules"),
		),
	);
	assert.deepEqual(f.writes, []);
	await f.controller.apply(review, active);
	const next = await f.controller.capture();
	assert.equal(next.targets.length, 2);
	assert.deepEqual(
		next.targets[0]?.checks.map((check) => check.expected),
		[true, 0],
	);
	assert.equal(f.disk.get("config/plugins/example/data.json"), oldLive);
});
test("saved files with a failed UI reload return a truthful receipt and cannot be applied again", async () => {
	const f = fixture();
	const controller = new WatchProfileController(f.app, () =>
		Promise.reject(new Error("Reload failed")),
	);
	const review = await controller.reviewStop("community-plugin:example");
	const result = await controller.apply(review, active);
	assert.match(result.reloadWarning ?? "", /files were saved/);
	await assert.rejects(
		controller.apply(review, active),
		/Review this profile/,
	);
});
test("edit captures ignore forged public target mutations and reject changed source bytes", async () => {
	const f = fixture();
	const capture = await f.controller.capture();
	(capture.targets as WatchedTarget[]).pop();
	await f.controller.saveEdit(
		capture,
		{ ...target(), purpose: "Changed" },
		"community-plugin:example",
		active,
	);
	assert.equal((await f.controller.capture()).targets.length, 2);
	assert.deepEqual(
		(await f.controller.capture()).targets.map((target) => target.id),
		["example", "unrelated"],
	);
	await assert.rejects(
		f.controller.saveEdit(
			capture,
			target(),
			"community-plugin:example",
			active,
		),
		/changed after review/,
	);
});

test("Add cannot replace an existing target and Edit cannot change its identity", async () => {
	const f = fixture();
	const capture = await f.controller.capture();
	await assert.rejects(
		f.controller.saveEdit(capture, target(), undefined, active),
		/already watched/,
	);
	await assert.rejects(
		f.controller.saveEdit(
			capture,
			target("other"),
			"community-plugin:example",
			active,
		),
		/original watched target/,
	);
	assert.deepEqual(f.writes, []);
});
