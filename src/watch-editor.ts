import { Modal, Setting } from "obsidian";
import type { App } from "obsidian";
import { createSettingsSurface } from "@obsidian-material-plugins/obsidian-ui";
import type {
	RowHandle,
	SettingsSurface,
} from "@obsidian-material-plugins/obsidian-ui";
import {
	availableTargetSettingPaths,
	installedCommunityPlugins,
	installedCorePlugins,
} from "./integrations";
import type { InstalledTargetSummary } from "./integrations";
import { OBSIDIAN_OPTION_PAGES } from "./types";
import type { WatchComparison, WatchTargetKind } from "./types";
import {
	buildWatchTarget,
	expectedDraft,
	parseExpected,
	ruleDraft,
	watchSettingName,
	WatchRuleError,
} from "./watch-draft";
import type { ExpectedDraft, WatchRuleDraft } from "./watch-draft";
import type {
	WatchProfileCapture,
	WatchProfileController,
} from "./profile-review";
import { watchTargetKey } from "./watch-profile";

export class WatchEditorModal extends Modal {
	private active = false;
	private pending = false;
	private loading = false;
	private sequence = 0;
	private capture: WatchProfileCapture | null = null;
	private choices: InstalledTargetSummary[] = [];
	private paths: Array<{ path: string; value: unknown }> = [];
	private targetId = "";
	private targetName = "";
	private purpose = "";
	private requireEnabled = true;
	private rules: WatchRuleDraft[] = [];
	private surfaces: SettingsSurface<Setting>[] = [];
	private fields = new Map<number, RowHandle<Setting>>();
	private bodyElement: HTMLElement | null = null;
	constructor(
		app: App,
		private readonly controller: WatchProfileController,
		private readonly kind: WatchTargetKind,
		private readonly existingKey: string | undefined,
		private readonly applied: () => void,
	) {
		super(app);
	}
	private readonly assertActive = () => {
		if (!this.active)
			throw new Error(
				"This watch editor is closed. Reopen it before saving.",
			);
	};
	onOpen(): void {
		this.active = true;
		this.modalEl.addClass("qws-watch-editor-0-1-1-preview-2");
		this.setTitle(
			this.existingKey ? "Edit watch rules" : "Add watched target",
		);
		void this.load();
	}
	private clear(): {
		body: SettingsSurface<Setting>;
		footer: SettingsSurface<Setting>;
	} {
		for (const surface of this.surfaces) surface.dispose();
		this.contentEl.empty();
		this.fields.clear();
		this.bodyElement = this.contentEl.createDiv({ cls: "qws-dialog-body" });
		const body = createSettingsSurface(this.bodyElement, {
			Setting,
			description:
				"Material Plugins · Watch rules record expectations. Saving never changes the target's live preferences or enablement.",
		});
		const footer = createSettingsSurface(
			this.contentEl.createDiv({ cls: "qws-dialog-footer" }),
			{ Setting },
		);
		this.surfaces = [body, footer];
		return { body, footer };
	}
	private async targetChoices(): Promise<InstalledTargetSummary[]> {
		return this.kind === "community-plugin"
			? installedCommunityPlugins(this.app)
			: this.kind === "core-plugin"
				? installedCorePlugins(this.app)
				: [{ id: "app", name: "Obsidian options", version: null }];
	}
	private async load(): Promise<void> {
		if (this.loading || this.pending || !this.active) return;
		this.loading = true;
		const sequence = ++this.sequence;
		const { body, footer } = this.clear();
		const state = body.row({ name: "Reading saved watch profile…" });
		footer.action({
			name: "Leave saved watches unchanged",
			label: "Cancel",
			run: () => this.close(),
		});
		try {
			const [capture, choices] = await Promise.all([
				this.controller.capture(),
				this.targetChoices(),
			]);
			if (!this.active || sequence !== this.sequence) return;
			const existing = this.existingKey
				? capture.targets.find(
						(target) => watchTargetKey(target) === this.existingKey,
					)
				: undefined;
			if (this.existingKey && !existing)
				throw new Error(
					"This target is no longer watched. Close the editor and reopen Monitoring.",
				);
			this.capture = capture;
			this.choices = this.existingKey
				? choices
				: choices.filter(
						(choice) =>
							!capture.targets.some(
								(target) =>
									target.kind === this.kind &&
									target.id === choice.id,
							),
					);
			this.targetId =
				existing?.id ?? (this.kind === "obsidian" ? "app" : "");
			this.targetName =
				existing?.name ??
				(this.kind === "obsidian" ? "Obsidian options" : "");
			this.purpose = existing?.purpose ?? "";
			this.requireEnabled =
				existing?.requireEnabled ?? this.kind !== "obsidian";
			this.paths = this.targetId
				? await availableTargetSettingPaths(
						this.app,
						this.kind,
						this.targetId,
					)
				: [];
			if (!this.active || sequence !== this.sequence) return;
			this.rules =
				existing?.checks.map((check) =>
					ruleDraft(
						check,
						this.paths.find((item) => item.path === check.path)
							?.value,
					),
				) ?? [];
			this.render();
		} catch (error) {
			if (!this.active || sequence !== this.sequence) return;
			state.setting.setName("Watch editor is unavailable");
			state.setError(
				error instanceof Error ? error.message : String(error),
			);
			state.addAction({
				label: "Reload profile",
				run: () => this.load(),
			});
		} finally {
			this.loading = false;
		}
	}
	private mark(element: HTMLElement, key: string): void {
		element.dataset.qwsWatchFocus = key;
	}
	private render(focus?: string): void {
		const document = this.contentEl.ownerDocument;
		const active = document.activeElement;
		const savedFocus =
			focus ??
			(active instanceof document.defaultView!.HTMLElement
				? active.dataset.qwsWatchFocus
				: undefined);
		const selection =
			active instanceof document.defaultView!.HTMLInputElement ||
			active instanceof document.defaultView!.HTMLTextAreaElement
				? ([active.selectionStart, active.selectionEnd] as const)
				: null;
		const scroll = this.bodyElement?.scrollTop ?? 0;
		const { body, footer } = this.clear();
		if (!this.existingKey && this.kind !== "obsidian")
			body.row({
				name:
					this.kind === "community-plugin"
						? "Community plugin"
						: "Core plugin",
			}).setting.addDropdown((dropdown) => {
				dropdown.addOption("", "Choose a detected plugin");
				for (const choice of this.choices)
					dropdown.addOption(choice.id, choice.name);
				dropdown.setValue(this.targetId).onChange((id) => {
					void this.selectTarget(id);
				});
				this.mark(dropdown.selectEl, "target");
			});
		else body.row({ name: this.targetName });
		if (this.targetId) {
			body.row({
				name: "Why watch this target?",
				description:
					"Optional explanation saved in the portable watch profile.",
			}).setting.addTextArea((text) => {
				text.setValue(this.purpose).onChange(
					(value) => (this.purpose = value),
				);
				this.mark(text.inputEl, "purpose");
			});
			if (this.kind !== "obsidian")
				body.row({
					name: "Watch enabled state",
					description:
						"Report a disabled target. This switch does not enable or disable it.",
				}).setting.addToggle((toggle) =>
					toggle
						.setValue(this.requireEnabled)
						.onChange((value) => (this.requireEnabled = value)),
				);
			else
				body.row({
					name: "Safe Obsidian options",
					description:
						"Only detected app, appearance, hotkey and property-type values are offered. Keychain secrets are never read.",
				});
			for (const [index, rule] of this.rules.entries())
				this.renderRule(body, rule, index);
			const add = body.action({
				name: "Setting rules",
				description: this.paths.length
					? "Choose only stored settings detected from this target."
					: "No stored setting keys were detected. Existing saved rules may be kept; the target can still be watched for availability.",
				label: "Add setting rule",
				disabled: !this.paths.length,
				run: () => {
					this.rules.push(ruleDraft());
					this.render(`rule:${this.rules.length - 1}:path`);
				},
			});
			this.mark(
				add.setting.controlEl.querySelector("button")!,
				"add-rule",
			);
		}
		const commit = footer.row({
			name: "Save watch expectations",
			description:
				"Save writes only the QWS profile. Reload profile replaces this draft with its current saved values.",
		});
		commit.setting.settingEl.addClass("qws-commit-row");
		commit.addAction({ label: "Cancel", run: () => this.close() });
		const reload = commit.addAction({
			label: "Reload profile",
			run: () => this.load(),
		});
		const save = commit.addAction({
			label: "Save",
			disabled: !this.targetId,
			run: async () => {
				if (
					this.pending ||
					this.loading ||
					!this.active ||
					!this.capture
				)
					return;
				this.pending = true;
				save.setDisabled(true);
				reload.setDisabled(true);
				commit.setError();
				for (const row of this.fields.values()) row.setError();
				const locked = Array.from(
					this.bodyElement!.querySelectorAll<
						| HTMLInputElement
						| HTMLSelectElement
						| HTMLTextAreaElement
						| HTMLButtonElement
					>("input,select,textarea,button"),
				).map((control) => ({ control, disabled: control.disabled }));
				for (const item of locked) item.control.disabled = true;
				try {
					const [paths, choices] = await Promise.all([
						availableTargetSettingPaths(
							this.app,
							this.kind,
							this.targetId,
						),
						this.targetChoices(),
					]);
					this.assertActive();
					if (
						!this.existingKey &&
						!choices.some((choice) => choice.id === this.targetId)
					)
						throw new Error(
							"The selected target is no longer detected. Reload the profile and choose another target.",
						);
					const target = buildWatchTarget(
						{
							kind: this.kind,
							id: this.targetId,
							name: this.targetName,
							purpose: this.purpose,
							requireEnabled: this.requireEnabled,
						},
						this.rules,
						paths,
					);
					const result = await this.controller.saveEdit(
						this.capture,
						target,
						this.existingKey,
						this.assertActive,
					);
					if (!this.active) return;
					this.applied();
					if (result.reloadWarning) {
						const done = this.clear();
						done.body
							.row({ name: "Watch profile saved" })
							.setError(result.reloadWarning);
						done.footer.action({
							name: "Reopen Monitoring to recheck",
							label: "Done",
							run: () => this.close(),
						});
					} else this.close();
				} catch (error) {
					if (this.active) {
						const message =
							error instanceof Error
								? error.message
								: String(error);
						commit.setError(message);
						if (error instanceof WatchRuleError) {
							const field = this.fields.get(error.index);
							field?.setError(message);
							field?.setting.settingEl.scrollIntoView({
								block: "nearest",
							});
						}
						save.setDisabled(false);
						reload.setDisabled(false);
					}
				} finally {
					this.pending = false;
					for (const item of locked)
						if (item.control.isConnected)
							item.control.disabled = item.disabled;
				}
			},
		});
		save.button.buttonEl.addClass("mod-cta");
		this.mark(save.button.buttonEl, "save-watch");
		if (this.bodyElement) this.bodyElement.scrollTop = scroll;
		if (savedFocus) {
			const control = Array.from(
				this.contentEl.querySelectorAll<HTMLElement>(
					"[data-qws-watch-focus]",
				),
			).find((element) => element.dataset.qwsWatchFocus === savedFocus);
			control?.focus({ preventScroll: true });
			if (
				selection &&
				(control?.tagName === "INPUT" ||
					control?.tagName === "TEXTAREA")
			)
				(control as HTMLInputElement).setSelectionRange(
					selection[0],
					selection[1],
				);
		}
	}
	private async selectTarget(id: string): Promise<void> {
		if (this.pending || !this.active) return;
		const sequence = ++this.sequence;
		this.loading = true;
		const save = this.contentEl.querySelector<HTMLButtonElement>(
			'[data-qws-watch-focus="save-watch"]',
		);
		if (save) save.disabled = true;
		try {
			const paths = id
				? await availableTargetSettingPaths(this.app, this.kind, id)
				: [];
			if (!this.active || sequence !== this.sequence) return;
			this.targetId = id;
			this.targetName =
				this.choices.find((choice) => choice.id === id)?.name ?? "";
			this.paths = paths;
			this.rules = [];
			this.render("target");
		} catch (error) {
			if (!this.active || sequence !== this.sequence) return;
			this.render("target");
			this.surfaces[0]
				?.row({ name: "Target settings are unavailable" })
				.setError(
					error instanceof Error ? error.message : String(error),
				);
		} finally {
			if (sequence === this.sequence) {
				this.loading = false;
				const button = this.contentEl.querySelector<HTMLButtonElement>(
					'[data-qws-watch-focus="save-watch"]',
				);
				if (button) button.disabled = !this.targetId;
			}
		}
	}
	private valueControl(
		body: SettingsSurface<Setting>,
		value: ExpectedDraft,
		name: string,
		focus: string,
	): RowHandle<Setting> {
		const row = body.row({
			name,
			description:
				value.mode === "json"
					? "Advanced JSON: objects, arrays, null or other exact JSON values."
					: undefined,
		});
		if (value.mode === "boolean")
			row.setting.addDropdown((dropdown) => {
				dropdown
					.addOption("false", "False")
					.addOption("true", "True")
					.setValue(value.raw)
					.onChange((raw) => {
						value.raw = raw;
						row.setError();
					});
				this.mark(dropdown.selectEl, focus);
			});
		else if (value.mode === "number")
			row.setting.addText((text) => {
				text.setValue(value.raw)
					.setPlaceholder("0")
					.onChange((raw) => {
						value.raw = raw;
						row.setError();
					});
				text.inputEl.inputMode = "decimal";
				this.mark(text.inputEl, focus);
			});
		else
			row.setting.addTextArea((text) => {
				text.setValue(value.raw).onChange((raw) => {
					value.raw = raw;
					row.setError();
				});
				this.mark(text.inputEl, focus);
			});
		return row;
	}
	private renderRule(
		body: SettingsSurface<Setting>,
		rule: WatchRuleDraft,
		index: number,
	): void {
		body.section(
			`Rule ${index + 1}`,
			rule.path
				? watchSettingName(rule.path)
				: "Choose a detected setting",
		);
		const path = body.row({ name: "Detected setting" });
		path.setting.addDropdown((dropdown) => {
			dropdown.addOption("", "Choose a detected setting");
			for (const item of this.paths)
				dropdown.addOption(item.path, watchSettingName(item.path));
			if (
				rule.path &&
				!this.paths.some((item) => item.path === rule.path)
			)
				dropdown.addOption(
					rule.path,
					"Unavailable: " + watchSettingName(rule.path),
				);
			dropdown.setValue(rule.path).onChange((value) => {
				const replacement = ruleDraft(
					undefined,
					this.paths.find((item) => item.path === value)?.value,
				);
				replacement.path = value;
				this.rules[index] = replacement;
				this.render(`rule:${index}:path`);
			});
			this.mark(dropdown.selectEl, `rule:${index}:path`);
		});
		const current = this.paths.find((item) => item.path === rule.path);
		if (rule.path)
			body.row({
				name: "Current value",
				description: current
					? JSON.stringify(current.value)
					: "Unavailable; the existing saved rule can be retained.",
			});
		const comparison = body.row({ name: "Comparison" });
		comparison.setting.addDropdown((dropdown) => {
			dropdown
				.addOptions({
					equals: "Equals",
					exists: "Exists",
					"non-empty": "Non-empty",
					"one-of": "One of",
				})
				.setValue(rule.comparison)
				.onChange((value) => {
					if (value === "one-of" && !rule.oneOfInitialized) {
						try {
							const expected = parseExpected(rule.expected);
							rule.alternatives = (
								Array.isArray(expected) ? expected : [expected]
							).map(expectedDraft);
							rule.oneOfInitialized = true;
						} catch (error) {
							comparison.setError(String(error));
							dropdown.setValue(rule.comparison);
							return;
						}
					}
					rule.comparison = value as WatchComparison;
					this.render(`rule:${index}:comparison`);
				});
			this.mark(dropdown.selectEl, `rule:${index}:comparison`);
		});
		let field = comparison;
		if (rule.comparison === "equals") {
			field = this.valueControl(
				body,
				rule.expected,
				"Expected value",
				`rule:${index}:expected`,
			);
			const advanced = body.row({
				name: "Use Advanced JSON",
				description:
					"Keep ordinary text, numbers and booleans easy to edit; use JSON for complex exact values.",
			});
			advanced.setting.addToggle((toggle) =>
				toggle
					.setValue(rule.expected.mode === "json")
					.onChange((value) => {
						try {
							const parsed = parseExpected(rule.expected);
							const next = value
								? {
										mode: "json" as const,
										raw: JSON.stringify(parsed, null, 2),
									}
								: expectedDraft(parsed);
							if (!value && next.mode === "json")
								throw new Error(
									"This complex value requires the JSON editor.",
								);
							rule.expected = next;
							this.render(`rule:${index}:expected`);
						} catch (error) {
							advanced.setError(String(error));
							toggle.setValue(rule.expected.mode === "json");
						}
					}),
			);
		} else if (rule.comparison === "one-of") {
			if (rule.advancedList)
				field = this.valueControl(
					body,
					rule.expected,
					"Accepted values (JSON array)",
					`rule:${index}:expected`,
				);
			else {
				for (const [item, value] of rule.alternatives.entries()) {
					field = this.valueControl(
						body,
						value,
						`Accepted value ${item + 1}`,
						`rule:${index}:value:${item}`,
					);
					field.addAction({
						label: "Remove accepted value",
						run: () => {
							rule.alternatives.splice(item, 1);
							this.render(`rule:${index}:comparison`);
						},
					});
				}
				const add = body.action({
					name: "Accepted values",
					label: "Add accepted value",
					run: () => {
						rule.alternatives.push(expectedDraft(current?.value));
						this.render(
							`rule:${index}:value:${rule.alternatives.length - 1}`,
						);
					},
				});
				this.mark(
					add.setting.controlEl.querySelector("button")!,
					`rule:${index}:add-value`,
				);
			}
			const advanced = body.row({
				name: "Use Advanced JSON for accepted values",
			});
			advanced.setting.addToggle((toggle) =>
				toggle.setValue(rule.advancedList).onChange((value) => {
					try {
						if (value)
							rule.expected = {
								mode: "json",
								raw: JSON.stringify(
									rule.alternatives.map(parseExpected),
									null,
									2,
								),
							};
						else {
							const values = parseExpected(rule.expected);
							if (!Array.isArray(values))
								throw new Error(
									"Enter a JSON array of accepted values.",
								);
							rule.alternatives = values.map(expectedDraft);
						}
						rule.advancedList = value;
						this.render(`rule:${index}:comparison`);
					} catch (error) {
						advanced.setError(String(error));
						toggle.setValue(rule.advancedList);
					}
				}),
			);
		}
		this.fields.set(index, field);
		if (this.kind === "obsidian")
			body.row({
				name: "Options page",
				description:
					"Native page used by Open this setting; it does not change the watched key.",
			}).setting.addDropdown((dropdown) => {
				for (const page of OBSIDIAN_OPTION_PAGES)
					dropdown.addOption(page.id, page.name);
				dropdown
					.setValue(rule.settingsTab)
					.onChange((value) => (rule.settingsTab = value));
			});
		body.row({ name: "Rule explanation (optional)" }).setting.addTextArea(
			(text) =>
				text
					.setValue(rule.description)
					.onChange((value) => (rule.description = value)),
		);
		body.action({
			name: `Remove rule ${index + 1} from this draft`,
			label: "Remove rule",
			run: () => {
				this.rules.splice(index, 1);
				this.render("add-rule");
			},
		});
	}
	onClose(): void {
		this.active = false;
		this.sequence++;
		for (const surface of this.surfaces) surface.dispose();
		this.surfaces = [];
		this.fields.clear();
		this.contentEl.empty();
	}
}
