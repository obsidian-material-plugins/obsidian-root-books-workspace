import { get } from "node:https";
import timers from "node:timers";
import { MAX_CATALOG_BYTES } from "./catalog-validation";

export const COMPATIBLE_CATALOG_URL =
	"https://raw.githubusercontent.com/obsidian-material-plugins/plugin-contracts/main/providers/registry.json";
const TIMEOUT_MS = 15_000;

/** Fixed public URL, bounded transfer, no redirects, cookies, vault data, or code. */
export function downloadCompatibleCatalog(): Promise<string> {
	return new Promise((resolve, reject) => {
		let settled = false;
		const finish = (error?: Error, body?: string): void => {
			if (settled) return;
			settled = true;
			timers.clearTimeout(deadline);
			if (error) reject(error);
			else resolve(body ?? "");
		};
		const request = get(
			COMPATIBLE_CATALOG_URL,
			{ headers: { Accept: "application/json" } },
			(response) => {
				if (response.statusCode !== 200) {
					finish(
						new Error(
							`GitHub returned HTTP ${response.statusCode ?? "unknown"}.`,
						),
					);
					response.destroy();
					return;
				}
				const declaredSize = response.headers["content-length"];
				if (
					declaredSize &&
					(!/^\d+$/.test(declaredSize) ||
						Number(declaredSize) > MAX_CATALOG_BYTES)
				) {
					finish(new Error("Catalog response exceeds 256 KiB."));
					response.destroy();
					return;
				}
				const chunks: Buffer[] = [];
				let size = 0;
				response.on("data", (chunk: Buffer) => {
					size += chunk.length;
					if (size > MAX_CATALOG_BYTES) {
						finish(new Error("Catalog response exceeds 256 KiB."));
						response.destroy();
						return;
					}
					chunks.push(chunk);
				});
				response.once("aborted", () =>
					finish(new Error("The catalog response was interrupted.")),
				);
				response.once("error", (error: Error) => finish(error));
				response.once("end", () => {
					try {
						finish(
							undefined,
							new TextDecoder("utf-8", { fatal: true }).decode(
								Buffer.concat(chunks),
							),
						);
					} catch {
						finish(
							new Error(
								"The catalog response is not valid UTF-8.",
							),
						);
					}
				});
			},
		);
		const deadline = timers.setTimeout(() => {
			finish(new Error("Catalog request timed out."));
			request.destroy();
		}, TIMEOUT_MS);
		request.once("error", (error: Error) => finish(error));
	});
}
