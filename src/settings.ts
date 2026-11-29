import { App, Modal, Notice, PluginSettingTab, Setting, TFile } from "obsidian";
import type { Plugin, SettingDefinitionItem } from "obsidian";
import { auditCoordinatorHealth } from "./coordinator-health";
import { renderPropertySettings } from "./property-settings";
import type { FolderNoteConventionResolver } from "./folder-note-convention";
import {
	openCommunityPluginInstallPage,
	openTargetSetting,
	openTargetSettings,
	watchProfileDisplayPath,
} from "./integrations";
import {
	type CoordinatorHealthItem,
	type RootBooksWorkspaceSettings,
	type RuntimeCoordinatorState,
	type WatchedTarget,
	type WatchTargetKind,
} from "./types";
import { watchTargetKey } from "./watch-profile";
import type { CompanionService } from "./companion-integration";
import { serviceSettingsAnchor } from "./service-settings";
import type { ServiceSettingsAccess } from "./service-settings";
import { filenameAgreement } from "./filename-agreement";
import { readPluginSettings } from "./companion-settings";
import type { PropertyPreferences } from "./property-preferences";
import { enhanceSetting } from "@obsidian-material-plugins/obsidian-ui";
import type { RowHandle } from "@obsidian-material-plugins/obsidian-ui";
import { workspaceSettingsDefinitions } from "./settings-home";
import { watchCoverageText } from "./watch-state";
import type { WatchAuditSnapshot } from "./watch-state";
import { WatchEditorModal } from "./watch-editor";
import { MonitoringView } from "./monitoring-view";
import { ProfileReviewModal } from "./profile-modal";
import type { ProfileReview, WatchProfileController } from "./profile-review";

export interface RootBooksSettingsHost {
	settings: RootBooksWorkspaceSettings;
	folderNoteConvention: FolderNoteConventionResolver;
	watchTargets: WatchedTarget[];
	watchProfileHasOverride: boolean;
	saveSettings(): Promise<void>;
	applyPropertySettings(): Promise<void>;
	propertyPreferences: PropertyPreferences;
	showDialog<T extends Modal>(modal: T): void;
	openGlobalDefaults(): void;
	openCompatiblePlugins(): void;
	watchAuditSnapshot(): WatchAuditSnapshot;
	recheckWatches(): Promise<void>;
	watchProfiles: WatchProfileController;
	readBookHealth(): CoordinatorHealthItem[] | undefined;
	serviceSettingsAccess(service: CompanionService): ServiceSettingsAccess;
	runtimeCoordinatorState(): RuntimeCoordinatorState;
	companionOwnership(): {
		service: CompanionService;
		label: string;
		message: string;
		candidates: string[];
	}[];
	chooseCompanionProvider(
		service: CompanionService,
		id: string,
	): Promise<void>;
}

