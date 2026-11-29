import assert from "node:assert/strict";
import test from "node:test";
import base from "../src/compatible-plugin-registry.json";
import {
	CATALOG_CACHE_KEY,
	CompatibleCatalogStore,
	compatibleCatalogSession,
	subscribeCompatibleCatalog,
} from "../src/catalog-store";

const nextRevision = base.revision + 1;
function updated(revision = nextRevision) {
	return { ...structuredClone(base), revision };
}
function storage(raw?: string) {
	const values = new Map(raw === undefined ? [] : [[CATALOG_CACHE_KEY, raw]]);
	const writes: string[] = [];
	return {
		values,
		writes,
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => {
			values.set(key, value);
			writes.push(key);
		},
	};
}
test("offline construction uses bundled data and makes no network or storage writes", () => {
	let calls = 0;
	const disk = storage();
	const store = new CompatibleCatalogStore(disk, () => {
		calls++;
		return Promise.resolve("{}");
	});
	assert.equal(store.current().source, "bundled");
	assert.deepEqual(store.current().registry, base);
	assert.equal(calls, 0);
	assert.deepEqual(disk.writes, []);
});

test("validated refresh notifies marker subscribers; invalid refresh and unsubscribe do not", async () => {
	const seen: number[] = [];
	const unsubscribe = subscribeCompatibleCatalog((registry) =>
		seen.push(registry.revision),
	);
	let raw = "{";
	const store = new CompatibleCatalogStore(storage(), () =>
		Promise.resolve(raw),
	);
	try {
		await store.refresh();
		assert.deepEqual(seen, []);
		raw = JSON.stringify(updated());
		await store.refresh();
		assert.deepEqual(seen, [nextRevision]);
		unsubscribe();
		raw = JSON.stringify(updated(nextRevision + 1));
		await store.refresh();
		assert.deepEqual(seen, [nextRevision]);
	} finally {
		unsubscribe();
	}
});
test("a validated newer cache works offline; corrupt, old, or altered same-revision caches fall back", () => {
	const valid = new CompatibleCatalogStore(
		storage(JSON.stringify(updated())),
		() => Promise.reject(new Error("Must stay offline")),
	);
	assert.equal(valid.current().source, "cached");
	assert.equal(valid.current().registry.revision, nextRevision);
	for (const raw of [
		"{",
		" ".repeat(256 * 1024 + 1),
		JSON.stringify({ ...base, revision: 0 }),
		JSON.stringify({
			...base,
			properties: base.properties.map((property, index) =>
				index === 0
					? {
							...property,
							description: "Changed without a new revision.",
						}
					: property,
			),
		}),
	]) {
		const disk = storage(raw);
		const store = new CompatibleCatalogStore(disk, () =>
			Promise.reject(new Error("Must stay offline")),
		);
		assert.equal(store.current().source, "bundled");
		assert.match(store.current().message, /saved catalog/);
		assert.deepEqual(disk.writes, []);
	}
});
test("explicit refresh sends no caller data and caches only validated registry data", async () => {
	const disk = storage();
	const calls: unknown[][] = [];
	const store = new CompatibleCatalogStore(disk, (...args: unknown[]) => {
		calls.push(args);
		return Promise.resolve(JSON.stringify(updated()));
	});
	const result = await store.refresh();
	assert.equal(result.source, "refreshed");
	assert.equal(result.registry.revision, nextRevision);
	assert.deepEqual(calls, [[]]);
	assert.deepEqual(disk.writes, [CATALOG_CACHE_KEY]);
	assert.deepEqual(
		JSON.parse(disk.values.get(CATALOG_CACHE_KEY)!) as unknown,
		updated(),
	);
});
test("failed refreshes preserve the last validated catalog and cache", async () => {
	const good = updated(nextRevision + 1);
	const disk = storage(JSON.stringify(good));
	let raw = "{";
	let failure = false;
	const store = new CompatibleCatalogStore(disk, () =>
		failure ? Promise.reject(new Error("Offline")) : Promise.resolve(raw),
	);
	const changedSameRevision = structuredClone(good);
	changedSameRevision.properties[0]!.description = "Changed without revision";
	for (raw of [
		"{",
		" ".repeat(256 * 1024 + 1),
		JSON.stringify(updated(nextRevision)),
		JSON.stringify(changedSameRevision),
		JSON.stringify({ ...good, registryVersion: 2 }),
	]) {
		const result = await store.refresh();
		assert.equal(result.registry.revision, nextRevision + 1);
		assert.equal(result.source, "cached");
		assert.match(result.message, /Keeping the last validated/);
	}
	failure = true;
	assert.match((await store.refresh()).message, /Offline/);
	assert.deepEqual(disk.writes, []);
	assert.deepEqual(
		JSON.parse(disk.values.get(CATALOG_CACHE_KEY)!) as unknown,
		good,
	);
});
test("equivalent same-revision data tolerates JSON key order but not changed content", async () => {
	const reversed = Object.fromEntries(Object.entries(base).reverse());
	const store = new CompatibleCatalogStore(storage(), () =>
		Promise.resolve(JSON.stringify(reversed)),
	);
	assert.equal((await store.refresh()).source, "refreshed");
});
test("simultaneous refresh clicks share one request", async () => {
	let finish: (raw: string) => void = () =>
		assert.fail("Request not initialized");
	let calls = 0;
	const store = new CompatibleCatalogStore(storage(), () => {
		calls++;
		return new Promise((resolve) => {
			finish = resolve;
		});
	});
	const first = store.refresh();
	const second = store.refresh();
	assert.equal(first, second);
	assert.equal(calls, 1);
	finish(JSON.stringify(updated()));
	assert.equal((await first).registry.revision, nextRevision);
});
test("cache failures leave discovery usable and describe session-only refresh", async () => {
	const disk = {
		getItem: () => {
			throw new Error("Unavailable storage");
		},
		setItem: () => {
			throw new Error("Full storage");
		},
	};
	const store = new CompatibleCatalogStore(disk, () =>
		Promise.resolve(JSON.stringify(updated())),
	);
	assert.equal(store.current().source, "bundled");
	const result = await store.refresh();
	assert.equal(result.source, "refreshed");
	assert.match(result.message, /could not be saved/);
});

