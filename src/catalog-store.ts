import snapshot from "./compatible-plugin-registry.json";
import type { CompatibleRegistry } from "./catalog-types";
import { parseCompatibleRegistry, sameCatalogData } from "./catalog-validation";
import { downloadCompatibleCatalog } from "./catalog-download";

export const CATALOG_CACHE_KEY = "root-books-workspace:compatible-catalog:v1";
export interface CompatibleCatalogState {
	registry: CompatibleRegistry;
	source: "bundled" | "cached" | "refreshed";
	message: string;
	lastAttemptAt: number | null;
	lastSuccessAt: number | null;
	error: string | null;
}
type CatalogStorage = Pick<Storage, "getItem" | "setItem">;
const sessions = new WeakMap<CatalogStorage, CompatibleCatalogStore>();
const hostStorage: CatalogStorage = {
	getItem: (key) => window.localStorage.getItem(key),
	setItem: (key, value) => window.localStorage.setItem(key, value),
};
/** Share the last validated in-memory snapshot even if persisting it failed. */
export function compatibleCatalogSession(
	storage: CatalogStorage = hostStorage,
	download: () => Promise<string> = downloadCompatibleCatalog,
): CompatibleCatalogStore {
	let session = sessions.get(storage);
	if (!session) {
		session = new CompatibleCatalogStore(storage, download);
		sessions.set(storage, session);
	}
	return session;
}
const listeners = new Set<(registry: CompatibleRegistry) => void>();
export function subscribeCompatibleCatalog(
	callback: (registry: CompatibleRegistry) => void,
): () => void {
	listeners.add(callback);
	return () => {
		listeners.delete(callback);
	};
}

function requireProgress(
	candidate: CompatibleRegistry,
	current: CompatibleRegistry,
): void {
	if (
		candidate.revision < current.revision ||
		candidate.publishedOn < current.publishedOn
	)
		throw new Error(
			"The received catalog is older than the current catalog.",
		);
	if (
		candidate.revision === current.revision &&
		!sameCatalogData(candidate, current)
	)
		throw new Error(
			"The catalog changed without a new revision. Keeping the current catalog.",
		);
}

/** Construction reads only local data. Only refresh() invokes the transport. */
export class CompatibleCatalogStore {
	private state: CompatibleCatalogState = {
		registry: snapshot as CompatibleRegistry,
		source: "bundled",
		message: "",
		lastAttemptAt: null,
		lastSuccessAt: null,
		error: null,
	};
	private inFlight: Promise<CompatibleCatalogState> | undefined;
	constructor(
		private readonly storage: CatalogStorage,
		private readonly download: () => Promise<string>,
	) {
		try {
			const raw = storage.getItem(CATALOG_CACHE_KEY);
			if (raw !== null) {
				const registry = parseCompatibleRegistry(raw);
				requireProgress(registry, this.state.registry);
				this.state = {
					...this.state,
					registry,
					source: "cached",
					message: "",
				};
			}
		} catch {
			this.state.message =
				"The saved catalog could not be used. Showing the bundled catalog.";
		}
	}
	current(): CompatibleCatalogState {
		return this.state;
	}
	refresh(): Promise<CompatibleCatalogState> {
		if (!this.inFlight)
			this.inFlight = this.refreshOnce().finally(() => {
				this.inFlight = undefined;
			});
		return this.inFlight;
	}
	private async refreshOnce(): Promise<CompatibleCatalogState> {
		this.state = { ...this.state, lastAttemptAt: Date.now() };
		try {
			const registry = parseCompatibleRegistry(await this.download());
			requireProgress(registry, this.state.registry);
			let message = "Catalog refreshed and saved for offline use.";
			try {
				this.storage.setItem(
					CATALOG_CACHE_KEY,
					JSON.stringify(registry),
				);
			} catch {
				message =
					"Catalog refreshed for this session. The local cache could not be saved.";
			}
			this.state = {
				registry,
				source: "refreshed",
				message,
				lastAttemptAt: this.state.lastAttemptAt,
				lastSuccessAt: Date.now(),
				error: null,
			};
			for (const listener of listeners) {
				try {
					listener(registry);
				} catch {
					/* A closed presentation subscriber cannot invalidate validated data. */
				}
			}
		} catch (error) {
			this.state = {
				...this.state,
				error: error instanceof Error ? error.message : String(error),
				message: `Could not refresh the catalog. Keeping the ${this.state.source === "bundled" ? "bundled" : "last validated"} catalog. ${error instanceof Error ? error.message : String(error)}`,
			};
		}
		return this.state;
	}
}
