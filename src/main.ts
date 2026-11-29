import { Notice, Plugin } from "obsidian";
import type { Modal } from "obsidian";
import { readBookHealthCapability } from "./book-health-api";
import {
	CompanionHandoff,
	COMPANION_SERVICES,
	publishCoordinator,
	readCoordinatorFence,
} from "./companion-integration";
import type {
	CompanionService,
	CoordinatorApi,
	HandoffResult,
} from "./companion-integration";
import { isCompanionEnabled } from "./companion-settings";
import { FolderNoteConventionResolver } from "./folder-note-convention";
import { auditWatchTargets, loadWatchProfile } from "./integrations";
import { watchAuditIssueKeys } from "./integration-audit";
import { normalizePropertyOrder } from "./property-organizer";
import { RootBooksWorkspaceSettingTab } from "./settings";
import { SettingsNoteOrganizer } from "./settings-note-organizer";
import { ManagedPropertyMarker } from "./managed-property-marker";
import { GlobalDefaultsController } from "./global-defaults";
import { PORTABLE_PROPERTIES } from "./property-organizer";
import { PropertyPreferences } from "./property-preferences";
import { GlobalDefaultsModal } from "./defaults-modal";
import { DEFAULT_SETTINGS } from "./types";
import type {
	RootBooksWorkspaceSettings,
	RuntimeCoordinatorState,
	WatchedTarget,
} from "./types";
import { serviceSettingsAccess } from "./service-settings";
import { WatchAuditState } from "./watch-state";
import { CompatibleDiscoveryModal } from "./compatible-discovery";
import { openWorkspaceSyncPage } from "./integrations";
import { WatchProfileController } from "./profile-review";
const WATCH_AUDIT_INTERVAL_MS = 3000;
const OWNERS: { id: string; services: CompanionService[] }[] = [
	{ id: "book-workspace", services: ["book-appearance", "book-naming"] },
	{ id: "inherited-note-workflow", services: ["note-workflow"] },
];
export default class RootBooksWorkspacePlugin extends Plugin {
	settings: RootBooksWorkspaceSettings = structuredClone(DEFAULT_SETTINGS);
	watchTargets: WatchedTarget[] = [];
	watchProfileHasOverride = false;
	readonly folderNoteConvention = new FolderNoteConventionResolver(this.app);
	private initialized = false;
	private closing = false;
	readonly watchProfiles = new WatchProfileController(
		this.app,
		() => this.reloadWatchProfile(),
		() => {
			if (this.closing) throw new Error("The coordinator is stopping.");
		},
	);
	private readonly dialogs = new Set<Modal>();
	readonly propertyPreferences = new PropertyPreferences(
		this.settings,
		() => this.saveSettings(),
		() => this.applyPropertySettings(),
		() => {
			if (this.closing) throw new Error("Property tools are stopping.");
		},
	);
	readonly globalDefaults = new GlobalDefaultsController(
		this.app,
		this.folderNoteConvention,
		() => this.noteOrganizer?.currentProperties() ?? PORTABLE_PROPERTIES,
		() => {
			if (this.closing || !this.initialized)
				throw new Error(
					"Property tools are not running yet. Reopen after workspace startup.",
				);
		},
	);
	private noteOrganizer: SettingsNoteOrganizer | null = null;
	private propertyMarker: ManagedPropertyMarker | null = null;
	private watchProfileLoadError: string | null = null;
	private previousWatchIssueKeys = new Set<string>();
	private watchAuditRunning = false;
	private settingsSave: Promise<void> = Promise.resolve();
	private settingsTab: RootBooksWorkspaceSettingTab | null = null;
	private readonly watchState = new WatchAuditState(() =>
		this.settingsTab?.refreshMetadata(),
	);
	watchAuditSnapshot() {
		return this.watchState.current();
	}
	private settingsOwnershipKey = "";
	readonly companionResults = new Map<string, HandoffResult>();
	private readonly companionHandoff = new CompanionHandoff();
	private closeCoordinatorFence:
		((draining: Promise<void>) => void) | undefined;
	readonly compatiblePluginCoordinatorApi: CoordinatorApi = {
		apiVersion: 1,
		adopt: async (api, id, services) => {
			try {
				const result = await this.companionHandoff.adopt(
					api,
					id,
					services,
				);
				this.companionResults.set(id, result);
				return result;
			} finally {
				this.refreshSettingsOwnership();
			}
		},
		release: async (api) => {
			try {
				return await this.companionHandoff.release(api);
			} finally {
				this.refreshSettingsOwnership();
			}
		},
	};
	private refreshSettingsOwnership(): void {
		if (this.closing) return;
		const key = JSON.stringify(
			COMPANION_SERVICES.map((service) =>
				this.serviceSettingsAccess(service),
			),
		);
		if (key === this.settingsOwnershipKey) return;
		this.settingsOwnershipKey = key;
		this.settingsTab?.refreshMetadata();
	}
	serviceSettingsAccess(service: CompanionService) {
		const id =
			service === "note-workflow"
				? "inherited-note-workflow"
				: "book-workspace";
		return serviceSettingsAccess(
			this.companionHandoff,
			service,
			this.companionResults.get(id),
		);
	}
	companionOwnership() {
		return (
			[
				["book-appearance", "Book appearance"],
				["book-naming", "Settings-note filenames"],
				["note-workflow", "Note workflow"],
			] as const
		).map(([service, label]) => ({
			service,
			label,
			message: this.serviceSettingsAccess(service).message,
			candidates: this.companionHandoff.isConflicted(service)
				? this.companionHandoff
						.candidates(service)
						.map((api) => api.pluginId)
				: [],
		}));
	}
	readBookHealth() {
		return readBookHealthCapability(
			this.companionHandoff.provider("book-appearance"),
		);
	}
	async onload(): Promise<void> {
		await readCoordinatorFence()?.draining;
		await this.loadSettings();
		this.closeCoordinatorFence = publishCoordinator(
			this.compatiblePluginCoordinatorApi,
		);
		try {
			await this.folderNoteConvention.refreshAppliedConvention(true);
		} catch (error) {
			new Notice("Settings-note tools are paused: " + String(error));
		}
		this.settingsTab = new RootBooksWorkspaceSettingTab(this.app, this);
		this.addSettingTab(this.settingsTab);
		this.addCommand({
			id: "open-monitoring",
			name: "Open monitoring",
			callback: () => {
				if (this.closing) return;
				void openWorkspaceSyncPage(this.app, "monitoring").then(
					(opened) => {
						if (!opened && !this.closing)
							new Notice(
								"Open Quartz Workspace Sync settings and choose Monitoring.",
							);
					},
				);
			},
		});
		this.addCommand({
			id: "arrange-shared-properties",
			name: "Arrange shared properties",
			callback: () => this.openCompatiblePlugins("order"),
		});
		this.addCommand({
			id: "browse-compatible-plugins",
			name: "Browse compatible plugins",
			callback: () => this.openCompatiblePlugins("discover"),
		});
		this.app.workspace.onLayoutReady(
			() =>
				void this.initialize().catch(
					(error) =>
						new Notice(
							"Workspace monitoring could not start: " +
								String(error),
						),
				),
		);
	}
	private startPropertyTools(): void {
		this.noteOrganizer = new SettingsNoteOrganizer(
			this,
			this.folderNoteConvention,
			this.settings,
		);
		this.noteOrganizer.start();
		this.propertyMarker = new ManagedPropertyMarker(
			this,
			this.folderNoteConvention,
		);
		this.propertyMarker.start();
	}
	private async initialize(): Promise<void> {
		if (this.initialized || this.closing) return;
		this.initialized = true;
		this.startPropertyTools();
		await this.reconcileCompanions();
		if (this.closing) return;
		if (this.watchProfileLoadError)
			new Notice(this.watchProfileLoadError, 10000);
		if (this.settings.exportWatchProfileOnStartup) {
			try {
				const review = await this.watchProfiles.reviewExport();
				const result = await this.watchProfiles.apply(review, () => {
					if (this.closing)
						throw new Error("The coordinator is stopping.");
				});
				if (result.reloadWarning) new Notice(result.reloadWarning);
			} catch (error) {
				new Notice(
					"Could not export the Community Install Manager profile: " +
						String(error),
					10000,
				);
			}
		}
		await this.startWatchAuditMonitoring();
	}
	private async reconcileCompanions(): Promise<void> {
		if (this.closing) return;
		const manager = (
			this.app as typeof this.app & {
				plugins?: {
					plugins?: Record<string, unknown>;
					manifests?: Record<string, unknown>;
				};
			}
		).plugins;
		for (const definition of OWNERS) {
			if (isCompanionEnabled(this.app, definition.id)) {
				let api: unknown;
				try {
					const plugin = manager?.plugins?.[definition.id];
					const descriptor =
						plugin && typeof plugin === "object"
							? Object.getOwnPropertyDescriptor(
									plugin,
									"compatiblePluginApi",
								)
							: undefined;
					api =
						descriptor && "value" in descriptor
							? descriptor.value
							: undefined;
				} catch {
					api = undefined;
				}
				this.companionResults.set(
					definition.id,
					await this.companionHandoff.adopt(
						api,
						definition.id,
						definition.services,
					),
				);
			} else {
				const result = await this.companionHandoff.markAbsent(
					definition.id,
					definition.services,
					manager?.manifests &&
						Object.hasOwn(manager.manifests, definition.id)
						? "disabled"
						: "missing",
				);
				this.companionResults.set(definition.id, result);
			}
		}
		this.refreshSettingsOwnership();
	}
	runtimeCoordinatorState(): RuntimeCoordinatorState {
		const workflow = this.serviceSettingsAccess("note-workflow");
		const book = this.serviceSettingsAccess("book-appearance");
		return {
			initialized: this.initialized,
			newNotePipeline: workflow.state === "companion",
			filenameDateSync: workflow.state === "companion",
			folderTitleSync: workflow.state === "companion",
			sorting: workflow.state === "companion",
			bookDecorations: book.state === "companion",
			...(workflow.state === "companion"
				? { noteWorkflowProvider: workflow.name }
				: {}),
			...(book.state === "companion"
				? { bookAppearanceProvider: book.name }
				: {}),
		};
	}
	async chooseCompanionProvider(
		service: CompanionService,
		id: string,
	): Promise<void> {
		if (this.closing) throw new Error("The coordinator is stopping.");
		const candidate = this.companionHandoff
			.candidates(service)
			.find((api) => api.pluginId === id);
		if (!candidate)
			throw new Error(
				"This provider is no longer available. Reopen settings.",
			);
		const result = await this.companionHandoff.chooseProvider(
			candidate,
			candidate.services,
		);
		this.companionResults.set(id, result);
		this.refreshSettingsOwnership();
		if (result.state !== "companion") throw new Error(result.message);
	}
	async saveSettings(): Promise<void> {
		if (this.closing) throw new Error("The coordinator is stopping.");
		const snapshot = structuredClone(this.settings);
		const saved = this.settingsSave
			.catch(() => undefined)
			.then(() => this.saveData(snapshot));
		this.settingsSave = saved;
		await saved;
	}
	async applyPropertySettings(): Promise<void> {
		await this.noteOrganizer?.applyToAll();
		this.propertyMarker?.refresh();
	}
	showDialog<T extends Modal>(modal: T): void {
		if (this.closing) return;
		this.dialogs.add(modal);
		const close = modal.onClose.bind(modal) as () => void;
		modal.onClose = () => {
			this.dialogs.delete(modal);
			close();
		};
		modal.open();
	}
	openGlobalDefaults(): void {
		this.showDialog(new GlobalDefaultsModal(this.app, this.globalDefaults));
	}
	openCompatiblePlugins(view: "discover" | "order" = "discover"): void {
		this.showDialog(
			new CompatibleDiscoveryModal(
				this.app,
				this.settings.propertyOrder,
				(order, assertActive) =>
					this.propertyPreferences.setOrder(order, assertActive),
				view,
			),
		);
	}
	private async reloadWatchProfile(): Promise<void> {
		const profile = await loadWatchProfile(this.app);
		const changed =
			JSON.stringify([
				this.watchTargets,
				this.watchProfileHasOverride,
				this.watchProfileLoadError,
			]) !==
			JSON.stringify([
				profile.profile.targets,
				profile.hasOverride,
				profile.error ?? null,
			]);
		this.watchTargets = profile.profile.targets;
		this.watchProfileHasOverride = profile.hasOverride;
		this.watchProfileLoadError = profile.error ?? null;
		if (changed)
			this.watchState.setProfile(
				this.watchTargets,
				this.watchProfileLoadError,
			);
	}
	private notifyAboutWatchIssues(
		audits: Awaited<ReturnType<typeof auditWatchTargets>>,
		live = false,
	): void {
		const problems = audits.filter((audit) => !audit.configured);
		if (problems.length === 0) return;
		const names = problems
			.slice(0, 3)
			.map((audit) => audit.name)
			.join(", ");
		const remainder = problems.length - 3;
		new Notice(
			live
				? `Quartz Workspace Sync detected a watched-state change: ${names}${remainder > 0 ? ` and ${remainder} more` : ""} ${problems.length === 1 ? "needs" : "need"} attention. Open its settings for details.`
				: `Quartz Workspace Sync found ${problems.length} watched target${problems.length === 1 ? "" : "s"} needing attention: ${names}${remainder > 0 ? ` and ${remainder} more` : ""}. Open its settings for details.`,
			10000,
		);
	}
	private issueKeys(
		audits: Awaited<ReturnType<typeof auditWatchTargets>>,
	): Set<string> {
		return new Set(audits.flatMap((audit) => watchAuditIssueKeys(audit)));
	}
	private async startWatchAuditMonitoring(): Promise<void> {
		const receipt = this.watchState.begin();
		try {
			const audits = await auditWatchTargets(this.app, this.watchTargets);
			if (!this.closing && this.watchState.succeed(receipt, audits)) {
				this.previousWatchIssueKeys = this.issueKeys(audits);
				if (this.settings.notifyOnAuditIssues)
					this.notifyAboutWatchIssues(audits);
			}
		} catch (error) {
			this.watchState.fail(receipt, error);
		}
		if (this.closing) return;
		this.registerInterval(
			window.setInterval(
				() => void this.pollWatchAudit(),
				WATCH_AUDIT_INTERVAL_MS,
			),
		);
	}
	private async pollWatchAudit(): Promise<void> {
		if (this.watchAuditRunning || this.closing) return;
		this.watchAuditRunning = true;
		const receipt = this.watchState.begin();
		try {
			if (this.initialized && !this.closing) {
				const before = JSON.stringify([
					this.folderNoteConvention.issue,
					this.folderNoteConvention.snapshot(),
				]);
				try {
					await this.folderNoteConvention.refreshAppliedConvention(
						true,
					);
				} catch {
					/* Surface the current record error without stopping watch audits. */
				}
				if (
					before !==
					JSON.stringify([
						this.folderNoteConvention.issue,
						this.folderNoteConvention.snapshot(),
					])
				)
					this.propertyMarker?.refresh();
				await this.reconcileCompanions();
			}
			const audits = await auditWatchTargets(this.app, this.watchTargets);
			if (this.closing || !this.watchState.succeed(receipt, audits))
				return;
			const currentIssueKeys = this.issueKeys(audits);
			const newlyProblematic = audits.filter((audit) =>
				watchAuditIssueKeys(audit).some(
					(key) => !this.previousWatchIssueKeys.has(key),
				),
			);
			this.previousWatchIssueKeys = currentIssueKeys;
			if (
				this.settings.notifyOnAuditIssues &&
				newlyProblematic.length > 0
			)
				this.notifyAboutWatchIssues(newlyProblematic, true);
		} catch (error) {
			this.watchState.fail(receipt, error);
		} finally {
			this.watchAuditRunning = false;
		}
	}
	async recheckWatches(): Promise<void> {
		if (this.closing) return;
		await this.reloadWatchProfile();
		await this.pollWatchAudit();
	}
	private async loadSettings(): Promise<void> {
		const raw: unknown = await this.loadData();
		if (
			raw !== null &&
			raw !== undefined &&
			(!raw ||
				typeof raw !== "object" ||
				Array.isArray(raw) ||
				(raw as Record<string, unknown>).schemaVersion !== 7)
		)
			throw new Error(
				"Unsupported Quartz Workspace Sync settings schema. Use current schemaVersion 7 settings.",
			);
		const stored = (raw ?? {}) as Partial<RootBooksWorkspaceSettings>;
		Object.assign(this.settings, {
			schemaVersion: 7,
			notifyOnAuditIssues:
				typeof stored.notifyOnAuditIssues === "boolean"
					? stored.notifyOnAuditIssues
					: true,
			exportWatchProfileOnStartup:
				stored.exportWatchProfileOnStartup === true,
			propertyPosition:
				stored.propertyPosition === "top" ? "top" : "bottom",
			propertyOrder: normalizePropertyOrder(stored.propertyOrder),
			completeGlobalProperties: stored.completeGlobalProperties === true,
		});
		await this.reloadWatchProfile();
	}
	onunload(): void {
		this.closing = true;
		this.watchState.stop();
		this.settingsTab?.dispose();
		for (const modal of [...this.dialogs]) modal.close();
		const draining = Promise.all([
			this.companionHandoff.shutdown(),
			this.noteOrganizer?.dispose(),
			this.globalDefaults.dispose(),
			this.propertyPreferences.drain(),
			this.watchProfiles.dispose(),
			this.settingsSave,
		]).then(() => undefined);
		this.closeCoordinatorFence?.(draining);
		void draining.catch((error) =>
			console.warn(
				"Could not drain workspace coordination during shutdown",
				error,
			),
		);
		this.propertyMarker?.dispose();
	}
}
