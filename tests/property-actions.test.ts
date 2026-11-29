import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import type { App, Plugin } from "obsidian";
import { parse } from "yaml";
import { MarkdownView, TFile } from "./obsidian-runtime-stub";
import { DEFAULT_SETTINGS } from "../src/types";
import { PropertyPreferences } from "../src/property-preferences";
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
const { SettingsNoteOrganizer } =
	await import("../src/settings-note-organizer");
const { FolderNoteConventionResolver } =
	await import("../src/folder-note-convention");
const beforeWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const beforeDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
const callbacks = new Map<number, () => void>();
let next = 0;
function documentFixture() {
	const handlers = new Map<string, (event: unknown) => void>();
	const doc = {
		addEventListener: (name: string, handler: (event: unknown) => void) =>
			handlers.set(name, handler),
		removeEventListener: (name: string) => handlers.delete(name),
	};
	return { doc: doc as unknown as Document, handlers };
}
test.beforeEach(() => {
	callbacks.clear();
	const primary = documentFixture();
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: {
			localStorage: { getItem: () => null, setItem: () => undefined },
			setTimeout: (run: () => void) => {
				callbacks.set(++next, run);
				return next;
			},
			clearTimeout: (id: number) => callbacks.delete(id),
		},
	});
	Object.defineProperty(globalThis, "document", {
		configurable: true,
		value: primary.doc,
	});
});
test.afterEach(() => {
	if (beforeWindow) Object.defineProperty(globalThis, "window", beforeWindow);
	else Reflect.deleteProperty(globalThis, "window");
	if (beforeDocument)
		Object.defineProperty(globalThis, "document", beforeDocument);
	else Reflect.deleteProperty(globalThis, "document");
});
function fixture(auto = false) {
	const settings = {
		...structuredClone(DEFAULT_SETTINGS),
		completeGlobalProperties: auto,
	};
	const global = new TFile("index.md");
	const local = new TFile("Book/index.md");
	local.parent = { path: "Book", name: "Book", isRoot: () => false };
	const files = [global, local];
	const source =
		'---\r\n# comment\r\ntitle: "Authored"\r\ntemplate-date-format: YYYY-MM-DD\r\nunknown: |\r\n  keep\r\n---\r\nBody unchanged\r\n';
	const disk = new Map(files.map((file) => [file.path, source]));
	let writes = 0;
	let saved = 0;
	let failSave = false;
	let beforeTransform = () => undefined as void;
	const app = {
		vault: {
			configDir: "vault-config",
			adapter: { exists: async () => false },
			getMarkdownFiles: () => files,
			read: async (file: TFile) => disk.get(file.path)!,
			process: async (
				file: TFile,
				transform: (value: string) => string,
			) => {
				beforeTransform();
				const changed = transform(disk.get(file.path)!);
				writes++;
				disk.set(file.path, changed);
				return changed;
			},
		},
		workspace: { iterateAllLeaves: () => undefined, on: () => ({}) },
	} as unknown as App;
	const plugin = {
		app,
		register: () => undefined,
		registerEvent: () => undefined,
	} as unknown as Plugin;
	const convention = new FolderNoteConventionResolver(app);
	const organizer = new SettingsNoteOrganizer(plugin, convention, settings);
	const preferences = new PropertyPreferences(
		settings,
		async () => {
			if (failSave) throw new Error("save denied");
			saved++;
		},
		() => organizer.applyToAll(),
		() => undefined,
	);
	return {
		app,
		plugin,
		organizer,
		preferences,
		settings,
		source,
		disk,
		global,
		local,
		get writes() {
			return writes;
		},
		get saved() {
			return saved;
		},
		failSaving() {
			failSave = true;
		},
		beforeWrite(action: () => void) {
			beforeTransform = action;
		},
	};
}
const metadata = (source: string) =>
	parse(/^---\r?\n([\s\S]*?)\r?\n---/.exec(source)![1]!) as unknown;
test("position/order only preserve keys and values with automatic completion off and on", async () => {
	for (const auto of [false, true]) {
		const f = fixture(auto);
		await f.preferences.setPosition("top");
		await f.preferences.setOrder([
			"exercise-preview-size-limit",
			"template-date-format",
		]);
		for (const actual of f.disk.values()) {
			assert.deepEqual(metadata(actual), metadata(f.source));
			assert.ok(actual.endsWith("---\r\nBody unchanged\r\n"));
			assert.ok(!actual.includes("exercise-preview-size-limit:"));
			assert.ok(!actual.includes("add-date-to-new-notes:"));
		}
		assert.equal(f.saved, 2);
		await f.organizer.dispose();
	}
});
test("enabling automatic completion only saves the preference", async () => {
	const f = fixture();
	await f.preferences.setAutomaticCompletion(true);
	assert.equal(f.settings.completeGlobalProperties, true);
	assert.equal(f.saved, 1);
	assert.equal(f.writes, 0);
	assert.equal(f.disk.get("index.md"), f.source);
});

