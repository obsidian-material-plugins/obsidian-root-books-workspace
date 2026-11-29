import { ButtonComponent, Setting } from "obsidian";
import type { App } from "obsidian";
import {
	enableWatchedTarget,
	openCommunityPluginInstallPage,
	openTargetSetting,
	openTargetSettings,
	watchReturnAnchor,
} from "./integrations";
import { watchTargetKey } from "./watch-profile";
import type {
	BooleanValueLabels,
	IntegrationAudit,
	SettingAudit,
	WatchedTarget,
	WatchTargetKind,
} from "./types";
import type { WatchAuditSnapshot } from "./watch-state";

export interface MonitoringActions {
	targets(): readonly WatchedTarget[];
	snapshot(): WatchAuditSnapshot;
	edit(kind: WatchTargetKind, target?: WatchedTarget): void;
	stop(target: WatchedTarget): void;
	recheck(): Promise<void>;
}
function valueText(value: unknown, labels?: BooleanValueLabels): string {
	if (typeof value === "boolean" && labels)
		return value ? labels.true : labels.false;
	if (value === undefined) return "Missing";
	return JSON.stringify(value) ?? "Unsupported value";
}
function expectation(
	check: Pick<SettingAudit, "comparison" | "expected" | "booleanLabels">,
): string {
	return check.comparison === "exists"
		? "Present"
		: check.comparison === "non-empty"
			? "Non-empty"
			: check.comparison === "one-of"
				? "One of " + valueText(check.expected)
				: valueText(check.expected, check.booleanLabels);
}

