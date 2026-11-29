import type { Setting, SettingDefinitionItem } from "obsidian";

type Render = (setting: Setting) => void | (() => void);
export interface WorkspaceSettingsSections {
	heading: Render;
	coverage: Render;
	properties: Render;
	discovery: Render;
	owners: Render;
	monitoring: Render;
	health: Render;
	profiles: Render;
}

/** Native sub-pages keep every control indexed while the home stays task-focused. */
export function workspaceSettingsDefinitions(
	sections: WorkspaceSettingsSections,
): SettingDefinitionItem[] {
	const coverage = {
		name: "Configured watch coverage",
		desc: "Only configured targets and setting rules are checked. Feature health and catalog evidence are separate.",
		render: sections.coverage,
	};
	return [
		{
			name: "Quartz Workspace Sync",
			desc: "Monitor configured plugin and Obsidian settings, discover compatible plugins, and organize shared properties. Part of Material Plugins. Sync covers portable profiles and optional read-only Quartz inspection; it does not publish the vault or correct live settings.",
			searchable: false,
			render: sections.heading,
		},
		coverage,
		{
			type: "page",
			name: "Monitoring",
			desc: "Open monitoring to inspect current and expected values, manage configured watches, and review profile tools.",
			items: [
				coverage,
				{
					name: "Watched state dashboard",
					desc: "Community plugins, core plugins, and Obsidian options are reported and managed separately. Watches are expectations, not permission to correct live preferences.",
					render: sections.monitoring,
				},
				{
					name: "Notify when watched state needs attention",
					desc: "Check every three seconds and notify once when a configured target becomes missing, disabled, or mismatched. Existing problems are also summarized at startup.",
					control: { type: "toggle", key: "notifyOnAuditIssues" },
				},
				{
					type: "page",
					name: "Watch profile tools",
					desc: "Import or export a portable watch profile, restore bundled defaults, or recover a previous profile.",
					items: [
						{
							name: "Import, export, reset and recovery",
							desc: "The vault override can be tracked in Git and exchanged with Community Install Manager.",
							render: sections.profiles,
						},
						{
							name: "Export to Community Install Manager on startup",
							desc: "Opt in to merging community-plugin IDs and exact expected values into its two JSON profiles. Other entries are preserved; live plugin settings are unchanged.",
							control: {
								type: "toggle",
								key: "exportWatchProfileOnStartup",
							},
						},
					],
				},
			],
		},
		{
			type: "page",
			name: "Material Plugins settings",
			desc: "Arrange shared properties, review missing global defaults, or choose optional completion after future edits.",
			items: [
				{
					name: "Position, order, and global defaults",
					desc: "Arrange shared properties, review and add defaults, or choose when to automatically complete global defaults. Ordering never inserts values.",
					render: sections.properties,
				},
			],
		},
		{
			name: "Compatible plugins",
			desc: "Browse reviewed properties and capabilities. An optional Quartz link inspects configuration without running builds. A listing does not grant runtime permissions or prove installation.",
			render: sections.discovery,
		},
		{
			type: "page",
			name: "Feature owners",
			desc: "Book Settings owns appearance and settings-note filenames. Inherited Note Workflow owns note creation and date behavior. QWS provides coordination and navigation.",
			items: [
				{
					name: "Service ownership",
					desc: "Each feature has one writer. An explicit provider choice lasts for this coordinator session; it does not install or reconfigure a plugin. Watches and catalog listings are separate.",
					render: sections.owners,
				},
			],
		},
		{
			type: "page",
			name: "Vault and runtime health",
			desc: "Inspect owner-supplied book diagnostics and settings-note selection independently of watch coverage.",
			items: [
				{
					name: "Owner diagnostics and filename sources",
					render: sections.health,
				},
			],
		},
	];
}
