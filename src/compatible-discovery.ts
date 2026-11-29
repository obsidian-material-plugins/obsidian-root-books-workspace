import {
	ButtonComponent,
	DropdownComponent,
	Modal,
	Notice,
	SearchComponent,
	Setting,
} from "obsidian";
import type { App } from "obsidian";
import { realpath } from "node:fs/promises";
import {
	compatibleSettings,
	compatibleCapabilities,
} from "./compatible-catalog";
import type { CompatibleProvider } from "./compatible-catalog";
import {
	enableWatchedTarget,
	openCommunityPluginInstallPage,
	openTargetSettings,
	pluginEnabled,
} from "./integrations";
import { normalizePropertyOrder } from "./property-organizer";
import {
	quartzLinkStorageKey,
	readQuartzProject,
	readSavedQuartzLink,
	suggestQuartzConfig,
} from "./quartz-project";
import type { QuartzProjectStatus } from "./quartz-project";
import { compatibleCatalogSession } from "./catalog-store";
import { LOCAL_CAPABILITIES } from "./local-capabilities";
import {
	effectivePropertyDescriptors,
	portablePropertyMetadata,
} from "./property-metadata";
import {
	capabilityLabel,
	summarizeProviderStates,
} from "./discovery-presentation";
import { renderPropertyOrderEditor } from "./property-order-editor";
import { reopenInOriginWindow } from "./modal-return";

interface DesktopDialog {
	dialog?: {
		showOpenDialog(
			options: object,
		): Promise<{ canceled: boolean; filePaths: string[] }>;
	};
}
async function chooseConfig(): Promise<string | null> {
	const electron = window.require?.("electron") as
		{ remote?: DesktopDialog } | undefined;
	const remote =
		electron?.remote ??
		(window.require?.("@electron/remote") as DesktopDialog | undefined);
	const selected = await remote?.dialog?.showOpenDialog({
		title: "Choose quartz.config.yaml",
		properties: ["openFile"],
		filters: [{ name: "Quartz configuration", extensions: ["yaml"] }],
	});
	return selected && !selected.canceled
		? (selected.filePaths[0] ?? null)
		: null;
}

export class CompatibleDiscoveryModal extends Modal {
	private active = false;
	private returning = false;
	private sequence = 0;
	private view: "connection" | "discover" | "order" = "connection";
	private vaultPath = "";
	private configPath = "";
	private project: QuartzProjectStatus | null = null;
	private connectionMessage = "";
	private confirmationPath = "";
	private changingConnection = false;
	private query = "";
	private searchSelection: [number | null, number | null] = [0, 0];
	private hostFilter = "all";
	private installedOnly = false;
	private scrollPosition = 0;
	private orderScrollPosition = 0;
	private focusControl = "";
	private readonly expanded = new Set<string>();
	private order: string[];
	private readonly savedOrder: string[];
	private refreshing = false;
	private readonly catalog = compatibleCatalogSession();
	private get providers() {
		return this.catalog.current().registry.providers;
	}
	private get entries() {
		return compatibleSettings(this.catalog.current().registry);
	}

