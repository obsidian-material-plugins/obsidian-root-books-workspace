import type { CompatibleProperty, CompatibleRegistry } from "./catalog-types";
import type { ManagedPropertyPlan } from "./managed-property-plan";

export interface PropertyInformation {
	key: string;
	description: string;
	scope: string;
	resolution: string;
	contract: string;
	providers: string[];
}
export interface PropertyPresentation {
	properties: PropertyInformation[];
	issues: string[];
}

/** Describes declared semantics, never inferred effective values or live owners. */
export function propertyPresentation(
	plan: ManagedPropertyPlan,
	descriptors: readonly CompatibleProperty[],
	registry: CompatibleRegistry,
): PropertyPresentation {
	return {
		properties: plan.properties.flatMap(({ key }) => {
			const descriptor = descriptors.find((entry) => entry.key === key);
			if (!descriptor) return [];
			return [
				{
					key,
					description: descriptor.description,
					scope: {
						global: "Global settings note only",
						local: "Local book settings note only",
						"both-inherited":
							"Global and local settings notes; inherited",
						"both-targeted":
							"Global and local settings notes; explicit targets",
					}[descriptor.scope],
					resolution: descriptor.inheritanceRule,
					contract: `${descriptor.owner.id}/v${descriptor.owner.version}`,
					providers: registry.providers
						.filter(
							(provider) =>
								provider.propertyIds.includes(descriptor.id) &&
								provider.implements.id ===
									descriptor.owner.id &&
								provider.implements.version ===
									descriptor.owner.version,
						)
						.map(
							(provider) =>
								`${provider.name} (${provider.host === "obsidian" ? "Obsidian" : "Quartz"})`,
						),
				},
			];
		}),
		issues: [...plan.issues],
	};
}
