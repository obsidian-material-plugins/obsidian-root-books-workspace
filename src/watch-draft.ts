import { parseProfileJson } from "./profile-json";
import { normalizeWatchProfile } from "./types";
import type { WatchedSetting, WatchedTarget, WatchComparison } from "./types";

export interface ExpectedDraft {
	mode: "text" | "number" | "boolean" | "json";
	raw: string;
}
export interface WatchRuleDraft {
	path: string;
	comparison: WatchComparison;
	description: string;
	expected: ExpectedDraft;
	alternatives: ExpectedDraft[];
	advancedList: boolean;
	oneOfInitialized: boolean;
	original?: WatchedSetting;
	settingsTab: string;
}
export function watchSettingName(path: string): string {
	return (path.split(".").at(-1) ?? path)
		.replaceAll(/([a-z])([A-Z])/g, "$1 $2")
		.replaceAll(/[-_]+/g, " ")
		.replace(/^./, (c) => c.toUpperCase());
}
export function expectedDraft(value: unknown): ExpectedDraft {
	return typeof value === "string"
		? { mode: "text", raw: value }
		: typeof value === "boolean"
			? { mode: "boolean", raw: String(value) }
			: typeof value === "number"
				? { mode: "number", raw: String(value) }
				: { mode: "json", raw: JSON.stringify(value ?? null, null, 2) };
}
export function parseExpected(draft: ExpectedDraft): unknown {
	if (draft.mode === "text") return draft.raw;
	if (draft.mode === "boolean") {
		if (draft.raw !== "true" && draft.raw !== "false")
			throw new Error("Choose true or false.");
		return draft.raw === "true";
	}
	if (draft.mode === "number") {
		if (
			!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(
				draft.raw.trim(),
			)
		)
			throw new Error("Enter a finite number, such as 0, -2 or 1.5.");
		const value = Number(draft.raw);
		if (!Number.isFinite(value))
			throw new Error("The expected number must be finite.");
		return value;
	}
	try {
		return parseProfileJson(draft.raw);
	} catch (error) {
		throw new Error(
			`Enter valid JSON with no duplicate keys. ${error instanceof Error ? error.message : String(error)}`,
		);
	}
}
export function ruleDraft(
	check?: WatchedSetting,
	current?: unknown,
): WatchRuleDraft {
	const value =
		check &&
		(check.comparison === "equals" || check.comparison === "one-of")
			? check.expected
			: current;
	return {
		path: check?.path ?? "",
		comparison: check?.comparison ?? "equals",
		description: check?.description ?? "",
		expected: expectedDraft(value),
		alternatives: (Array.isArray(value) ? value : [value ?? null]).map(
			expectedDraft,
		),
		advancedList: false,
		oneOfInitialized: check?.comparison === "one-of",
		...(check ? { original: structuredClone(check) } : {}),
		settingsTab: check?.settingsTab ?? "editor",
	};
}
export class WatchRuleError extends Error {
	constructor(
		readonly index: number,
		message: string,
	) {
		super(message);
	}
}
export function buildWatchTarget(
	target: Omit<WatchedTarget, "checks">,
	drafts: readonly WatchRuleDraft[],
	available: readonly { path: string; value: unknown }[],
): WatchedTarget {
	const paths = new Set<string>();
	const checks = drafts.map((draft, index): WatchedSetting => {
		try {
			if (!draft.path)
				throw new Error("Choose a detected setting for this rule.");
			if (paths.has(draft.path))
				throw new Error(
					"This setting is already watched by another rule.",
				);
			paths.add(draft.path);
			if (
				!available.some((item) => item.path === draft.path) &&
				draft.original?.path !== draft.path
			)
				throw new Error(
					"This setting is no longer detected. Choose another setting or reload the saved watch.",
				);
			const expected =
				draft.comparison === "exists" ||
				draft.comparison === "non-empty"
					? undefined
					: draft.comparison === "one-of" && !draft.advancedList
						? draft.alternatives.map((value, item) => {
								try {
									return parseExpected(value);
								} catch (error) {
									throw new Error(
										`Accepted value ${item + 1}: ${error instanceof Error ? error.message : String(error)}`,
									);
								}
							})
						: parseExpected(draft.expected);
			if (draft.comparison === "one-of" && !Array.isArray(expected))
				throw new Error("One of requires an array of accepted values.");
			const original =
				draft.original?.path === draft.path
					? draft.original
					: undefined;
			return {
				...original,
				path: draft.path,
				label: original?.label ?? watchSettingName(draft.path),
				description: draft.description.trim() || undefined,
				comparison: draft.comparison,
				expected,
				settingsLabel:
					original?.settingsLabel ?? watchSettingName(draft.path),
				...(target.kind === "obsidian"
					? { settingsTab: draft.settingsTab }
					: {}),
				locatable: original?.locatable ?? true,
			};
		} catch (error) {
			throw new WatchRuleError(
				index,
				error instanceof Error ? error.message : String(error),
			);
		}
	});
	return normalizeWatchProfile({
		schemaVersion: 3,
		targets: [
			{
				...target,
				requireEnabled:
					target.kind === "obsidian" ? false : target.requireEnabled,
				checks,
			},
		],
	}).targets[0]!;
}
