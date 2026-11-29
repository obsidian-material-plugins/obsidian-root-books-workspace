import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";

const source = path.resolve(import.meta.dirname, "..");
const npm = process.env.npm_execpath;
if (!npm) throw new Error("Run through npm run check:standalone.");
const proof = await fs.mkdtemp(path.join(os.tmpdir(), "qws-standalone-"));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
try {
	for (const entry of [
		"src",
		"tests",
		"scripts",
		"vendor",
		"package.json",
		"package-lock.json",
		"manifest.json",
		"versions.json",
		"default-watch-profile.json",
		"tsconfig.json",
		"esbuild.config.mjs",
		"eslint.config.mjs",
		".editorconfig",
		".prettierignore",
		"README.md",
		"LICENSE",
		"THIRD_PARTY_NOTICES.md",
	])
		await fs.cp(path.join(source, entry), path.join(proof, entry), {
			recursive: true,
		});
	const provenance = JSON.parse(
		await fs.readFile(
			path.join(proof, "vendor/obsidian-ui-provenance.json"),
			"utf8",
		),
	);
	assert.equal(
		hash(await fs.readFile(path.join(proof, "vendor", provenance.archive))),
		provenance.sha256,
	);
	for (const args of [
		["ci", "--offline", "--ignore-scripts", "--no-audit", "--no-fund"],
		["run", "build"],
		["run", "check"],
	]) {
		const result = spawnSync(process.execPath, [npm, ...args], {
			cwd: proof,
			encoding: "utf8",
			timeout: 60000,
			windowsHide: true,
			env: { ...process.env, NODE_PATH: "" },
		});
		assert.equal(result.status, 0, result.stdout + result.stderr);
	}
	for (const asset of ["main.js", "manifest.json", "styles.css"])
		assert.equal(
			hash(await fs.readFile(path.join(proof, asset))),
			hash(await fs.readFile(path.join(source, asset))),
			"Non-reproducible asset: " + asset,
		);
	assert.equal(
		await fs
			.stat(
				path.join(
					proof,
					"node_modules/@obsidian-material-plugins/obsidian-ui/AGENTS.md",
				),
			)
			.then(
				() => true,
				(error) => {
					if (error.code === "ENOENT") return false;
					throw error;
				},
			),
		false,
	);
	console.log(
		"Isolated offline install, full checks and build pass. All three assets match; the UI archive remains independent.",
	);
} finally {
	const resolved = await fs.realpath(proof);
	const temporary = await fs.realpath(os.tmpdir());
	assert.equal(path.dirname(resolved), temporary);
	assert.ok(path.basename(resolved).startsWith("qws-standalone-"));
	await fs.rm(resolved, { recursive: true });
}
