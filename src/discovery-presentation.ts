/** Presentation only: status summaries never infer an installation from a listing. */
export function summarizeProviderStates(states: readonly string[]): string {
	const unique = [...new Set(states)];
	if (unique.length !== 1)
		return unique.length ? "Mixed · see details" : "Unknown";
	switch (unique[0]) {
		case "enabled":
			return "On";
		case "disabled":
			return "Off";
		case "missing":
			return "Not installed";
		case "not-configured":
			return "Not configured";
		case "inconsistent":
			return "Check project";
		default:
			return "Unknown";
	}
}

export function capabilityLabel(key: string): string {
	if (key === "exercise-preview-size-limit") return "Exercise previews";
	if (key === "sorting-spec") return "File and navigation order";
	return key
		.replace(/-/g, " ")
		.replace(/^./, (letter) => letter.toUpperCase());
}

/** Keep the draft independent of saved preferences until explicit Apply. */
export function moveProperty(
	order: readonly string[],
	key: string,
	offset: -1 | 1,
): string[] {
	const next = [...order];
	const index = next.indexOf(key);
	const other = index + offset;
	if (index < 0 || other < 0 || other >= next.length) return next;
	[next[index], next[other]] = [next[other]!, next[index]!];
	return next;
}
