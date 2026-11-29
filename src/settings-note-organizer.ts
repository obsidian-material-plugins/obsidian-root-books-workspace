import { MarkdownView, Notice, TFile } from "obsidian";
import type { Plugin } from "obsidian";
import type { FolderNoteConventionResolver } from "./folder-note-convention";
import {
	organizeSettingsFrontmatter,
	PORTABLE_PROPERTIES,
} from "./property-organizer";
import type { RootBooksWorkspaceSettings } from "./types";
import {
	effectivePropertyDescriptors,
	portablePropertyMetadata,
} from "./property-metadata";
import {
	compatibleCatalogSession,
	subscribeCompatibleCatalog,
} from "./catalog-store";
import type { CompatibleRegistry } from "./catalog-types";
import { settingsNoteWriteGate } from "./settings-note-write-gate";

export class SettingsNoteOrganizer {
	private timers = new Map<string, number>();
	private pending = new Set<string>();
	private running = new Set<Promise<void>>();
	private stopped = false;
	private properties = PORTABLE_PROPERTIES;
	private readonly documents = new Map<Document, () => void>();

	constructor(
		private readonly plugin: Plugin,
		private readonly convention: FolderNoteConventionResolver,
		private readonly settings: RootBooksWorkspaceSettings,
	) {}

	start(): void {
		const refresh = (registry: CompatibleRegistry) => {
			this.properties = portablePropertyMetadata(
				effectivePropertyDescriptors(registry),
			);
		};
		refresh(compatibleCatalogSession().current().registry);
		this.plugin.register(subscribeCompatibleCatalog(refresh));
		this.watchDocument(document);
		this.plugin.registerEvent(
			this.plugin.app.workspace.on("window-open", (_workspace, win) =>
				this.watchDocument(win.document),
			),
		);
		this.plugin.registerEvent(
			this.plugin.app.workspace.on("window-close", (_workspace, win) => {
				this.documents.get(win.document)?.();
				this.documents.delete(win.document);
			}),
		);
		this.plugin.app.workspace.iterateAllLeaves((leaf) =>
			this.watchDocument(leaf.view.containerEl.ownerDocument),
		);
		this.plugin.register(() => this.stopListening());
	}
	private watchDocument(doc: Document): void {
		if (this.stopped || this.documents.has(doc)) return;
		const change = (event: Event) => {
			const context = this.editContext(event.target);
			if (!context) return;
			const keyElement = context.target
				.closest(".metadata-property")
				?.querySelector<HTMLInputElement>(
					".metadata-property-key-input",
				);
			const key = (
				keyElement?.value ??
				keyElement?.textContent ??
				""
			).trim();
			if (this.properties.some((property) => property.key === key))
				this.pending.add(context.file.path);
		};
		const leave = (event: FocusEvent) => {
			const context = this.editContext(event.target);
			if (!context || !this.pending.has(context.file.path)) return;
			const related = event.relatedTarget as Node | null;
			if (related?.nodeType && context.properties.contains(related))
				return;
			const file = context.file;
			this.pending.delete(file.path);
			const previous = this.timers.get(file.path);
			if (previous !== undefined) window.clearTimeout(previous);
			const complete = this.settings.completeGlobalProperties;
			this.timers.set(
				file.path,
				window.setTimeout(() => {
					this.timers.delete(file.path);
					void this.organize(
						file,
						complete && this.settings.completeGlobalProperties,
					).catch(
						(error) =>
							new Notice(
								`Could not arrange ${file.path}: ${String(error)}`,
								10000,
							),
					);
				}, 600),
			);
		};
		doc.addEventListener("input", change, true);
		doc.addEventListener("change", change, true);
		doc.addEventListener("focusout", leave, true);
		this.documents.set(doc, () => {
			doc.removeEventListener("input", change, true);
			doc.removeEventListener("change", change, true);
			doc.removeEventListener("focusout", leave, true);
		});
	}
	private editContext(target: EventTarget | null) {
		if (this.stopped || (target as Node | null)?.nodeType !== 1)
			return null;
		const element = target as HTMLElement;
		const properties = element.closest(".metadata-container");
		if (!properties) return null;
		const files: TFile[] = [];
		this.plugin.app.workspace.iterateAllLeaves((leaf) => {
			if (
				leaf.view instanceof MarkdownView &&
				leaf.view.containerEl.contains(element) &&
				leaf.view.file instanceof TFile
			)
				files.push(leaf.view.file);
		});
		const file = files[0];
		if (!(file instanceof TFile) || !this.isSettingsNote(file)) return null;
		return { file, properties, target: element };
	}
	private cancelScheduled(): void {
		for (const timer of this.timers.values()) window.clearTimeout(timer);
		this.timers.clear();
		this.pending.clear();
	}
	private stopListening(): void {
		for (const stop of this.documents.values()) stop();
		this.documents.clear();
		this.cancelScheduled();
	}

	private isSettingsNote(file: TFile): boolean {
		if (file.path.startsWith("assets/exercises/")) return false;
		return (
			file.path === this.convention.rootPath() ||
			this.convention.isFolderNote(file)
		);
	}

	async applyToAll(): Promise<void> {
		this.cancelScheduled();
		const failures: string[] = [];
		for (const file of this.plugin.app.vault.getMarkdownFiles()) {
			if (this.stopped) return;
			if (this.isSettingsNote(file)) {
				try {
					await this.organize(file, false);
				} catch (error) {
					failures.push(`${file.path}: ${String(error)}`);
				}
			}
		}
		if (failures.length)
			throw new Error(
				`The preference was saved, but ${failures.length} notes could not be arranged. Completed arrangements are kept. ${failures.join("; ")}`,
			);
	}

	private async organize(
		file: TFile,
		completeGlobal: boolean,
	): Promise<void> {
		const task = settingsNoteWriteGate().write(async () => {
			if (this.stopped) return;
			await this.convention.refreshAppliedConvention();
			if (this.stopped) return;
			await this.organizeCurrent(file, completeGlobal);
		});
		this.running.add(task);
		try {
			await task;
		} finally {
			this.running.delete(task);
		}
	}
	private async organizeCurrent(
		file: TFile,
		completeGlobal: boolean,
	): Promise<void> {
		if (this.convention.issue) throw new Error(this.convention.issue);
		if (!this.isSettingsNote(file)) return;
		const options = {
			properties: this.properties,
			position: this.settings.propertyPosition,
			order: this.settings.propertyOrder,
			completeGlobal:
				completeGlobal && this.settings.completeGlobalProperties,
			isGlobal: file.path === this.convention.rootPath(),
		};
		const before = await this.plugin.app.vault.read(file);
		if (organizeSettingsFrontmatter(before, options) === before) return;
		await this.plugin.app.vault.process(file, (current) => {
			if (this.stopped) return current;
			return organizeSettingsFrontmatter(current, {
				...options,
				completeGlobal:
					options.completeGlobal &&
					this.settings.completeGlobalProperties,
			});
		});
	}

	async dispose(): Promise<void> {
		this.stopped = true;
		this.stopListening();
		await Promise.allSettled(this.running);
	}
	currentProperties() {
		return this.properties.map((property) => ({ ...property }));
	}
}
