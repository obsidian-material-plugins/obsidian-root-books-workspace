import { isMap, isScalar, parseDocument } from "yaml";
import type { CompatibleProperty } from "./catalog-types";
import { compatiblePropertyValueIsValid } from "./catalog-validation";

export interface ManagedPropertyRange {
	key: string;
	from: number;
	keyTo: number;
	to: number;
}
export interface ManagedPropertyPlan {
	properties: ManagedPropertyRange[];
	issues: string[];
}

/** Read authored source only. The returned ranges never change Markdown. */
export function planManagedProperties(
	source: string,
	isGlobal: boolean,
	descriptors: readonly CompatibleProperty[],
): ManagedPropertyPlan {
	const result: ManagedPropertyPlan = {
		properties: [],
		issues: [],
	};
	const match = /^(---\r?\n)([\s\S]*?)(\r?\n---)(?=\r?\n|$)/.exec(source);
	if (!match) return result;
	const document = parseDocument(match[2]!, {
		uniqueKeys: true,
		strict: true,
	});
	if (document.contents === null && document.errors.length === 0)
		return result;
	if (document.errors.length || !isMap(document.contents)) {
		result.issues.push(
			"Frontmatter could not be validated. Compatible settings are not marked.",
		);
		return result;
	}
	let values: unknown;
	try {
		values = document.toJS({ maxAliasCount: 0 });
	} catch {
		result.issues.push(
			"Frontmatter aliases could not be validated. Compatible settings are not marked.",
		);
		return result;
	}
	if (!values || typeof values !== "object" || Array.isArray(values))
		return result;
	for (const pair of document.contents.items) {
		if (
			!isScalar(pair.key) ||
			typeof pair.key.value !== "string" ||
			!pair.key.range
		)
			continue;
		const key = pair.key.value;
		const descriptor = descriptors.find((property) => property.key === key);
		if (!descriptor) continue;
		const scopeValid =
			descriptor.scope.startsWith("both-") ||
			descriptor.scope === (isGlobal ? "global" : "local");
		if (
			!scopeValid ||
			!compatiblePropertyValueIsValid(
				descriptor,
				(values as Record<string, unknown>)[key],
			)
		) {
			result.issues.push(
				`${key}: ${scopeValid ? "invalid value" : "not valid in this note's scope"}.`,
			);
			continue;
		}
		const from = match[1]!.length + pair.key.range[0];
		const end =
			match[1]!.length + (pair.value?.range?.[2] ?? pair.key.range[2]);
		const to =
			source[end - 1] === "\n"
				? end - (source[end - 2] === "\r" ? 2 : 1)
				: end;
		result.properties.push({
			key,
			from: source.lastIndexOf("\n", from - 1) + 1,
			keyTo: match[1]!.length + pair.key.range[1],
			to,
		});
	}
	return result;
}
