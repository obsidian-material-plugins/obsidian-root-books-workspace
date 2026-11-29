import snapshot from "./compatible-plugin-registry.json";
import type { CompatibleRegistry, CompatibleProvider } from "./catalog-types";
export type { CompatibleProvider } from "./catalog-types";

export function bundledCompatibleProviders(): readonly CompatibleProvider[] {
	return (snapshot as CompatibleRegistry).providers;
}

export type CompatibleHost = "obsidian" | "quartz";
export interface CompatibleSettingSummary {
	id: string;
	key: string;
	description: string;
	ownerContract: string;
	ownerVersion: number;
	scope: string;
	availableIn: "Obsidian" | "Quartz" | "Obsidian and Quartz";
	providerIds: readonly string[];
}
export interface CompatibleCapabilitySummary extends Omit<
	CompatibleSettingSummary,
	"key" | "scope"
> {
	key: null;
	name: string;
	scope: "per-note" | "runtime";
}

export function compatibleCapabilities(
	registry: CompatibleRegistry,
): readonly CompatibleCapabilitySummary[] {
	return (registry.capabilities ?? []).map((capability) => {
		const providers = registry.providers.filter((provider) =>
			provider.capabilityIds?.includes(capability.id),
		);
		const hosts = new Set(providers.map((provider) => provider.host));
		return {
			id: capability.id,
			key: null,
			name: capability.name,
			description: capability.description,
			ownerContract: capability.owner.id,
			ownerVersion: capability.owner.version,
			scope: capability.kind,
			availableIn:
				hosts.size === 2
					? "Obsidian and Quartz"
					: hosts.has("obsidian")
						? "Obsidian"
						: "Quartz",
			providerIds: providers.map((provider) => provider.id),
		};
	});
}

/** The reviewed, bundled snapshot only. This is not a remote JSON loader. */
export function bundledCompatibleSettings(): readonly CompatibleSettingSummary[] {
	return compatibleSettings(snapshot as CompatibleRegistry);
}
export function compatibleSettings(
	registry: CompatibleRegistry,
): readonly CompatibleSettingSummary[] {
	return registry.properties.map((property) => {
		const providers = registry.providers.filter(
			(provider) =>
				provider.propertyIds.includes(property.id) &&
				provider.implements.id === property.owner.id &&
				provider.implements.version === property.owner.version,
		);
		const hosts = new Set<CompatibleHost>();
		for (const provider of providers) {
			if (provider.host !== "obsidian" && provider.host !== "quartz")
				throw new Error("Invalid bundled provider host");
			hosts.add(provider.host);
		}
		if (
			!hosts.size ||
			!property.description.trim() ||
			property.description.trim().split(/\s+/).length > 50
		)
			throw new Error("Invalid bundled compatible setting");
		return {
			id: property.id,
			key: property.key,
			description: property.description,
			ownerContract: property.owner.id,
			ownerVersion: property.owner.version,
			scope: property.scope,
			availableIn:
				hosts.size === 2
					? "Obsidian and Quartz"
					: hosts.has("obsidian")
						? "Obsidian"
						: "Quartz",
			providerIds: providers.map(({ id }) => id),
		};
	});
}

export const BUNDLED_CATALOG_REVISION = snapshot.revision;
export const BUNDLED_CATALOG_DATE = snapshot.publishedOn;
