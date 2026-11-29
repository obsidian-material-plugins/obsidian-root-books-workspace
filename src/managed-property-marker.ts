import { effectivePropertyDescriptors } from "./property-metadata";
import {
	MATERIAL_PLUGINS_GROUP_LABEL,
	MATERIAL_PLUGINS_PROPERTY_LABEL,
} from "@obsidian-material-plugins/obsidian-ui";
import { MarkdownView, editorInfoField } from "obsidian";
import type { Plugin, TFile } from "obsidian";
import { StateEffect, StateField } from "@codemirror/state";
import {
	Decoration,
	EditorView,
	ViewPlugin,
	WidgetType,
} from "@codemirror/view";
import type { DecorationSet, ViewUpdate } from "@codemirror/view";
import type { FolderNoteConventionResolver } from "./folder-note-convention";
import {
	compatibleCatalogSession,
	subscribeCompatibleCatalog,
} from "./catalog-store";
import type { CompatibleProperty, CompatibleRegistry } from "./catalog-types";
import { planManagedProperties } from "./managed-property-plan";
import { propertyPresentation } from "./managed-property-presentation";
import type { PropertyPresentation } from "./managed-property-presentation";
import type { ManagedPropertyPlan } from "./managed-property-plan";

const OWNED = "[data-root-books-property-marker]";
const refreshMarkers = StateEffect.define<DecorationSet>();

function owned<T extends HTMLElement>(element: T): T {
	element.dataset.rootBooksPropertyMarker = "true";
	return element;
}
function informationLabel(key: string): string {
	return `${key}: ${MATERIAL_PLUGINS_PROPERTY_LABEL}. Show details from Quartz Workspace Sync.`;
}
function informationPanel(
	document: Document,
	presentation: PropertyPresentation,
): HTMLDetailsElement {
	const panel = owned(document.adoptNode(createEl("details")));
	panel.className = "root-books-property-information";
	const summary = panel.createEl("summary");
	summary.createSpan({ text: MATERIAL_PLUGINS_GROUP_LABEL });
	summary.createSpan({
		cls: "root-books-property-count",
		text: ` · ${presentation.properties.length}`,
	});
	summary.createSpan({
		cls: "root-books-property-producer",
		text: "Shown by Quartz Workspace Sync",
	});
	const body = panel.createDiv({ cls: "root-books-property-details" });
	body.createEl("p", {
		text: "These labels describe recognized settings. They do not confirm an active provider, an effective value or a monitoring result.",
	});
	for (const property of presentation.properties) {
		const entry = body.createEl("section", {
			cls: "root-books-property-entry",
			attr: {
				tabindex: "-1",
				"aria-label": `${property.key} setting details`,
			},
		});
		entry.dataset.propertyInformationKey = property.key;
		entry.createEl("code", { text: property.key });
		entry.createEl("p", { text: property.description });
		const metadata = entry.createEl("dl");
		for (const [label, text] of [
			["Scope", property.scope],
			["Resolution", property.resolution],
			["Owner contract", property.contract],
			...(property.providers.length
				? [
						[
							"Reviewed implementations",
							property.providers.join("; ") +
								". Catalog evidence; activity not checked here.",
						],
					]
				: []),
		]) {
			metadata.createEl("dt", { text: label });
			metadata.createEl("dd", { text });
		}
	}
	if (presentation.issues.length) {
		body.createEl("p", {
			text: "Check these properties",
			cls: "root-books-property-issue-heading",
		});
		const issues = body.createEl("ul");
		for (const issue of presentation.issues)
			issues.createEl("li", { text: issue });
		summary.createSpan({
			cls: "root-books-property-issues",
			text: ` · ${presentation.issues.length} to check`,
		});
	}
	return panel;
}
class MarkerWidget extends WidgetType {
	constructor(readonly presentation: PropertyPresentation) {
		super();
	}
	eq(other: MarkerWidget): boolean {
		return (
			JSON.stringify(this.presentation) ===
			JSON.stringify(other.presentation)
		);
	}
	toDOM(view: EditorView): HTMLElement {
		return informationPanel(view.dom.ownerDocument, this.presentation);
	}
	ignoreEvent(): boolean {
		return true;
	}
}

/** Pure presentation: no document changes or vault writes. Focus follows explicit detail actions. */
export class ManagedPropertyMarker {
	private readonly observers = new Map<HTMLElement, MutationObserver>();
	private readonly editors = new Set<EditorView>();
	private timer: number | undefined;
	private generation = 0;
	private disposed = false;
	private descriptors: readonly CompatibleProperty[] = [];
	private refreshedRegistry: CompatibleRegistry | undefined;
	private readonly rendered = new WeakMap<
		HTMLElement,
		{ signature: string; rows: HTMLElement[] }
	>();

