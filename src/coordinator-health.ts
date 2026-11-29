import type { FolderNoteConventionResolver } from "./folder-note-convention";
import type { CoordinatorHealthItem, RuntimeCoordinatorState } from "./types";
export function auditCoordinatorHealth(
	state: RuntimeCoordinatorState,
	convention: FolderNoteConventionResolver,
	bookDiagnostics?: CoordinatorHealthItem[],
): {
	workflow: CoordinatorHealthItem[];
	books: CoordinatorHealthItem[];
	runtime: CoordinatorHealthItem[];
} {
	return {
		workflow: [
			{
				id: "workflow-owner",
				label: "Note workflow owner",
				detail: state.noteWorkflowProvider
					? "Provided by " + state.noteWorkflowProvider
					: "Open Inherited Note Workflow settings or its install page for note creation and date behavior.",
				status: state.noteWorkflowProvider ? "ok" : "warning",
			},
		],
		books: bookDiagnostics ?? [
			{
				id: "book-provider-diagnostics",
				label: "Book health unavailable",
				detail: "Open Book Settings for book diagnosis. No active book owner is supplying diagnostics.",
				status: "warning",
			},
		],
		runtime: [
			{
				id: "coordinator",
				label: "Workspace coordination",
				detail: state.initialized
					? "Monitoring and coordination initialized"
					: "Waiting for layout",
				status: state.initialized ? "ok" : "warning",
			},
			...(convention.issue
				? [
						{
							id: "settings-note-record",
							label: "Settings-note selection",
							detail: convention.issue,
							status: "error" as const,
						},
					]
				: []),
		],
	};
}
