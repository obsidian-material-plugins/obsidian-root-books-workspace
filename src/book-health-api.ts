import type { CompanionApi } from "./companion-integration";
import type { CoordinatorHealthItem } from "./types";

export function readBookHealthCapability(
	api: CompanionApi | undefined,
): CoordinatorHealthItem[] | undefined {
	if (!api) return undefined;
	try {
		if (
			api.capabilities?.bookHealth !== 1 ||
			typeof api.readBookHealth !== "function"
		)
			return undefined;
		const state = api.getStatus();
		if (
			state.apiVersion !== 1 ||
			state.state !== "active" ||
			state.pluginId !== api.pluginId ||
			!state.services.includes("book-appearance")
		)
			throw new Error("Inactive owner");
		const items: unknown = api.readBookHealth();
		if (!Array.isArray(items) || items.length > 50)
			throw new Error("Invalid diagnostics");
		const ids = new Set<string>();
		return items.map((item: unknown) => {
			if (!item || typeof item !== "object")
				throw new Error("Invalid diagnostic item");
			const { id, label, detail, status } = item as Record<
				string,
				unknown
			>;
			if (
				typeof id !== "string" ||
				id.length > 4096 ||
				typeof label !== "string" ||
				label.length > 4096 ||
				typeof detail !== "string" ||
				detail.length > 4096 ||
				(status !== "ok" &&
					status !== "warning" &&
					status !== "error") ||
				ids.has(id)
			)
				throw new Error("Invalid diagnostic item");
			ids.add(id);
			return {
				id,
				label,
				detail,
				status,
			};
		});
	} catch {
		return [
			{
				id: "book-provider-diagnostics",
				label: "Book provider diagnostics",
				detail: "The active book provider could not return valid diagnostics. Open its settings and recheck.",
				status: "warning",
			},
		];
	}
}