	constructor(
		private readonly plugin: Plugin,
		private readonly convention: FolderNoteConventionResolver,
	) {}

	start(): void {
		this.plugin.register(
			subscribeCompatibleCatalog((registry) => {
				this.refreshedRegistry = registry;
				this.refresh();
			}),
		);
		const editors = this.editors;
		const refresh = (): void => this.refresh();
		const decorations = StateField.define<DecorationSet>({
			create: () => Decoration.none,
			update: (value, transaction) => {
				for (const effect of transaction.effects)
					if (effect.is(refreshMarkers)) return effect.value;
				return transaction.docChanged ? Decoration.none : value;
			},
			provide: (field) => EditorView.decorations.from(field),
		});
		this.plugin.registerEditorExtension([
			decorations,
			ViewPlugin.fromClass(
				class {
					constructor(readonly view: EditorView) {
						editors.add(view);
						refresh();
					}
					update(update: ViewUpdate): void {
						if (update.docChanged) refresh();
					}
					destroy(): void {
						editors.delete(this.view);
					}
				},
			),
		]);
		this.plugin.registerEvent(
			this.plugin.app.workspace.on("layout-change", () => this.refresh()),
		);
		this.plugin.registerEvent(
			this.plugin.app.workspace.on("file-open", () => this.refresh()),
		);
		this.plugin.registerEvent(
			this.plugin.app.workspace.on("active-leaf-change", () =>
				this.refresh(),
			),
		);
		this.plugin.registerEvent(
			this.plugin.app.metadataCache.on("changed", () => this.refresh()),
		);
		this.plugin.registerEvent(
			this.plugin.app.metadataCache.on("resolved", () => this.refresh()),
		);
		this.refresh();
	}