test("reopened consumers share session-only data and refresh freshness after cache failure", async () => {
	const disk = {
		getItem: () => null,
		setItem: () => {
			throw new Error("Full storage");
		},
	};
	let fail = false;
	let calls = 0;
	const first = compatibleCatalogSession(disk, async () => {
		calls++;
		if (fail) throw new Error("Offline");
		return JSON.stringify(updated());
	});
	assert.equal(first.current().lastAttemptAt, null);
	assert.equal(calls, 0);
	await first.refresh();
	const success = first.current().lastSuccessAt;
	assert.equal(typeof success, "number");
	const reopened = compatibleCatalogSession(disk, () =>
		assert.fail("A second transport must not replace the session"),
	);
	assert.equal(reopened, first);
	assert.equal(reopened.current().registry.revision, nextRevision);
	fail = true;
	await reopened.refresh();
	assert.equal(first.current().lastSuccessAt, success);
	assert.equal(first.current().error, "Offline");
	assert.equal(first.current().registry.revision, nextRevision);
	assert.equal(calls, 2);
});
test("a failed presentation subscriber cannot turn a validated refresh into a catalog failure", async () => {
	const unsubscribe = subscribeCompatibleCatalog(() => {
		throw new Error("Closed surface");
	});
	try {
		const store = new CompatibleCatalogStore(storage(), () =>
			Promise.resolve(JSON.stringify(updated())),
		);
		const result = await store.refresh();
		assert.equal(result.source, "refreshed");
		assert.equal(result.error, null);
		assert.equal(typeof result.lastSuccessAt, "number");
	} finally {
		unsubscribe();
	}
});
