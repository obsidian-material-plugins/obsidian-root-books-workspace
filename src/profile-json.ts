import { parseDocument } from "yaml";

/** Parse JSON without silently discarding duplicate authored keys. */
export function parseProfileJson(raw: string): unknown {
	const value: unknown = JSON.parse(raw);
	if (parseDocument(raw, { uniqueKeys: true }).errors.length)
		throw new Error(
			"Profile JSON contains duplicate keys or invalid mappings.",
		);
	return value;
}