	constructor(
		app: App,
		currentOrder: readonly string[],
		private readonly applyOrder: (
			order: string[],
			assertActive: () => void,
		) => Promise<void>,
		private readonly initialView: "discover" | "order" = "discover",
	) {
		super(app);
		const properties = portablePropertyMetadata(
			effectivePropertyDescriptors(this.catalog.current().registry),
		);
		this.order = normalizePropertyOrder(currentOrder, properties).filter(
			(key) => properties.some((property) => property.key === key),
		);
		this.savedOrder = [...this.order];
	}
	onOpen(): void {
		this.active = true;
		this.modalEl.addClass("root-books-compatible-discovery");
		if (this.returning) {
			this.returning = false;
			void this.renderCatalog();
		} else if (this.initialView === "order") this.renderOrder();
		else void this.initializeConnection();
	}
	private layout(view: "connection" | "discover" | "order"): {
		body: HTMLElement;
		footer: HTMLElement;
	} {
		this.view = view;
		this.modalEl.dataset.discoveryView = view;
		this.setTitle(
			view === "connection"
				? "Connect Quartz"
				: view === "order"
					? "Arrange shared properties"
					: "Compatible plugins",
		);
		this.contentEl.empty();
		const body = this.contentEl.createDiv({
			cls: "root-books-discovery-body",
		});
		const footer = this.contentEl.createDiv({
			cls: "root-books-discovery-footer",
		});
		return { body, footer };
	}
	private rememberScroll(): void {
		const body = this.contentEl.querySelector<HTMLElement>(
			".root-books-discovery-body",
		);
		if (this.view === "discover")
			this.scrollPosition = body?.scrollTop ?? this.scrollPosition;
		if (this.view === "order")
			this.orderScrollPosition =
				body?.scrollTop ?? this.orderScrollPosition;
	}
	private markControl(element: HTMLElement, id: string): void {
		element.dataset.discoveryControl = id;
	}
	private restoreFocus(): void {
		if (!this.focusControl) return;
		const element = Array.from(
			this.contentEl.querySelectorAll<HTMLElement>(
				"[data-discovery-control]",
			),
		).find((item) => item.dataset.discoveryControl === this.focusControl);
		element?.focus({ preventScroll: true });
		if (
			element?.tagName === "INPUT" &&
			element.getAttribute("type") === "search"
		) {
			const input = element as HTMLInputElement;
			input.setSelectionRange(
				this.searchSelection[0],
				this.searchSelection[1],
			);
		}
		this.focusControl = "";
	}
	private tabs(body: HTMLElement, selected: "discover" | "order"): void {
		const tabs = body.createDiv({
			cls: "root-books-discovery-tabs",
			attr: { role: "tablist", "aria-label": "Compatible plugins" },
		});
		for (const [id, label] of [
			["discover", "Discover"],
			["order", "Property order"],
		] as const) {
			const button = new ButtonComponent(tabs)
				.setButtonText(label)
				.onClick(() => {
					this.rememberScroll();
					this.focusControl = `tab:${id}`;
					if (id === "order") this.renderOrder();
					else void this.renderCatalog();
				});
			this.markControl(button.buttonEl, `tab:${id}`);
			button.buttonEl.setAttribute("role", "tab");
			button.buttonEl.setAttribute(
				"aria-selected",
				String(id === selected),
			);
			button.buttonEl.tabIndex = id === selected ? 0 : -1;
			button.buttonEl.addEventListener("keydown", (event) => {
				if (
					!["ArrowLeft", "ArrowRight", "Home", "End"].includes(
						event.key,
					)
				)
					return;
				event.preventDefault();
				this.rememberScroll();
				const next =
					event.key === "Home"
						? "discover"
						: event.key === "End"
							? "order"
							: selected === "discover"
								? "order"
								: "discover";
				this.focusControl = `tab:${next}`;
				if (next === "order") this.renderOrder();
				else void this.renderCatalog();
			});
		}
	}
	private async initializeConnection(): Promise<void> {
		const sequence = ++this.sequence;
		const { body } = this.layout("connection");
		body.createEl("p", {
			text: "Checking for a saved Quartz project…",
			attr: { role: "status" },
		});
		try {
			const adapter = this.app.vault
				.adapter as typeof this.app.vault.adapter & {
				getBasePath?: () => string;
			};
			if (!adapter.getBasePath)
				throw new Error(
					"Local project status is unavailable in this vault.",
				);
			this.vaultPath = await realpath(adapter.getBasePath());
			const saved = readSavedQuartzLink(
				window.localStorage,
				this.vaultPath,
			);
			if (saved) {
				this.configPath = saved.configPath;
				const project = await readQuartzProject(
					saved.configPath,
					this.vaultPath,
					this.providers,
					saved.verification === "user-confirmed",
				);
				if (!this.active || sequence !== this.sequence) return;
				this.project = project;
			} else
				this.configPath =
					(await suggestQuartzConfig(this.vaultPath)) ?? "";
		} catch (error) {
			this.connectionMessage =
				error instanceof Error ? error.message : String(error);
		}
		if (this.active && sequence === this.sequence) this.renderConnection();
	}
	private renderConnection(): void {
		++this.sequence;
		const { body, footer } = this.layout("connection");
		body.createEl("p", {
			text: "Check which compatible plugins are installed on your site.",
			cls: "root-books-discovery-muted",
		});
		if (this.project?.link) {
			const summary = body.createDiv({
				cls: "root-books-connection-summary",
			});
			summary.createEl("h3", { text: "Saved Quartz project" });
			summary.createEl("p", {
				text:
					this.project.link.verification === "default-content"
						? "Linked · content verified"
						: "Linked · vault confirmed by you",
				cls: "root-books-discovery-status",
			});
			summary.createEl("p", {
				text: "Your saved connection is ready.",
				cls: "root-books-discovery-muted",
			});
			new ButtonComponent(body)
				.setButtonText("Continue to plugins")
				.setCta()
				.onClick(() => {
					void this.renderCatalog();
				})
				.buttonEl.addClass("root-books-connection-continue");
			const actions = body.createDiv({
				cls: "root-books-discovery-actions",
			});
			new ButtonComponent(actions)
				.setButtonText("Change project")
				.onClick(() => {
					this.changingConnection = !this.changingConnection;
					this.renderConnection();
				});
			new ButtonComponent(actions)
				.setButtonText("Disconnect")
				.onClick(() => {
					window.localStorage.removeItem(
						quartzLinkStorageKey(this.vaultPath),
					);
					this.project = null;
					this.confirmationPath = "";
					this.connectionMessage =
						"Disconnected. Quartz status will be unknown.";
					this.renderConnection();
				});
			const details = body.createEl("details", {
				cls: "root-books-connection-details",
			});
			details.createEl("summary", { text: "Project details" });
			details.createEl("p", { text: this.project.link.configPath });
			new ButtonComponent(details)
				.setButtonText("Refresh local status")
				.onClick(() => {
					void this.refreshStatus(true);
				});
		}
		if (this.connectionMessage)
			body.createEl("p", {
				text: this.connectionMessage,
				attr: { role: "status" },
				cls: "root-books-discovery-message",
			});
		if (
			this.vaultPath &&
			(!this.project?.link || this.changingConnection)
		) {
			const field = body.createEl("label", {
				cls: "root-books-discovery-field",
			});
			field.createSpan({ text: "Quartz configuration" });
			const input = field.createEl("input", {
				type: "text",
				attr: { placeholder: "Path to quartz.config.yaml" },
			});
			input.value = this.configPath;
			input.addEventListener("input", () => {
				this.configPath = input.value;
			});
			const actions = body.createDiv({
				cls: "root-books-discovery-actions",
			});
			new ButtonComponent(actions)
				.setButtonText("Choose file")
				.onClick(async () => {
					try {
						const selected = await chooseConfig();
						if (selected && this.active) {
							this.configPath = selected;
							this.renderConnection();
						}
					} catch (error) {
						new Notice(
							`Could not open the file chooser: ${String(error)}. Enter the path above.`,
						);
					}
				});
			new ButtonComponent(actions)
				.setButtonText("Read installation status")
				.onClick(async () => {
					await this.connect(false);
				});
			body.createEl("p", {
				text: "Reads configuration, lockfile, and relevant plugin manifests after you select Read installation status. A suggested path has only been checked for existence.",
				cls: "root-books-discovery-muted",
			});
			if (this.project?.needsConfirmation) {
				body.createEl("p", {
					text: "This project has no default content directory. Confirm that its build uses this vault before reading plugin status.",
				});
				new ButtonComponent(body)
					.setButtonText(
						"Confirm this project builds from this vault",
					)
					.onClick(() => {
						void this.connect(true);
					});
			}
		}
		new ButtonComponent(footer)
			.setButtonText("Use Obsidian only")
			.onClick(() => {
				this.project = null;
				void this.renderCatalog();
			});
		footer.createEl("p", {
			text: "The project stays unchanged. Its link stays on this device.",
			cls: "root-books-discovery-muted",
		});
	}
	private async connect(confirm: boolean): Promise<void> {
		const sequence = ++this.sequence;
		try {
			if (confirm && this.confirmationPath !== this.configPath)
				throw new Error(
					"The selected path changed. Read installation status again before confirming its vault link.",
				);
			const project = await readQuartzProject(
				this.configPath,
				this.vaultPath,
				this.providers,
				confirm,
			);
			if (!this.active || sequence !== this.sequence) return;
			this.project = project;
			this.confirmationPath = project.needsConfirmation
				? this.configPath
				: "";
			this.connectionMessage = "";
			if (project.link) {
				window.localStorage.setItem(
					quartzLinkStorageKey(this.vaultPath),
					JSON.stringify(project.link),
				);
				this.changingConnection = false;
			}
		} catch (error) {
			if (sequence === this.sequence) {
				this.project = null;
				this.connectionMessage =
					error instanceof Error ? error.message : String(error);
			}
		}
		if (this.active && sequence === this.sequence) this.renderConnection();
	}