/** Update only status/value text and action availability; native focus and details stay put. */
export class MonitoringView {
	private readonly root: HTMLElement;
	private readonly summary: HTMLElement;
	private readonly error: HTMLElement;
	private readonly list: HTMLElement;
	private key = "";
	private readonly updates: Array<(state: WatchAuditSnapshot) => void> = [];
	private readonly expanded = new Set<string>();
	private active = true;
	constructor(
		private readonly app: App,
		setting: Setting,
		private readonly actions: MonitoringActions,
	) {
		this.root = setting.descEl.createDiv({
			cls: "root-books-integration-list qws-monitoring-0-1-1-preview-2",
		});
		this.summary = this.root.createDiv({ cls: "root-books-summary" });
		this.error = this.root.createDiv({
			attr: { role: "status", "aria-live": "polite" },
		});
		this.list = this.root.createDiv();
		new Setting(this.root).addButton((button) =>
			button.setButtonText("Recheck").onClick(async () => {
				button.setDisabled(true);
				try {
					await this.actions.recheck();
				} catch (error) {
					this.error.setText(String(error));
				} finally {
					if (button.buttonEl.isConnected) button.setDisabled(false);
				}
			}),
		);
		this.refresh();
	}
	refresh(): void {
		if (!this.active) return;
		const targets = this.actions.targets();
		const key = JSON.stringify(targets);
		if (key !== this.key) {
			this.key = key;
			this.build(targets);
		}
		const state = this.actions.snapshot();
		this.error.setText(
			state.error
				? "Latest check unavailable: " + state.error
				: (state.profileIssue ?? ""),
		);
		this.summary.setText(
			state.audits
				? `${state.audits.filter((audit) => audit.configured).length} of ${state.audits.length} configured targets match. Only these watches are checked.`
				: state.checking
					? "Checking configured watches…"
					: "These configured watches have not been checked yet.",
		);
		for (const update of this.updates) update(state);
	}
	private build(targets: readonly WatchedTarget[]): void {
		this.updates.length = 0;
		this.list.empty();
		for (const [title, kind] of [
			["Community plugins", "community-plugin"],
			["Core plugins", "core-plugin"],
			["Obsidian Options", "obsidian"],
		] as const) {
			new Setting(this.list)
				.setHeading()
				.setName(title)
				.addButton((button) =>
					button
						.setButtonText(
							kind === "community-plugin"
								? "Add community plugin"
								: kind === "core-plugin"
									? "Add core plugin"
									: "Edit Obsidian options",
						)
						.onClick(() => {
							if (this.active)
								this.actions.edit(
									kind,
									kind === "obsidian"
										? this.actions
												.targets()
												.find(
													(target) =>
														target.kind ===
														"obsidian",
												)
										: undefined,
								);
						}),
				);
			const group = targets.filter((target) => target.kind === kind);
			if (!group.length)
				this.list.createEl("p", {
					text: `No watched ${title.toLowerCase()} yet.`,
				});
			for (const target of group) this.card(target);
		}
	}
	private card(target: WatchedTarget): void {
		const key = watchTargetKey(target);
		const card = this.list.createDiv({
			cls: "root-books-integration-card",
		});
		card.dataset.rootBooksReturnAnchor = watchReturnAnchor(target);
		const heading = card.createDiv({ cls: "root-books-card-heading" });
		heading.createEl("strong", { text: target.name });
		const status = heading.createSpan();
		const meta = card.createDiv({ cls: "root-books-plugin-meta" });
		const error = card.createDiv({
			cls: "qws-monitoring-error",
			attr: { role: "status" },
		});
		const actions = card.createDiv({ cls: "root-books-watch-actions" });
		let enabling = false;
		let operationError: string | null = null;
		let current: IntegrationAudit | undefined;
		const enable = new ButtonComponent(actions)
			.setButtonText("Enable")
			.onClick(async () => {
				if (enabling || !this.active) return;
				enabling = true;
				enable.setDisabled(true);
				operationError = null;
				error.setText("");
				try {
					if (!(await enableWatchedTarget(this.app, target)))
						throw new Error(
							`Obsidian could not enable ${target.name}. Open its settings to check availability.`,
						);
					await this.actions.recheck();
				} catch (issue) {
					operationError =
						issue instanceof Error ? issue.message : String(issue);
					if (this.active)
						error.setText(
							issue instanceof Error
								? issue.message
								: String(issue),
						);
				} finally {
					enabling = false;
					if (enable.buttonEl.isConnected) enable.setDisabled(false);
				}
			});
		new ButtonComponent(actions)
			.setButtonText("Edit watch rules")
			.onClick(() => {
				if (this.active) this.actions.edit(target.kind, target);
			});
		new ButtonComponent(actions)
			.setButtonText("Stop watching")
			.onClick(() => {
				if (this.active) this.actions.stop(target);
			});
		const details = card.createEl("details");
		details.open = this.expanded.has(key);
		let autoExpanded = false;
		details.addEventListener("toggle", () => {
			if (details.open) this.expanded.add(key);
			else this.expanded.delete(key);
		});
		const detailSummary = details.createEl("summary");
		const ruleUpdates = target.checks.map((check) =>
			this.check(details, target, check),
		);
		if (!target.checks.length) details.hidden = true;
		const footer = card.createDiv({ cls: "root-books-card-footer" });
		if (target.purpose)
			footer.createDiv({
				cls: "root-books-target-description",
				text: target.purpose,
			});
		const settings = new ButtonComponent(footer)
			.setButtonText("Open target settings")
			.onClick(() => {
				if (!this.active) return;
				if (
					target.kind === "community-plugin" &&
					current &&
					!current.installed &&
					!current.unavailable
				)
					openCommunityPluginInstallPage(
						this.app,
						target.id,
						watchReturnAnchor(target),
						undefined,
						settings.buttonEl.textContent ?? undefined,
					);
				else
					openTargetSettings(
						this.app,
						target,
						target.checks[0]?.settingsTab,
						watchReturnAnchor(target),
						undefined,
						settings.buttonEl.textContent ?? undefined,
					);
			});
		this.updates.push((state) => {
			current = state.audits?.find(
				(audit) => watchTargetKey(audit) === key,
			);
			const disabled = Boolean(
				current &&
				!current.unavailable &&
				current.installed &&
				target.kind !== "obsidian" &&
				!current.enabled,
			);
			const tone =
				!current || current.unavailable
					? "warning"
					: disabled
						? "warning"
						: current.configured
							? "ok"
							: "error";
			card.removeClass(
				"root-books-card-ok",
				"root-books-card-error",
				"root-books-card-warning",
			);
			card.addClass("root-books-card-" + tone);
			status.setText(
				!current
					? "Not checked yet"
					: current.unavailable
						? "Check unavailable"
						: !current.installed
							? "Not installed"
							: disabled
								? "Disabled"
								: current.configured
									? "Rules match"
									: "Needs attention",
			);
			enable.buttonEl.hidden = !disabled;
			enable.buttonEl.disabled = enabling || !disabled;
			meta.setText(
				!current
					? "Awaiting check"
					: current.unavailable
						? "Stored state could not be read"
						: target.kind === "obsidian"
							? "Safe vault options"
							: !current.installed
								? "Not installed"
								: `${current.enabled ? "Enabled" : "Disabled"}${current.version ? " · " + current.version : ""}`,
			);
			if (current?.enabled && !enabling) operationError = null;
			if (!enabling)
				error.setText(current?.unavailable ?? operationError ?? "");
			const matches =
				current?.checks.filter((check) => check.ok).length ?? 0;
			detailSummary.setText(
				!current
					? `${target.checks.length} configured setting rules · not checked`
					: current.unavailable
						? `${target.checks.length} configured rules · values unavailable`
						: `${matches} of ${target.checks.length} setting checks match`,
			);
			if (current && !current.configured && !autoExpanded) {
				details.open = true;
				autoExpanded = true;
			}
			for (const [index, update] of ruleUpdates.entries())
				update(
					current?.checks.find(
						(check) => check.path === target.checks[index]?.path,
					),
					current,
				);
			settings.setButtonText(
				target.kind === "community-plugin" &&
					current &&
					!current.installed &&
					!current.unavailable
					? "View install page"
					: target.kind === "obsidian"
						? "Open Obsidian options"
						: `Open ${target.name} settings`,
			);
		});
	}
	private check(
		container: HTMLElement,
		target: WatchedTarget,
		check: WatchedTarget["checks"][number],
	): (
		audit: SettingAudit | undefined,
		targetAudit: IntegrationAudit | undefined,
	) => void {
		const row = container.createDiv({ cls: "root-books-check" });
		row.dataset.rootBooksReturnAnchor = watchReturnAnchor(
			target,
			check.path,
		);
		const state = row.createSpan({ cls: "root-books-check-state" });
		const values = row.createDiv({ cls: "root-books-check-values" });
		values.createEl("strong", { text: check.label });
		if (check.description)
			values.createDiv({
				cls: "root-books-check-description",
				text: check.description,
			});
		const actual = values.createDiv();
		const expected = values.createDiv({
			text: "Expected: " + expectation(check),
		});
		const error = values.createDiv({ attr: { role: "status" } });
		const open = new ButtonComponent(values)
			.setButtonText("Open this setting")
			.onClick(async () => {
				if (!this.active) return;
				error.setText("");
				try {
					const found = await openTargetSetting(
						this.app,
						target,
						check.label,
						check.path,
						check.settingsLabel,
						check.settingsTab,
						check.settingsChildLabel,
						watchReturnAnchor(target, check.path),
					);
					if (!found && this.active)
						error.setText(
							"The settings page opened, but no matching control was found.",
						);
				} catch (issue) {
					if (this.active) error.setText(String(issue));
				}
			});
		return (audit, targetAudit) => {
			const unavailable = Boolean(targetAudit?.unavailable);
			state.setText(
				!audit
					? "Not checked"
					: unavailable
						? "Unavailable"
						: audit.ok
							? "Matches"
							: "Mismatch",
			);
			row.removeClass("root-books-check-ok", "root-books-check-error");
			if (audit && !unavailable)
				row.addClass(
					audit.ok ? "root-books-check-ok" : "root-books-check-error",
				);
			actual.setText(
				!audit
					? "Current: not checked"
					: unavailable
						? "Current: unavailable"
						: "Current: " +
							valueText(audit.actual, audit.booleanLabels),
			);
			if (audit) expected.setText("Expected: " + expectation(audit));
			open.buttonEl.hidden =
				check.locatable === false ||
				!targetAudit ||
				unavailable ||
				!targetAudit.installed ||
				(target.kind !== "obsidian" && !targetAudit.enabled);
		};
	}
	dispose(): void {
		this.active = false;
		this.updates.length = 0;
		this.root.remove();
	}
}
