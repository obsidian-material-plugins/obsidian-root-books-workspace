import assert from "node:assert/strict";
import {
	mkdtemp,
	mkdir,
	readFile,
	realpath,
	rm,
	symlink,
	writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { bundledCompatibleProviders } from "../src/compatible-catalog";
import {
	quartzLinkStorageKey,
	readQuartzProject,
	readSavedQuartzLink,
	suggestQuartzConfig,
} from "../src/quartz-project";

const providers = bundledCompatibleProviders();
const provider = providers.find((provider) => provider.host === "quartz")!;
const name = "quartz-exerciser-plugin";
const source = "github:obsidian-material-plugins/quartz-exerciser-plugin";
const commit = "a".repeat(40);
async function fixture(t: test.TestContext, custom = false) {
	const root = await mkdtemp(
		path.join(os.tmpdir(), "quartz-project-status-"),
	);
	t.after(async () => {
		assert.ok(
			path
				.resolve(root)
				.startsWith(`${path.resolve(os.tmpdir())}${path.sep}`),
		);
		await rm(root, { recursive: true, force: true });
	});
	const vault = path.join(root, custom ? "my-vault" : "content");
	await mkdir(vault);
	const config = path.join(root, "quartz.config.yaml");
	const lock = path.join(root, "quartz.lock.json");
	const pluginDir = path.join(root, ".quartz", "plugins", name);
	await mkdir(pluginDir, { recursive: true });
	const manifest = path.join(pluginDir, "package.json");
	await writeFile(
		config,
		`plugins:\n  - source: ${source}\n    enabled: true\n`,
	);
	await writeFile(
		lock,
		JSON.stringify({
			version: "1.0.0",
			plugins: { [name]: { source, commit } },
		}),
	);
	await writeFile(
		manifest,
		JSON.stringify({
			name: `@obsidian-material-plugins/${name}`,
			quartz: { name },
		}),
	);
	return {
		root,
		vault: await realpath(vault),
		config,
		lock,
		manifest,
		status: () => readQuartzProject(config, vault, providers),
	};
}

test("a parent suggestion does not parse the configuration or require a content folder name", async (t) => {
	const value = await fixture(t, true);
	await writeFile(value.config, "invalid: [ YAML");
	assert.equal(await suggestQuartzConfig(value.vault), value.config);
	await rm(value.config);
	assert.equal(await suggestQuartzConfig(value.vault), null);
});
test("explicit connection verifies vault identity and keeps source files unchanged", async (t) => {
	const value = await fixture(t);
	const before = await Promise.all(
		[value.config, value.lock, value.manifest].map((file) =>
			readFile(file, "utf8"),
		),
	);
	const result = await value.status();
	assert.equal(result.link?.verification, "default-content");
	assert.equal(result.providers[provider.id]?.state, "enabled");
	assert.equal(result.providers[provider.id]?.lockedRevision, commit);
	assert.deepEqual(
		await Promise.all(
			[value.config, value.lock, value.manifest].map((file) =>
				readFile(file, "utf8"),
			),
		),
		before,
	);
});
test("a custom content location needs confirmation before any plugin manifest read", async (t) => {
	const value = await fixture(t, true);
	await writeFile(value.manifest, "invalid JSON");
	assert.deepEqual(await value.status(), {
		needsConfirmation: true,
		providers: {},
	});
	const confirmed = await readQuartzProject(
		value.config,
		value.vault,
		providers,
		true,
	);
	assert.equal(confirmed.link?.verification, "user-confirmed");
	assert.equal(confirmed.providers[provider.id]?.state, "unknown");
});
test("a project pointed at another vault cannot be accepted even with custom-content confirmation", async (t) => {
	const value = await fixture(t, true);
	await mkdir(path.join(value.root, "content"));
	await assert.rejects(
		readQuartzProject(value.config, value.vault, providers, true),
		/different vault/,
	);
});
test("disabled configuration is distinct from missing installation", async (t) => {
	const value = await fixture(t);
	await writeFile(
		value.config,
		`plugins:\n  - source: ${source}\n    enabled: false\n`,
	);
	assert.equal(
		(await value.status()).providers[provider.id]?.state,
		"disabled",
	);
});
test("absent config entry with leftover lock or files is inconsistent", async (t) => {
	const value = await fixture(t);
	await writeFile(value.config, "plugins: []");
	assert.equal(
		(await value.status()).providers[provider.id]?.state,
		"inconsistent",
	);
	await writeFile(
		value.lock,
		JSON.stringify({ version: "1.0.0", plugins: {} }),
	);
	await rm(value.manifest);
	assert.equal(
		(await value.status()).providers[provider.id]?.state,
		"not-configured",
	);
});
test("missing or unsupported locks yield unknown status", async (t) => {
	const value = await fixture(t);
	await rm(value.lock);
	assert.equal(
		(await value.status()).providers[provider.id]?.state,
		"unknown",
	);
	await writeFile(value.lock, JSON.stringify({ version: "2", plugins: {} }));
	assert.equal(
		(await value.status()).providers[provider.id]?.state,
		"unknown",
	);
});
test("config-lock disagreement, duplicate config entries, and missing manifests are reported", async (t) => {
	const value = await fixture(t);
	await writeFile(
		value.lock,
		JSON.stringify({
			version: "1.0.0",
			plugins: { [name]: { source: "github:other/plugin", commit } },
		}),
	);
	assert.equal(
		(await value.status()).providers[provider.id]?.state,
		"inconsistent",
	);
	await writeFile(
		value.config,
		`plugins:\n  - source: ${source}\n    enabled: true\n  - source: ${source}\n    enabled: true\n`,
	);
	assert.equal(
		(await value.status()).providers[provider.id]?.state,
		"inconsistent",
	);
	await rm(value.manifest);
	assert.equal(
		(await value.status()).providers[provider.id]?.state,
		"inconsistent",
	);
});
test("invalid YAML, aliases, duplicate keys, and oversized files cannot masquerade as installation state", async (t) => {
	const value = await fixture(t);
	for (const raw of [
		"plugins: [",
		"plugins: []\nplugins: []",
		"data: &a [1]\nplugins: *a",
		" ".repeat(1024 * 1024 + 1),
	]) {
		await writeFile(value.config, raw);
		await assert.rejects(value.status());
	}
});
test("relative paths and executable configs are unsupported", async (t) => {
	const value = await fixture(t);
	await assert.rejects(
		readQuartzProject("quartz.config.yaml", value.vault, providers),
		/absolute path/,
	);
	await assert.rejects(
		readQuartzProject(
			path.join(value.root, "quartz.config.ts"),
			value.vault,
			providers,
		),
		/quartz.config.yaml/,
	);
});
test("an installed-plugin directory link cannot read manifests outside the selected project", async (t) => {
	const value = await fixture(t);
	const outside = await mkdtemp(
		path.join(os.tmpdir(), "quartz-project-outside-"),
	);
	t.after(async () => {
		assert.ok(
			path
				.resolve(outside)
				.startsWith(`${path.resolve(os.tmpdir())}${path.sep}`),
		);
		await rm(outside, { recursive: true, force: true });
	});
	await writeFile(
		path.join(outside, "package.json"),
		JSON.stringify({ quartz: { name } }),
	);
	const installed = path.dirname(value.manifest);
	assert.ok(
		path
			.resolve(installed)
			.startsWith(`${path.resolve(value.root)}${path.sep}`),
	);
	await rm(installed, { recursive: true });
	await symlink(
		outside,
		installed,
		process.platform === "win32" ? "junction" : "dir",
	);
	const status = (await value.status()).providers[provider.id];
	assert.equal(status?.state, "unknown");
	assert.match(status?.detail ?? "", /outside the selected project/);
});
test("local link storage is vault-specific and rejects malformed or cross-vault data", async (t) => {
	const value = await fixture(t);
	const link = (await value.status()).link!;
	const stored = new Map([
		[quartzLinkStorageKey(value.vault), JSON.stringify(link)],
	]);
	const storage = { getItem: (key: string) => stored.get(key) ?? null };
	assert.deepEqual(readSavedQuartzLink(storage, value.vault), link);
	assert.equal(
		readSavedQuartzLink(storage, path.join(value.root, "other")),
		null,
	);
	stored.set(
		quartzLinkStorageKey(value.vault),
		JSON.stringify({ ...link, vaultPath: "other" }),
	);
	assert.equal(readSavedQuartzLink(storage, value.vault), null);
	stored.set(quartzLinkStorageKey(value.vault), "{");
	assert.equal(readSavedQuartzLink(storage, value.vault), null);
	assert.ok(!quartzLinkStorageKey(value.vault).includes(value.vault));
});
