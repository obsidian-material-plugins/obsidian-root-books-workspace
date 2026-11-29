import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import type { App } from "obsidian";
import type { PortableProperty } from "../src/property-organizer";
import { TFile } from "./obsidian-runtime-stub";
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
const { GlobalDefaultsController, planGlobalDefaults } =
	await import("../src/global-defaults");
const { FolderNoteConventionResolver } =
	await import("../src/folder-note-convention");
const properties: PortableProperty[] = [
	{
		key: "first",
		owner: "example",
		scope: "global",
		defaultYaml: '"default"',
	},
	{ key: "second", owner: "example", scope: "both", defaultYaml: "false" },
	{ key: "local", owner: "example", scope: "local", defaultYaml: "7" },
	{ key: "readonly", owner: "example", scope: "global" },
];
function fixture(source = "---\ntitle: Authored\n---\nBody\n") {
	const file = new TFile("index.md");
	const files = new Map([[file.path, file]]);
	const disk = new Map([[file.path, source]]);
	let count = 0;
	let running = true;
	let currentProperties = properties.map((item) => ({ ...item }));
	let beforeProcess = () => undefined;
	let afterProcess: () => Promise<void> = () => Promise.resolve();
	const app = {
		vault: {
			configDir: "vault-config",
			adapter: {
				exists: async (path: string) => disk.has(path),
				read: async (path: string) => disk.get(path)!,
			},
			getAbstractFileByPath: (path: string) => files.get(path),
			read: async (target: TFile) => disk.get(target.path)!,
			process: async (
				target: TFile,
				transform: (source: string) => string,
			) => {
				beforeProcess();
				const changed = transform(disk.get(target.path)!);
				disk.set(target.path, changed);
				count++;
				await afterProcess();
				return changed;
			},
		},
	} as unknown as App;
	const convention = new FolderNoteConventionResolver(app);
	const controller = new GlobalDefaultsController(
		app,
		convention,
		() => currentProperties,
		() => {
			if (!running) throw new Error("stopped");
		},
	);
	return {
		controller,
		disk,
		files,
		get count() {
			return count;
		},
		stop() {
			running = false;
		},
		changeDefaults() {
			currentProperties = [
				...currentProperties,
				{
					key: "new",
					owner: "example",
					scope: "global",
					defaultYaml: "1",
				},
			];
		},
		before(action: () => undefined) {
			beforeProcess = action;
		},
		drainAfter(action: () => Promise<void>) {
			afterProcess = action;
		},
	};
}
test("insertion preserves authored YAML slices, comments, CRLF, empty/null values and body", () => {
	const source =
		"---\r\n# keep\r\nfirst: null\r\nunknown: |\r\n  unchanged\r\n---\r\n# Body\r\n";
	const plan = planGlobalDefaults(source, properties);
	assert.deepEqual(
		plan.additions.map((item) => item.key),
		["second"],
	);
	assert.equal(
		plan.after,
		source.replace(
			"\r\n---\r\n# Body",
			"\r\nsecond: false\r\n---\r\n# Body",
		),
	);
	assert.deepEqual(
		planGlobalDefaults('---\nfirst: ""\nsecond: false\n---\n', properties)
			.additions,
		[],
	);
});
test("only missing permitted global defaults are proposed, including without frontmatter", () => {
	const plan = planGlobalDefaults("# Body\n", properties);
	assert.deepEqual(
		plan.additions.map((item) => item.key),
		["first", "second"],
	);
	assert.equal(
		plan.after,
		'---\nfirst: "default"\nsecond: false\n---\n# Body\n',
	);
	assert.equal(planGlobalDefaults(plan.after, properties).after, plan.after);
});
test("malformed, duplicate, nonmapping and broken aliases fail without a plan", () => {
	for (const source of [
		"---\nx: 1",
		"---\nx: 1\nx: 2\n---",
		"---\n- item\n---",
		"---\nx: *absent\n---",
		"---\nx: [\n---",
	])
		assert.throws(() => planGlobalDefaults(source, properties));
});
test("review and cancellation read but write nothing; Apply writes exactly once", async () => {
	const f = fixture();
	const review = await f.controller.review();
	assert.equal(f.count, 0);
	assert.equal(review.path, "index.md");
	assert.equal(review.additions.length, 2);
	await f.controller.apply(review);
	assert.equal(f.count, 1);
	await assert.rejects(f.controller.apply(review), /review is no longer/);
	await f.controller.dispose();
});
test("a concurrent authored edit is rejected atomically with the review retained", async () => {
	const f = fixture();
	const review = await f.controller.review();
	f.before(() => {
		f.disk.set("index.md", "Concurrent authored text\n");
		return undefined;
	});
	await assert.rejects(f.controller.apply(review), /changed since review/);
	assert.equal(f.disk.get("index.md"), "Concurrent authored text\n");
	assert.equal(f.count, 0);
});
test("new note locations, changed descriptors and replaced files invalidate reviews", async () => {
	for (const mode of ["path", "properties", "file"] as const) {
		const f = fixture();
		const review = await f.controller.review();
		if (mode === "path")
			f.disk.set(
				"vault-config/plugin-settings.json",
				JSON.stringify({
					contract: "settings-note-convention/v1",
					globalNote: "overview.md",
					localNotePattern: "index.md",
				}),
			);
		if (mode === "properties") f.changeDefaults();
		if (mode === "file") f.files.set("index.md", new TFile("index.md"));
		await assert.rejects(f.controller.apply(review), /changed/);
		assert.equal(f.count, 0);
	}
});
test("missing notes and invalid current records do not create or select a note", async () => {
	const f = fixture();
	f.files.clear();
	await assert.rejects(f.controller.review(), /not found: index.md/);
	f.disk.set("vault-config/plugin-settings.json", "{}");
	await assert.rejects(f.controller.review());
	assert.equal(f.count, 0);
});
test("no-op and forged reviews cannot write", async () => {
	const f = fixture('---\nfirst: null\nsecond: ""\n---\n');
	const review = await f.controller.review();
	assert.equal(review.additions.length, 0);
	await f.controller.apply(review);
	await assert.rejects(
		f.controller.apply({ path: "index.md", additions: [] }),
		/review is no longer/,
	);
	assert.equal(f.count, 0);
});
test("closed surfaces and stopped controllers reject new writes", async () => {
	const f = fixture();
	const review = await f.controller.review();
	await assert.rejects(
		f.controller.apply(review, () => {
			throw new Error("closed");
		}),
		/closed/,
	);
	await f.controller.dispose();
	await assert.rejects(f.controller.apply(review), /stopped/);
	assert.equal(f.count, 0);
});
test("failed writes can retry the exact review; a started write drains on disposal", async () => {
	const f = fixture();
	const review = await f.controller.review();
	f.before(() => {
		throw new Error("permission denied");
	});
	await assert.rejects(f.controller.apply(review), /permission denied/);
	assert.equal(f.count, 0);
	f.before(() => undefined);
	let started = () => undefined as void;
	const began = new Promise<void>((resolve) => {
		started = resolve;
	});
	let release = () => undefined as void;
	const blocked = new Promise<void>((resolve) => {
		release = resolve;
	});
	f.drainAfter(() => {
		started();
		return blocked;
	});
	const applying = f.controller.apply(review);
	await began;
	let drained = false;
	const stopping = f.controller.dispose().then(() => {
		drained = true;
	});
	await Promise.resolve();
	assert.equal(drained, false);
	release();
	await Promise.all([applying, stopping]);
	assert.equal(f.count, 1);
});