	private async obsidianStatus(
		provider: CompatibleProvider,
	): Promise<"missing" | "enabled" | "disabled" | "unknown"> {
		if (
			provider.installation.kind !== "obsidian-community" ||
			!("id" in provider.installation) ||
			!provider.installation.id
		)
			return "unknown";
		const id = provider.installation.id;
		try {
			const file = `${this.app.vault.configDir}/plugins/${id}/manifest.json`;
			if (!(await this.app.vault.adapter.exists(file)))
				return pluginEnabled(this.app, id) ? "unknown" : "missing";
			const manifest: unknown = JSON.parse(
				await this.app.vault.adapter.read(file),
			);
			if (
				!manifest ||
				typeof manifest !== "object" ||
				!("id" in manifest) ||
				manifest.id !== id
			)
				return "unknown";
			return pluginEnabled(this.app, id) ? "enabled" : "disabled";
		} catch {
			return "unknown";
		}
	}

	private async renderCatalog(): Promise<void> {
		this.view = "discover";
		const sequence = ++this.sequence;
		const obsidian = new Map<string, string>();
		await Promise.all(
			this.providers
				.filter((provider) => provider.host === "obsidian")
				.map(async (provider) => {
					obsidian.set(
						provider.id,
						await this.obsidianStatus(provider),
					);
				}),
		);
		if (!this.active || sequence !== this.sequence) return;
		const { body, footer } = this.layout("discover");
		this.tabs(body, "discover");
		const catalog = this.catalog.current();
		const toolbar = body.createDiv({ cls: "root-books-discovery-toolbar" });
		toolbar.createSpan({
			text: `${catalog.source === "bundled" ? "Bundled catalog" : catalog.source === "cached" ? "Saved catalog" : "Refreshed catalog"} · Offline ready`,
			cls: "root-books-discovery-muted",
		});
		new ButtonComponent(toolbar)
			.setButtonText(
				this.project?.link ? "Quartz linked" : "Connect Quartz",
			)
			.onClick(() => {
				this.rememberScroll();
				this.renderConnection();
			});
		new ButtonComponent(toolbar)
			.setButtonText(this.refreshing ? "Refreshing…" : "Refresh catalog")
			.setTooltip("Download the reviewed catalog from GitHub")
			.setDisabled(this.refreshing)
			.onClick(() => {
				this.rememberScroll();
				void this.refreshCatalog();
			});
		const evidence = body.createEl("details", {
			cls: "root-books-catalog-evidence",
		});
		evidence.open = this.expanded.has("catalog-details");
		evidence.addEventListener("toggle", () => {
			if (evidence.open) this.expanded.add("catalog-details");
			else this.expanded.delete("catalog-details");
		});
		evidence.createEl("summary", { text: "Catalog details" });
		evidence.createEl("p", {
			text: `Revision ${catalog.registry.revision} · ${catalog.registry.publishedOn}${catalog.message ? `. ${catalog.message}` : ""}`,
		});
		evidence.createEl("p", {
			text: `Last successful refresh this session: ${catalog.lastSuccessAt === null ? "None; the catalog date above describes its contents" : new Date(catalog.lastSuccessAt).toLocaleString()}. Latest attempt: ${catalog.lastAttemptAt === null ? "None" : new Date(catalog.lastAttemptAt).toLocaleString()}.${catalog.error ? " Latest refresh error: " + catalog.error : ""}`,
		});
		const filters = body.createDiv({ cls: "root-books-discovery-filters" });
		const searchLabel = filters.createEl("label", {
			cls: "root-books-discovery-field root-books-discovery-search",
		});
		searchLabel.createSpan({ text: "Search" });
		const search = new SearchComponent(searchLabel)
			.setPlaceholder("Search plugins")
			.setValue(this.query)
			.onChange((value) => {
				this.query = value;
				this.searchSelection = [
					search.inputEl.selectionStart,
					search.inputEl.selectionEnd,
				];
				this.focusControl = "search";
				this.scrollPosition = 0;
				void this.renderCatalog();
			});
		search.inputEl.setAttribute(
			"aria-label",
			"Search compatible plugins and capabilities",
		);
		this.markControl(search.inputEl, "search");
		const host = filters.createEl("label", {
			cls: "root-books-discovery-field",
		});
		host.createSpan({ text: "Host" });
		const hosts = new DropdownComponent(host)
			.addOption("all", "All hosts")
			.addOption("obsidian", "Obsidian")
			.addOption("quartz", "Quartz")
			.setValue(this.hostFilter)
			.onChange((value) => {
				this.hostFilter = value;
				this.focusControl = "host";
				this.scrollPosition = 0;
				void this.renderCatalog();
			});
		this.markControl(hosts.selectEl, "host");
		const show = filters.createEl("label", {
			cls: "root-books-discovery-field",
		});
		show.createSpan({ text: "Show" });
		const shown = new DropdownComponent(show)
			.addOption("all", "All plugins")
			.addOption("installed", "Installed only")
			.setValue(this.installedOnly ? "installed" : "all")
			.onChange((value) => {
				this.installedOnly = value === "installed";
				this.focusControl = "show";
				this.scrollPosition = 0;
				void this.renderCatalog();
			});
		this.markControl(shown.selectEl, "show");
		const countLabel = body.createEl("p", {
			cls: "root-books-discovery-muted",
			attr: { role: "status" },
		});
		const list = body.createDiv({
			cls: "root-books-compatible-cards",
			attr: { "aria-label": "Compatible capabilities" },
		});
		const orderedSettings = [
			...new Set([
				...this.order,
				...this.entries.map((entry) => entry.key),
			]),
		].flatMap((key) => this.entries.filter((entry) => entry.key === key));
		let count = 0;
		for (const local of LOCAL_CAPABILITIES) {
			const manager = this.app as App & {
				plugins?: { manifests?: Record<string, unknown> };
				setting?: { pluginTabs?: { id: string }[] };
			};
			const installed = Boolean(
				manager.plugins?.manifests?.[local.pluginId],
			);
			if (
				this.hostFilter === "quartz" ||
				this.providers.some(
					(provider) =>
						provider.host === "obsidian" &&
						provider.installation.kind === "obsidian-community" &&
						provider.installation.id === local.pluginId,
				) ||
				(this.installedOnly && !installed) ||
				!`${local.name} ${local.description} ${local.keys.join(" ")}`
					.toLowerCase()
					.includes(this.query.toLowerCase().trim())
			)
				continue;
			count++;
			const card = list.createEl("details", {
				cls: "root-books-capability-card",
			});
			card.open = this.expanded.has(local.pluginId);
			card.addEventListener("toggle", () => {
				if (card.open) this.expanded.add(local.pluginId);
				else this.expanded.delete(local.pluginId);
			});
			card.createEl("summary", {
				text: `${local.name} · Plugin shortcut`,
			});
			card.createEl("p", { text: local.description });
			card.createEl("p", {
				text: `Properties: ${local.keys.join(", ")}. This catalog snapshot has no reviewed entry for this plugin.`,
			});
			if (
				installed &&
				manager.setting?.pluginTabs?.some(
					(tab) => tab.id === local.pluginId,
				)
			) {
				const button = new ButtonComponent(card);
				const controlId = `local:${local.pluginId}`;
				this.markControl(button.buttonEl, controlId);
				button.setButtonText(`Open ${local.name}`).onClick(() => {
					this.rememberScroll();
					this.expanded.add(local.pluginId);
					this.focusControl = controlId;
					const origin = this.modalEl.ownerDocument.defaultView;
					this.close();
					openTargetSettings(
						this.app,
						{
							kind: "community-plugin",
							id: local.pluginId,
							name: local.name,
							purpose: local.description,
							requireEnabled: false,
							checks: [],
						},
						undefined,
						`local:${local.pluginId}`,
						() => {
							void reopenInOriginWindow(
								origin && !origin.closed ? origin : window,
								() => {
									this.returning = true;
									this.open();
								},
							);
						},
					);
				});
			}
		}
		for (const entry of [
			...orderedSettings,
			...compatibleCapabilities(catalog.registry),
		]) {
			const label =
				entry.key === null ? entry.name : capabilityLabel(entry.key);
			const providers = this.providers.filter(
				(provider) =>
					entry.providerIds.includes(provider.id) &&
					(this.hostFilter === "all" ||
						provider.host === this.hostFilter),
			);
			if (
				!providers.length ||
				(this.installedOnly &&
					!providers.some((provider) =>
						provider.host === "obsidian"
							? ["enabled", "disabled"].includes(
									obsidian.get(provider.id) ?? "",
								)
							: this.project?.providers[provider.id]
									?.filesPresent,
					))
			)
				continue;
			if (
				!`${label} ${entry.key ?? ""} ${entry.description} ${entry.ownerContract} ${providers.map((provider) => provider.name).join(" ")}`
					.toLowerCase()
					.includes(this.query.toLowerCase().trim())
			)
				continue;
			count++;
			const card = list.createEl("details", {
				cls: "root-books-compatible-card",
			});
			card.dataset.compatibleCard = entry.id;
			card.open = this.expanded.has(entry.id);
			card.addEventListener("toggle", () => {
				if (card.open) this.expanded.add(entry.id);
				else this.expanded.delete(entry.id);
			});
			const summary = card.createEl("summary");
			this.markControl(summary, `card:${entry.id}`);
			const heading = summary.createDiv({
				cls: "root-books-capability-heading",
			});
			heading.createSpan({
				text: label,
				cls: "root-books-capability-name",
			});
			if (entry.key) heading.createEl("code", { text: entry.key });
			heading.createSpan({
				text: "Details",
				cls: "root-books-capability-details-label",
			});
			summary.createEl("p", {
				text:
					entry.key === "exercise-preview-size-limit"
						? "Limit the size of projects shown in previews."
						: entry.key === "sorting-spec"
							? "Use Custom Sort rules in each host."
							: entry.description.split(/(?<=\.)\s/)[0],
			});
			const statuses = summary.createDiv({
				cls: "root-books-capability-statuses",
			});
			for (const host of ["obsidian", "quartz"] as const) {
				const group = providers.filter(
					(provider) => provider.host === host,
				);
				if (!group.length) continue;
				const state = summarizeProviderStates(
					group.map((provider) =>
						host === "obsidian"
							? (obsidian.get(provider.id) ?? "unknown")
							: (this.project?.providers[provider.id]?.state ??
								"unknown"),
					),
				);
				statuses.createSpan({
					text: `${host === "obsidian" ? "Obsidian" : "Quartz"} · ${state}`,
				});
			}
			const details = card.createDiv({
				cls: "root-books-capability-content",
			});
			details.createEl("p", { text: entry.description });
			details.createEl("p", {
				text: `${entry.availableIn} · ${entry.scope} · ${entry.ownerContract}/v${entry.ownerVersion}`,
				cls: "root-books-discovery-muted",
			});
			if (entry.key === null)
				details.createEl("p", {
					text:
						entry.scope === "runtime"
							? "Runtime feature · no settings-note property to arrange. A listing does not confirm a live API connection."
							: "Per-note feature · no settings-note property to arrange.",
				});
			for (const provider of providers)
				this.renderProvider(
					details,
					provider,
					obsidian.get(provider.id) ?? "unknown",
					entry.id,
					body,
				);
		}
		countLabel.setText(
			`${count} ${count === 1 ? "capability" : "capabilities"}`,
		);
		if (!count) {
			list.createEl("h3", { text: "No matching capabilities" });
			list.createEl("p", {
				text: "Try another search or show all plugins.",
			});
		}
		footer.createSpan({
			text: "Browsing makes no note changes.",
			cls: "root-books-discovery-muted",
		});
		new ButtonComponent(footer)
			.setButtonText("Done")
			.setCta()
			.onClick(() => this.close());
		body.scrollTop = this.scrollPosition;
		this.restoreFocus();
	}
	private renderOrder(focus?: { key: string; direction: number }): void {
		++this.sequence;
		const { body, footer } = this.layout("order");
		this.tabs(body, "order");
		body.createEl("p", {
			text: "Arrange keys already used in settings notes. Apply keeps values and missing keys unchanged.",
			cls: "root-books-discovery-muted",
		});
		const controls = renderPropertyOrderEditor(
			body,
			this.order,
			(next, key, direction) => {
				this.rememberScroll();
				this.order = next;
				this.renderOrder({ key, direction });
			},
		);
		footer.createSpan({
			text: this.order.some(
				(key, index) => key !== this.savedOrder[index],
			)
				? "Unsaved order"
				: "Order of existing properties",
			cls: "root-books-discovery-muted",
			attr: { role: "status" },
		});
		new ButtonComponent(footer)
			.setButtonText("Cancel")
			.onClick(() => this.close());
		const apply = new ButtonComponent(footer)
			.setButtonText("Apply order")
			.setCta()
			.onClick(async () => {
				if (!this.active || apply.buttonEl.disabled) return;
				apply.setDisabled(true);
				try {
					await this.applyOrder([...this.order], () => {
						if (!this.active)
							throw new Error("This order review is closed.");
					});
					if (!this.active) return;
					new Notice("Compatible property order applied.");
					this.close();
				} catch (error) {
					if (!this.active) return;
					const message =
						footer.querySelector<HTMLElement>("[role='status']");
					if (message)
						message.textContent = `Could not finish arranging properties: ${String(error)}`;
					apply.setDisabled(false);
				}
			});
		body.scrollTop = this.orderScrollPosition;
		if (focus) {
			const control = controls.get(focus.key);
			const button = control?.buttons.get(focus.direction);
			if (button && !button.disabled)
				button.focus({ preventScroll: true });
			else control?.group.focus({ preventScroll: true });
		} else this.restoreFocus();
	}

