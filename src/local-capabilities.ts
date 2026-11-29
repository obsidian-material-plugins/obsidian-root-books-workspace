/** Local development metadata is separate from reviewed public installation evidence. */
export const LOCAL_CAPABILITIES = [
	{
		pluginId: "book-workspace",
		name: "Book Settings",
		keys: ["panel"],
		description:
			"Book appearance, current-book navigation, naming and standalone book diagnostics.",
	},
	{
		pluginId: "inherited-note-workflow",
		name: "Inherited Note Workflow",
		keys: [
			"template-date-format",
			"add-date-to-new-notes",
			"new-note-template",
		],
		description:
			"Inherited templates, date prefixes, unique notes and preservation of authored timestamps.",
	},
] as const;
