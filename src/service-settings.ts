import type {
	CompanionHandoff,
	CompanionService,
	HandoffResult,
} from "./companion-integration";
export interface ServiceSettingsAccess {
	state: HandoffResult["state"];
	pluginId: string;
	name: string;
	message: string;
}
export function serviceSettingsAccess(
	handoff: CompanionHandoff,
	service: CompanionService,
	known?: HandoffResult,
): ServiceSettingsAccess {
	const provider = handoff.provider(service);
	const pluginId =
		provider?.pluginId ??
		(service === "note-workflow"
			? "inherited-note-workflow"
			: "book-workspace");
	const name =
		pluginId === "book-workspace"
			? "Book Settings"
			: pluginId === "inherited-note-workflow"
				? "Inherited Note Workflow"
				: pluginId;
	if (known?.state === "incompatible" && !provider)
		return {
			state: "incompatible",
			pluginId,
			name,
			message: known.message,
		};
	if (handoff.isConflicted(service))
		return {
			state: "conflict",
			pluginId,
			name,
			message: "Resolve service ownership before " + name + " can write.",
		};
	if (provider) {
		try {
			const status = provider.getStatus();
			if (
				status.apiVersion === 1 &&
				status.pluginId === provider.pluginId &&
				status.state === "active" &&
				Array.isArray(status.services) &&
				status.services.includes(service)
			)
				return {
					state: "companion",
					pluginId,
					name,
					message:
						name +
						" owns this feature. Edit its settings in that plugin.",
				};
		} catch {
			/* Report unavailable ownership without providing a substitute. */
		}
		return {
			state: "conflict",
			pluginId,
			name,
			message:
				name +
				" has not confirmed active ownership. Open its settings and recheck.",
		};
	}
	return {
		state: known?.state ?? "missing",
		pluginId,
		name,
		message:
			known?.message ??
			name + " is missing. Open its install page to use this feature.",
	};
}
export function serviceSettingsAnchor(service: CompanionService): string {
	return "service-settings:" + service;
}