export class RootBooksWorkspaceSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly host: RootBooksSettingsHost & Plugin,
	) {
		super(app, host);
	}

	private readonly metadataViews = new Set<() => void>();
	private readonly cleanups = new Set<() => void>();
	private track(cleanup: () => void): () => void {
		const dispose = () => {
			this.cleanups.delete(dispose);
			cleanup();
		};
		this.cleanups.add(dispose);
		return dispose;
	}
	refreshMetadata(): void {
		for (const refresh of this.metadataViews) refresh();
	}
	dispose(): void {
		for (const cleanup of [...this.cleanups]) cleanup();
	}
	hide(): void {
		this.dispose();
		super.hide();
	}
	private present(
		setting: Setting,
		setup: (row: RowHandle<Setting>) => (() => void) | void,
	): () => void {
		const row = enhanceSetting(setting);
		const refresh = setup(row);
		if (refresh) {
			this.metadataViews.add(refresh);
			refresh();
		}
		const cleanup = () => {
			if (refresh) this.metadataViews.delete(refresh);
			this.cleanups.delete(cleanup);
			row.dispose();
		};
		this.cleanups.add(cleanup);
		return cleanup;
	}
	private renderCoverage(setting: Setting): () => void {
		return this.present(setting, (row) => () => {
			const state = this.host.watchAuditSnapshot();
			row.setContext({
				watch: watchCoverageText(state),
				source:
					state.checkedAt === null
						? "No successful check in this session"
						: "Last successful check: " +
							new Date(state.checkedAt).toLocaleString(),
			});
			row.setError(
				[state.profileIssue, state.error].filter(Boolean).join(" · ") ||
					undefined,
			);
		});
	}
	private renderOwners(setting: Setting): () => void {
		return this.present(setting, () => {
			setting.settingEl.addClass("root-books-service-ownership");
			const rows = setting.settingEl.createDiv({
				cls: "root-books-ownership-rows",
			});
			let previous = "";
			return () => {
				const ownership = this.host.companionOwnership();
				const key = JSON.stringify(ownership);
				if (key === previous) return;
				previous = key;
				rows.empty();
				for (const item of ownership) {
					const access = this.host.serviceSettingsAccess(
						item.service,
					);
					const row = new Setting(rows).setName(item.label).setDesc(
						access.name +
							" · " +
							{
								companion: "Active owner",
								missing: "Not installed",
								disabled: "Disabled",
								incompatible: "Unsupported API",
								conflict: "Ownership needs attention",
							}[access.state] +
							" · " +
							item.message,
					);
					row.settingEl.dataset.rootBooksPage = "owners";
					this.renderOwnerNavigation(row, item.service);
					for (const id of item.candidates)
						row.addButton((button) =>
							button
								.setButtonText("Use " + this.providerName(id))
								.onClick(async () => {
									button.setDisabled(true);
									try {
										await this.host.chooseCompanionProvider(
											item.service,
											id,
										);
										this.refreshMetadata();
									} catch (error) {
										new Notice(String(error));
									} finally {
										if (button.buttonEl.isConnected)
											button.setDisabled(false);
									}
								}),
						);
				}
			};
		});
	}
	private providerName(id: string): string {
		if (id === "book-workspace") return "Book Settings";
		if (id === "inherited-note-workflow") return "Inherited Note Workflow";
		const manager = this.app as App & {
			plugins?: { manifests?: Record<string, { name?: string }> };
		};
		return manager.plugins?.manifests?.[id]?.name || id;
	}
	getSettingDefinitions(): SettingDefinitionItem[] {
		return workspaceSettingsDefinitions({
			heading: (setting) =>
				this.present(setting, () => {
					setting.setHeading();
				}),
			coverage: (setting) => this.renderCoverage(setting),
			properties: (setting) =>
				this.track(
					renderPropertySettings(
						setting,
						this.app,
						this.host.settings,
						this.host.propertyPreferences,
						(modal) => this.host.showDialog(modal),
						() => this.host.openGlobalDefaults(),
					),
				),
			discovery: (setting) =>
				this.present(setting, (row) => {
					row.addAction({
						label: "Browse compatible plugins",
						run: () => this.host.openCompatiblePlugins(),
					});
				}),
			owners: (setting) => this.renderOwners(setting),
			monitoring: (setting) => {
				setting.settingEl.dataset.rootBooksPage = "monitoring";
				return this.renderIntegrationAudit(setting);
			},
			health: (setting) => this.renderCoordinatorHealth(setting),
			profiles: (setting) => this.renderPortableProfile(setting),
		});
	}

	getControlValue(key: string): unknown {
		if (key === "notifyOnAuditIssues")
			return this.host.settings.notifyOnAuditIssues;
		if (key === "exportWatchProfileOnStartup")
			return this.host.settings.exportWatchProfileOnStartup;
		return undefined;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (typeof value !== "boolean") return;
		if (key === "notifyOnAuditIssues")
			this.host.settings.notifyOnAuditIssues = value;
		else if (key === "exportWatchProfileOnStartup")
			this.host.settings.exportWatchProfileOnStartup = value;
		else return;
		await this.host.saveSettings();
	}

	private renderOwnerNavigation(
		setting: Setting,
		service: CompanionService,
	): void {
		const access = this.host.serviceSettingsAccess(service);
		setting.settingEl.dataset.rootBooksReturnAnchor =
			serviceSettingsAnchor(service);
		setting.addButton((button) =>
			button
				.setButtonText(
					access.state === "missing"
						? "Find " + access.name
						: "Open " + access.name,
				)
				.onClick(() => {
					const current = this.host.serviceSettingsAccess(service);
					if (
						current.pluginId !== access.pluginId ||
						current.state !== access.state
					) {
						this.refreshMetadata();
						return;
					}
					if (current.state === "missing")
						openCommunityPluginInstallPage(
							this.app,
							current.pluginId,
							serviceSettingsAnchor(service),
							undefined,
							button.buttonEl.textContent ?? undefined,
						);
					else
						openTargetSettings(
							this.app,
							{
								kind: "community-plugin",
								id: current.pluginId,
								name: current.name,
								purpose: "Feature owner",
								requireEnabled: true,
								checks: [],
							},
							undefined,
							serviceSettingsAnchor(service),
							undefined,
							button.buttonEl.textContent ?? undefined,
						);
				}),
		);
	}

	private renderIntegrationAudit(setting: Setting): () => void {
		return this.present(setting, (row) => {
			const view = new MonitoringView(this.app, setting, {
				targets: () => this.host.watchTargets,
				snapshot: () => this.host.watchAuditSnapshot(),
				edit: (kind, target) => this.openEditor(kind, target),
				stop: (target) =>
					this.openProfileReview(() =>
						this.host.watchProfiles.reviewStop(
							watchTargetKey(target),
						),
					),
				recheck: () => this.host.recheckWatches(),
			});
			row.onDispose(() => view.dispose());
			return () => view.refresh();
		});
	}
	private renderHealthRows(
		container: HTMLElement,
		title: string,
		items: CoordinatorHealthItem[],
	): void {
		const section = container.createDiv({
			cls: "root-books-health-section",
		});
		section.createEl("strong", { text: title });
		for (const item of items) {
			const row = section.createDiv({
				cls: `root-books-health-row root-books-health-${item.status}`,
			});
			row.createSpan({
				cls: "root-books-check-state",
				text:
					item.status === "ok"
						? "✓ OK"
						: item.status === "warning"
							? "! Review"
							: "✕ Problem",
			});
			const text = row.createDiv();
			text.createEl("strong", { text: item.label });
			text.createDiv({ text: item.detail });
		}
	}

	private renderCoordinatorHealth(setting: Setting): void {
		const agreement = setting.descEl.createDiv({
			attr: { "aria-live": "polite" },
		});
		void Promise.all([
			readPluginSettings(this.app, "folder-notes"),
			readPluginSettings(this.app, "custom-sort"),
		]).then(([folders, sort]) => {
			if (!agreement.isConnected) return;
			for (const item of filenameAgreement(
				this.host.folderNoteConvention.snapshot(),
				folders,
				sort,
				this.app.vault.getName(),
			)) {
				new Setting(agreement)
					.setName(item.label)
					.setDesc(
						`${item.status === "ok" ? "Matches" : "Needs attention"}: ${item.detail}`,
					)
					.addButton((button) =>
						button
							.setButtonText("Open source setting")
							.onClick(() => {
								void openTargetSetting(
									this.app,
									{
										kind: "community-plugin",
										id: item.pluginId,
										name: item.pluginId,
										purpose: item.label,
										requireEnabled: false,
										checks: [],
									},
									item.label,
									item.property,
									item.pluginId === "folder-notes"
										? "Folder note name template"
										: item.property ===
											  "additionalSortspecFile"
											? "Additional sorting specification"
											: "Name of index note (Folder Notes support)",
								);
							}),
					);
			}
		});
		const health = auditCoordinatorHealth(
			this.host.runtimeCoordinatorState(),
			this.host.folderNoteConvention,
			this.host.readBookHealth(),
		);
		const container = setting.descEl.createDiv({
			cls: "root-books-health",
		});
		this.renderHealthRows(container, "Vault workflow", health.workflow);
		this.renderHealthRows(container, "Books", health.books);
		this.renderHealthRows(
			container,
			"Runtime coordination",
			health.runtime,
		);
		new Setting(container)
			.addButton((button) =>
				button
					.setButtonText("Open global settings note")
					.onClick(async () => {
						if (this.host.folderNoteConvention.issue) {
							new Notice(this.host.folderNoteConvention.issue);
							return;
						}
						const rootPath =
							this.host.folderNoteConvention.rootPath();
						const file =
							this.app.vault.getAbstractFileByPath(rootPath);
						if (file instanceof TFile)
							await this.app.workspace
								.getLeaf(false)
								.openFile(file);
						else
							new Notice(
								`The vault root does not contain ${rootPath}.`,
							);
					}),
			)
			.addButton((button) =>
				button.setButtonText("Recheck").onClick(() => this.update()),
			);
	}

	private openEditor(kind: WatchTargetKind, existing?: WatchedTarget): void {
		this.host.showDialog(
			new WatchEditorModal(
				this.app,
				this.host.watchProfiles,
				kind,
				existing ? watchTargetKey(existing) : undefined,
				() => this.update(),
			),
		);
	}

	private openProfileReview(load: () => Promise<ProfileReview>): void {
		this.host.showDialog(
			new ProfileReviewModal(
				this.app,
				this.host.watchProfiles,
				load,
				() => this.update(),
			),
		);
	}
	private renderPortableProfile(setting: Setting): void {
		const container = setting.descEl.createDiv({
			cls: "root-books-watch-profile",
		});
		container.createEl("p", {
			text: this.host.watchProfileHasOverride
				? "Using vault override: " + watchProfileDisplayPath(this.app)
				: "Using bundled defaults. Edits create " +
					watchProfileDisplayPath(this.app) +
					".",
		});
		new Setting(container)
			.setName("Import watch expectations")
			.setDesc(
				"Review Community Install Manager profiles before merging expectations into QWS.",
			)
			.addButton((button) =>
				button
					.setButtonText("Review import")
					.onClick(() =>
						this.openProfileReview(() =>
							this.host.watchProfiles.reviewImport(),
						),
					),
			);
		new Setting(container)
			.setName("Export watch expectations")
			.setDesc(
				"Review the destination profiles and exact-value counts. Other entries and pins stay intact.",
			)
			.addButton((button) =>
				button
					.setButtonText("Review export")
					.onClick(() =>
						this.openProfileReview(() =>
							this.host.watchProfiles.reviewExport(),
						),
					),
			);
		new Setting(container)
			.setName("Restore bundled watch profile")
			.setDesc(
				"Review the override scope first; a persisted recovery copy keeps the previous profile.",
			)
			.addButton((button) =>
				button
					.setButtonText("Review reset")
					.onClick(() =>
						this.openProfileReview(() =>
							this.host.watchProfiles.reviewReset(),
						),
					),
			);
		new Setting(container)
			.setName("Recover the previous watch profile")
			.setDesc(
				"Review the last Stop watching or reset recovery. A changed profile will not be overwritten.",
			)
			.addButton((button) =>
				button
					.setButtonText("Review recovery")
					.onClick(() =>
						this.openProfileReview(() =>
							this.host.watchProfiles.reviewRestore(),
						),
					),
			);
	}
}