test("exercise project Markdown named like a settings note stays byte-identical", async () => {
	const f = fixture(true);
	const project = new TFile("assets/exercises/example/index.md");
	project.parent = {
		path: "assets/exercises/example",
		name: "example",
		isRoot: () => false,
	};
	f.app.vault.getMarkdownFiles = () => [project as never];
	f.disk.set(project.path, f.source);
	await f.preferences.setPosition("top");
	assert.equal(f.writes, 0);
	assert.equal(f.disk.get(project.path), f.source);
});
test("failed saves restore the preference without arranging; partial arrange retains saved preference", async () => {
	const failed = fixture();
	failed.failSaving();
	await assert.rejects(failed.preferences.setPosition("top"), /save denied/);
	assert.equal(failed.settings.propertyPosition, "bottom");
	assert.equal(failed.writes, 0);
	const partial = fixture();
	const broken = "---\ntitle: [\n---\n";
	partial.disk.set("Book/index.md", broken);
	await assert.rejects(
		partial.preferences.setPosition("top"),
		/preference was saved.*Book\/index.md/,
	);
	assert.equal(partial.settings.propertyPosition, "top");
	assert.equal(partial.saved, 1);
	assert.equal(partial.writes, 1);
	assert.equal(partial.disk.get("Book/index.md"), broken);
});
test("queued preference callbacks recheck closed surfaces before saving", async () => {
	const f = fixture();
	await assert.rejects(
		f.preferences.setPosition("top", () => {
			throw new Error("closed");
		}),
		/closed/,
	);
	assert.equal(f.saved, 0);
	assert.equal(f.writes, 0);
});
function editorFixture(
	f: ReturnType<typeof fixture>,
	file: TFile,
	key = "template-date-format",
) {
	const doc = documentFixture();
	const properties = { contains: (node: unknown) => node === target };
	const row = { querySelector: () => ({ value: key }) };
	const target = {
		nodeType: 1,
		closest: (selector: string) =>
			selector === ".metadata-container" ? properties : row,
	};
	const view = Object.assign(new MarkdownView(), {
		file,
		containerEl: {
			ownerDocument: doc.doc,
			contains: (node: unknown) => node === target,
		},
	});
	f.app.workspace.iterateAllLeaves = (callback) => {
		callback({ view } as never);
	};
	const emit = (type: string) =>
		doc.handlers.get(type)?.({ target, relatedTarget: null });
	return { emit, doc, view };
}
async function flush(f: ReturnType<typeof fixture>) {
	for (const run of callbacks.values()) run();
	callbacks.clear();
	await f.organizer.dispose();
}
test("focus movement without an edit never completes global values", async () => {
	const f = fixture(true);
	const editor = editorFixture(f, f.global);
	f.organizer.start();
	editor.emit("focusout");
	assert.equal(callbacks.size, 0);
	await flush(f);
	assert.equal(f.writes, 0);
});
test("a later relevant global edit completes only the edited window's note", async () => {
	const f = fixture(true);
	const editor = editorFixture(f, f.global);
	f.organizer.start();
	editor.emit("input");
	editor.emit("focusout");
	assert.equal(callbacks.size, 1);
	for (const run of callbacks.values()) run();
	callbacks.clear();
	// Let the gate enter before disposal; it must drain the actual started operation.
	await new Promise((resolve) => setImmediate(resolve));
	await f.organizer.dispose();
	assert.ok(
		f.disk.get("index.md")!.includes("exercise-preview-size-limit: 50 MB"),
	);
	assert.equal(f.disk.get("Book/index.md"), f.source);
	assert.equal(editor.doc.handlers.size, 0);
});
test("local edits, unrelated keys and turning automation off cannot add global defaults", async () => {
	for (const mode of ["local", "unrelated", "off"] as const) {
		const f = fixture(true);
		const editor = editorFixture(
			f,
			mode === "local" ? f.local : f.global,
			mode === "unrelated" ? "title" : "template-date-format",
		);
		f.organizer.start();
		editor.emit("change");
		editor.emit("focusout");
		if (mode === "off") f.settings.completeGlobalProperties = false;
		for (const run of callbacks.values()) run();
		callbacks.clear();
		await new Promise((resolve) => setImmediate(resolve));
		await f.organizer.dispose();
		assert.ok(
			!f.disk.get("index.md")!.includes("exercise-preview-size-limit:"),
		);
		assert.ok(
			!f.disk
				.get("Book/index.md")!
				.includes("exercise-preview-size-limit:"),
		);
	}
});
test("explicit ordering cancels a queued automatic completion", async () => {
	const f = fixture(true);
	const editor = editorFixture(f, f.global);
	f.organizer.start();
	editor.emit("input");
	editor.emit("focusout");
	await f.preferences.setPosition("top");
	assert.equal(callbacks.size, 0);
	assert.ok(
		!f.disk.get("index.md")!.includes("exercise-preview-size-limit:"),
	);
	await f.organizer.dispose();
});

test("turning completion off while a write is waiting prevents insertion at commit", async () => {
	const f = fixture(true);
	const editor = editorFixture(f, f.global);
	f.organizer.start();
	editor.emit("input");
	editor.emit("focusout");
	f.beforeWrite(() => {
		f.settings.completeGlobalProperties = false;
	});
	for (const run of callbacks.values()) run();
	callbacks.clear();
	await new Promise((resolve) => setImmediate(resolve));
	await f.organizer.dispose();
	assert.ok(
		!f.disk.get("index.md")!.includes("exercise-preview-size-limit:"),
	);
});
