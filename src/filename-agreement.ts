export interface FilenameAgreementItem {
	pluginId: string;
	property: string;
	label: string;
	detail: string;
	status: "ok" | "warning";
}
const basename = (value: unknown): string =>
	typeof value === "string" ? value.trim().replace(/\.md$/i, "") : "";

/** Read-only comparison: a nonempty selector is not proof that it selects the applied note. */
export function filenameAgreement(
	convention: { pattern: string; rootPath: string; extension: string },
	folderNotes: Record<string, unknown>,
	customSort: Record<string, unknown>,
	vaultName: string,
): FilenameAgreementItem[] {
	const desired = basename(convention.pattern);
	const folderName = basename(folderNotes.folderNoteName);
	const folderExtension =
		typeof folderNotes.folderNoteType === "string"
			? folderNotes.folderNoteType
			: "(unknown)";
	const folderMatches =
		folderName === desired &&
		folderNotes.storageLocation === "insideFolder";
	const markdown =
		folderNotes.folderNoteType === ".md" ||
		folderNotes.folderNoteType === "md";
	const index = basename(customSort.indexNoteNameForFolderNotes);
	const additional = basename(customSort.additionalSortspecFile);
	const localMatches =
		desired === "{{folder_name}}" ||
		index === desired ||
		additional === desired ||
		desired === "sortspec";
	const global = basename(convention.rootPath);
	const globalMatches =
		global === "sortspec" ||
		global === vaultName ||
		index === global ||
		additional === global;
	const knownSort =
		typeof customSort.indexNoteNameForFolderNotes === "string" ||
		typeof customSort.additionalSortspecFile === "string";
	return [
		{
			pluginId: "folder-notes",
			property: "folderNoteName",
			label: "Folder Notes creation filename",
			status:
				folderName === desired &&
				markdown &&
				folderNotes.storageLocation === "insideFolder"
					? "ok"
					: "warning",
			detail:
				folderMatches && markdown
					? `Matches ${desired}.md inside each folder.`
					: folderName
						? `Creates ${folderName}${folderExtension}; applied local settings use ${desired}${convention.extension}. Keep the pattern, Markdown type and inside-folder location aligned.`
						: "Unknown: Folder Notes creation settings are unavailable. No settings were changed.",
		},
		{
			pluginId: "custom-sort",
			property: "indexNoteNameForFolderNotes",
			label: "Custom Sort local source notes",
			status: knownSort && localMatches ? "ok" : "warning",
			detail: !knownSort
				? "Unknown: Custom Sort source-note settings are unavailable."
				: localMatches
					? `The applied local pattern ${desired}.md is selected by Custom Sort.`
					: `Applied local pattern ${desired}.md is not selected by index-note ${index || "(empty)"} or additional source ${additional || "(empty)"}. Configure the source selector separately.`,
		},
		{
			pluginId: "custom-sort",
			property: "additionalSortspecFile",
			label: "Custom Sort global source note",
			status: knownSort && globalMatches ? "ok" : "warning",
			detail:
				knownSort && globalMatches
					? `Global note ${convention.rootPath} is selected.`
					: `Global note ${convention.rootPath} is ${knownSort ? "not selected by the current source selectors" : "unverified because source settings are unavailable"}. Use the additional source-note setting when global/local names differ.`,
		},
	];
}