	private renderProvider(
		card: HTMLElement,
		provider: CompatibleProvider,
		obsidian: string,
		cardId: string,
		list: HTMLElement,
	): void {
		const installation = provider.installation;
		const row = new Setting(card).setName(
			`${provider.host === "obsidian" ? "Obsidian" : "Quartz"}: ${provider.name}`,
		);
		if (
			provider.host === "obsidian" &&
			installation.kind === "obsidian-community" &&
			"id" in installation &&
			installation.id
		) {
			const id = installation.id;
			row.setDesc(
				obsidian === "missing"
					? "Available; not installed"
					: obsidian === "enabled"
						? "Installed and enabled"
						: obsidian === "disabled"
							? "Installed; disabled"
							: "Installation status unknown",
			);
			const target = {
				kind: "community-plugin" as const,
				id,
				name: provider.name,
				purpose: "",
				requireEnabled: true,
				checks: [],
			};
			if (obsidian === "disabled")
				row.addButton((button) =>
					button.setButtonText("Enable").onClick(async () => {
						button.setDisabled(true);
						try {
							if (!(await enableWatchedTarget(this.app, target)))
								throw new Error(
									"Obsidian could not enable this plugin.",
								);
							await this.renderCatalog();
						} catch (error) {
							new Notice(String(error));
							button.setDisabled(false);
						}
					}),
				);
			const hasSettingsTab =
				(
					this.app as App & {
						setting?: { pluginTabs?: { id: string }[] };
					}
				).setting?.pluginTabs?.some((tab) => tab.id === id) === true;
			row.addButton((button) => {
				this.markControl(
					button.buttonEl,
					`provider:${cardId}:${provider.id}`,
				);
				return button
					.setButtonText(
						obsidian === "missing"
							? "Open install page"
							: hasSettingsTab && obsidian === "enabled"
								? "Open settings"
								: "Open plugin information",
					)
					.onClick(() => {
						this.scrollPosition = list.scrollTop;
						this.expanded.add(cardId);
						this.focusControl = `provider:${cardId}:${provider.id}`;
						const origin = this.modalEl.ownerDocument.defaultView;
						this.close();
						const restore = (): void => {
							const owner =
								origin && !origin.closed ? origin : window;
							void reopenInOriginWindow(owner, () => {
								this.returning = true;
								this.open();
							}).then((opened) => {
								if (!opened)
									new Notice(
										"Could not restore the discovery window. Open Discover compatible plugins again.",
									);
							});
						};
						if (hasSettingsTab && obsidian === "enabled")
							openTargetSettings(
								this.app,
								target,
								undefined,
								`compatible:${cardId}`,
								restore,
							);
						else
							openCommunityPluginInstallPage(
								this.app,
								id,
								`compatible:${cardId}`,
								restore,
							);
					});
			});
		} else if (provider.host === "quartz") {
			const status = this.project?.providers[provider.id];
			row.setDesc(
				status
					? `${status.detail}${status.lockedRevision ? ` Locked revision: ${status.lockedRevision.slice(0, 7)}.` : ""}`
					: "Unknown · connect a Quartz project to read its status.",
			);
			if (
				installation.kind === "quartz-github" &&
				"source" in installation &&
				installation.source
			) {
				const details = card.createEl("details");
				const disclosureId = `quartz:${cardId}:${provider.id}`;
				details.open = this.expanded.has(disclosureId);
				details.addEventListener("toggle", () => {
					if (details.open) this.expanded.add(disclosureId);
					else this.expanded.delete(disclosureId);
				});
				details.createEl("summary", {
					text: "Show Quartz install steps",
				});
				details.createEl("p", {
					text: "Run this yourself in the Quartz project, then enable the provider in quartz.config.yaml and rebuild.",
				});
				const command = `npx quartz plugin add ${installation.source}`;
				details.createEl("pre").createEl("code", {
					text: `${command}\n\n# quartz.config.yaml, under plugins:\n  - source: "${installation.source}"\n    enabled: true`,
				});
				new ButtonComponent(details)
					.setButtonText("Copy install command")
					.onClick(async () => {
						try {
							await navigator.clipboard.writeText(command);
							new Notice("Install command copied.");
						} catch {
							new Notice("Select and copy the command above.");
						}
					});
			}
		} else
			row.setDesc(
				"Installation guidance is available in the documentation.",
			);
		card.createEl("a", {
			text: "Reviewed provider documentation",
			href:
				installation.kind === "documentation"
					? installation.url
					: provider.repository,
			attr: { target: "_blank", rel: "noopener noreferrer" },
		});
	}

