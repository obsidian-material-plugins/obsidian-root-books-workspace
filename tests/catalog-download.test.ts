import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { calls, setScenario } from "./https-runtime-stub";

registerHooks({
	resolve(specifier, context, next) {
		return specifier === "node:https"
			? {
					url: new URL("./https-runtime-stub.ts", import.meta.url)
						.href,
					shortCircuit: true,
				}
			: next(specifier, context);
	},
});
const { COMPATIBLE_CATALOG_URL, downloadCompatibleCatalog } =
	await import("../src/catalog-download");
test("manual transport requests only the fixed HTTPS endpoint without cookies or vault data", async () => {
	const body = Buffer.from('{"name":"Å"}');
	setScenario({ chunks: [body.subarray(0, 10), body.subarray(10)] });
	assert.equal(await downloadCompatibleCatalog(), body.toString("utf8"));
	assert.deepEqual(
		calls.map(({ url, options }) => ({ url, options })),
		[
			{
				url: COMPATIBLE_CATALOG_URL,
				options: { headers: { Accept: "application/json" } },
			},
		],
	);
	assert.equal(
		new URL(COMPATIBLE_CATALOG_URL).hostname,
		"raw.githubusercontent.com",
	);
});
test("HTTP errors and redirects cannot change the endpoint or execute a response", async () => {
	for (const status of [301, 302, 404, 500]) {
		setScenario({
			status,
			headers: { location: "https://attacker.invalid/" },
		});
		await assert.rejects(
			downloadCompatibleCatalog(),
			new RegExp(`HTTP ${status}`),
		);
		assert.equal(calls.length, 1);
	}
});
test("declared and streamed byte limits reject oversized catalogs", async () => {
	setScenario({ headers: { "content-length": "262145" } });
	await assert.rejects(downloadCompatibleCatalog(), /256 KiB/);
	setScenario({ chunks: [Buffer.alloc(256 * 1024), Buffer.from("x")] });
	await assert.rejects(downloadCompatibleCatalog(), /256 KiB/);
});
test("interrupted transfers, network failures, and invalid UTF-8 are rejected", async () => {
	setScenario({ interrupted: true });
	await assert.rejects(downloadCompatibleCatalog(), /interrupted/);
	setScenario({ error: "Offline" });
	await assert.rejects(downloadCompatibleCatalog(), /Offline/);
	setScenario({ chunks: [Buffer.from([0xff])] });
	await assert.rejects(downloadCompatibleCatalog(), /UTF-8/);
});
test("the overall deadline aborts a stalled request", async (context) => {
	context.mock.timers.enable({ apis: ["setTimeout"] });
	setScenario({ noResponse: true });
	const request = downloadCompatibleCatalog();
	const assertion = assert.rejects(request, /timed out/);
	context.mock.timers.tick(15_000);
	await assertion;
	assert.equal(calls[0]?.destroyed, true);
});
