import owned from "./owned-properties.json";
import bundled from "./compatible-plugin-registry.json";
import { stringify } from "yaml";
import { validateCompatibleProperty } from "./catalog-validation";
import type { CompatibleProperty, CompatibleRegistry } from "./catalog-types";

export function effectivePropertyDescriptors(
	registry: Pick<
		CompatibleRegistry,
		"properties"
	> = bundled as CompatibleRegistry,
): CompatibleProperty[] {
	const entries = new Map<string, CompatibleProperty>();
	for (const property of [...owned, ...registry.properties]) {
		validateCompatibleProperty(property);
		const previous = entries.get(property.key);
		if (
			previous &&
			(previous.owner.id !== property.owner.id ||
				previous.owner.version !== property.owner.version)
		)
			throw new Error(`Conflicting property owner: ${property.key}`);
		entries.set(property.key, property);
	}
	return [...entries.values()];
}

export function portablePropertyMetadata(
	descriptors = effectivePropertyDescriptors(),
) {
	return descriptors.flatMap((property) => {
		const scope = property.scope.startsWith("both-")
			? ("both" as const)
			: (property.scope as "global" | "local");
		const encoded =
			property.default.kind === "value" &&
			property.permissions.defaultInsertion === "global-opt-in"
				? stringify(property.default.value, { lineWidth: 0 }).trimEnd()
				: undefined;
		const defaultYaml = encoded?.includes("\n")
			? JSON.stringify(
					property.default.kind === "value"
						? property.default.value
						: undefined,
				)
			: encoded;
		return [
			{ key: property.key, owner: property.owner.id, scope, defaultYaml },
			...property.aliases.map((alias) => ({
				key: alias.key,
				owner: property.owner.id,
				scope: alias.scope,
				defaultYaml: undefined,
			})),
		];
	});
}