	private async refreshCatalog(): Promise<void> {
		if (this.refreshing) return;
		this.refreshing = true;
		void this.renderCatalog();
		try {
			await this.catalog.refresh();
			this.order = normalizePropertyOrder(
				this.order,
				portablePropertyMetadata(
					effectivePropertyDescriptors(
						this.catalog.current().registry,
					),
				),
			);
			if (this.active && this.view === "discover")
				await this.refreshStatus();
		} finally {
			this.refreshing = false;
			if (this.active && this.view === "discover")
				await this.renderCatalog();
		}
	}
	private async refreshStatus(connection = false): Promise<void> {
		const sequence = ++this.sequence;
		try {
			if (this.project?.link) {
				const project = await readQuartzProject(
					this.project.link.configPath,
					this.vaultPath,
					this.providers,
					this.project.link.verification === "user-confirmed",
				);
				if (!this.active || sequence !== this.sequence) return;
				this.project = project;
			}
		} catch (error) {
			if (sequence !== this.sequence) return;
			this.project = null;
			this.connectionMessage = `Quartz status is unknown: ${String(error)}`;
			new Notice(this.connectionMessage);
		}
		if (!this.active || sequence !== this.sequence) return;
		if (connection) this.renderConnection();
		else await this.renderCatalog();
	}
	onClose(): void {
		this.active = false;
		this.sequence++;
		this.contentEl.empty();
	}
}