	refresh(): void {
		if (this.disposed) return;
		if (this.timer !== undefined) window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => {
			this.timer = undefined;
			void this.render();
		}, 100);
	}

	private scope(file: TFile | null): boolean | null {
		if (file?.path.startsWith("assets/exercises/")) return null;
		if (!file || this.convention.issue) return null;
		if (file.path === this.convention.rootPath()) return true;
		return this.convention.isFolderNote(file) ? false : null;
	}
	private plan(source: string, file: TFile | null): ManagedPropertyPlan {
		const scope = this.scope(file);
		return scope === null
			? { properties: [], issues: [] }
			: planManagedProperties(source, scope, this.descriptors);
	}
	private sourceDecorations(view: EditorView): DecorationSet {
		const file = view.state.field(editorInfoField, false)?.file ?? null;
		const propertiesUI = view.dom
			.closest(".markdown-source-view")
			?.querySelector<HTMLElement>(".metadata-container");
		if (propertiesUI && propertiesUI.offsetParent !== null)
			return Decoration.none;
		const plan = this.plan(view.state.doc.toString(), file);
		const decorations = [];
		const presentation = this.presentation(plan);
		if (presentation.properties.length || presentation.issues.length)
			decorations.push(
				Decoration.widget({
					widget: new MarkerWidget(presentation),
					block: true,
					side: -1,
				}).range(0),
			);
		for (const range of plan.properties)
			decorations.push(
				Decoration.mark({
					class: "root-books-property-source-key",
					attributes: { title: informationLabel(range.key) },
				}).range(range.from, range.keyTo),
			);
		return Decoration.set(decorations, true);
	}
	private presentation(plan: ManagedPropertyPlan): PropertyPresentation {
		return propertyPresentation(
			plan,
			this.descriptors,
			this.refreshedRegistry ??
				compatibleCatalogSession().current().registry,
		);
	}

	private async render(): Promise<void> {
		const generation = ++this.generation;
		this.descriptors = effectivePropertyDescriptors({
			properties:
				this.refreshedRegistry?.properties ??
				compatibleCatalogSession().current().registry.properties,
		});
		const roots = new Set<HTMLElement>();
		const pending: Promise<void>[] = [];
		this.plugin.app.workspace.iterateAllLeaves((leaf) => {
			if (!(leaf.view instanceof MarkdownView)) return;
			const view = leaf.view;
			const root = view.contentEl;
			roots.add(root);
			if (!this.observers.has(root)) {
				const observer = new MutationObserver((records) => {
					if (
						records.some((record) => {
							if (
								record.target.instanceOf(Element) &&
								record.target.closest(OWNED)
							)
								return false;
							return [
								...Array.from(record.addedNodes),
								...Array.from(record.removedNodes),
							].some(
								(node) =>
									!(
										node.instanceOf(Element) &&
										node.matches(OWNED)
									),
							);
						})
					)
						this.refresh();
				});
				observer.observe(root, { childList: true, subtree: true });
				this.observers.set(root, observer);
			}
			const file = view.file;
			if (this.scope(file) === null) {
				this.clear(root);
				return;
			}
			pending.push(
				(async () => {
					try {
						const source = view.editor
							? view.editor.getValue()
							: await this.plugin.app.vault.cachedRead(file!);
						if (
							this.disposed ||
							generation !== this.generation ||
							view.file !== file
						)
							return;
						this.visibleMarkers(root, this.plan(source, file));
					} catch {
						this.clear(root);
					}
				})(),
			);
		});
		for (const [root, observer] of this.observers) {
			if (!roots.has(root)) {
				observer.disconnect();
				this.clear(root);
				this.observers.delete(root);
			}
		}
		await Promise.all(pending);
		if (this.disposed || generation !== this.generation) return;
		for (const view of this.editors)
			view.dispatch({
				effects: refreshMarkers.of(this.sourceDecorations(view)),
			});
	}
	private clear(root: HTMLElement): void {
		root.querySelectorAll(OWNED).forEach((element) => element.remove());
		for (const container of Array.from(
			root.querySelectorAll<HTMLElement>(".metadata-container"),
		))
			this.rendered.delete(container);
	}
	private visibleMarkers(root: HTMLElement, plan: ManagedPropertyPlan): void {
		for (const properties of Array.from(
			root.querySelectorAll<HTMLElement>(".metadata-container"),
		)) {
			if (properties.offsetParent === null) continue;
			const rows = Array.from(
				properties.querySelectorAll<HTMLElement>(".metadata-property"),
			);
			const presentation = this.presentation(plan);
			const signature = JSON.stringify(presentation);
			const previous = this.rendered.get(properties);
			// Keep the disclosure, its focus, and native editors intact during polling.
			if (
				previous?.signature === signature &&
				previous.rows.length === rows.length &&
				previous.rows.every((row, index) => row === rows[index]) &&
				((!presentation.properties.length &&
					!presentation.issues.length) ||
					(properties.querySelectorAll(
						".root-books-property-info-button",
					).length === presentation.properties.length &&
						properties.querySelector(
							".root-books-property-information",
						)))
			)
				continue;
			const oldPanel = properties.querySelector<HTMLDetailsElement>(
				".root-books-property-information",
			);
			const open = oldPanel?.open ?? false;
			const focused = properties.ownerDocument.activeElement;
			const focusKey = focused?.closest<HTMLElement>(
				"[data-property-information-key]",
			)?.dataset.propertyInformationKey;
			const summaryFocused =
				focused === oldPanel?.querySelector("summary");
			properties
				.querySelectorAll(OWNED)
				.forEach((element) => element.remove());
			this.rendered.set(properties, { signature, rows });
			if (!presentation.properties.length && !presentation.issues.length)
				continue;
			const panel = informationPanel(root.ownerDocument, presentation);
			panel.open = open;
			const heading = properties.querySelector(
				".metadata-properties-heading",
			);
			if (heading) heading.after(panel);
			else properties.prepend(panel);
			for (const row of rows) {
				const input = row.querySelector<HTMLInputElement>(
					".metadata-property-key-input",
				);
				const key = (
					row.dataset.propertyKey ??
					input?.value ??
					input?.textContent
				)?.trim();
				if (
					!presentation.properties.some(
						(property) => property.key === key,
					)
				)
					continue;
				const keyArea = row.querySelector(".metadata-property-key");
				if (!keyArea) continue;
				const button = owned(
					root.ownerDocument.adoptNode(createEl("button")),
				);
				button.type = "button";
				button.className = "root-books-property-info-button";
				button.dataset.propertyInformationKey = key;
				button.textContent = "ⓘ";
				button.setAttribute("aria-label", informationLabel(key!));
				button.title = informationLabel(key!);
				button.addEventListener("click", (event) => {
					event.stopPropagation();
					panel.open = true;
					const entry = Array.from(
						panel.querySelectorAll<HTMLElement>(
							"[data-property-information-key]",
						),
					).find(
						(element) =>
							element.dataset.propertyInformationKey === key,
					);
					entry?.focus();
				});
				keyArea.append(button);
			}
			if (focusKey)
				Array.from(
					properties.querySelectorAll<HTMLElement>(
						"[data-property-information-key]",
					),
				)
					.find(
						(element) =>
							element.dataset.propertyInformationKey ===
								focusKey &&
							element.tagName === focused?.tagName,
					)
					?.focus({ preventScroll: true });
			else if (summaryFocused)
				panel.querySelector("summary")?.focus({ preventScroll: true });
		}
	}

	dispose(): void {
		this.disposed = true;
		++this.generation;
		if (this.timer !== undefined) window.clearTimeout(this.timer);
		for (const [root, observer] of this.observers) {
			observer.disconnect();
			this.clear(root);
		}
		this.observers.clear();
		this.editors.clear();
	}
}
