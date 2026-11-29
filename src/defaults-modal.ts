import { Modal, Setting } from "obsidian";
import type { App } from "obsidian";
import { createSettingsSurface } from "@obsidian-material-plugins/obsidian-ui";
import type { SettingsSurface } from "@obsidian-material-plugins/obsidian-ui";
import type {
	DefaultsReview,
	GlobalDefaultsController,
} from "./global-defaults";

export class GlobalDefaultsModal extends Modal {
	private active = false;
	private sequence = 0;
	private pending = false;
	private surface: SettingsSurface<Setting> | null = null;
	constructor(
		app: App,
		private readonly controller: GlobalDefaultsController,
	) {
		super(app);
	}
	private readonly assertActive = () => {
		if (!this.active)
			throw new Error(
				"This review is closed. Reopen it before adding defaults.",
			);
	};
	onOpen(): void {
		this.active = true;
		this.modalEl.addClass("qws-defaults-0-1-1-preview-2");
		this.setTitle("Review and add global defaults");
		void this.review();
	}
	private clear(): SettingsSurface<Setting> {
		this.surface?.dispose();
		this.contentEl.empty();
		this.surface = createSettingsSurface(this.contentEl, {
			Setting,
			description:
				"Material Plugins settings · Adds only missing approved defaults in the global settings note. Authored values and local notes are kept.",
		});
		return this.surface;
	}
	private async review(): Promise<void> {
		if (!this.active || this.pending) return;
		const sequence = ++this.sequence;
		const surface = this.clear();
		const state = surface.row({
			name: "Reading the global settings note…",
		});
		try {
			const review = await this.controller.review(this.assertActive);
			if (!this.active || sequence !== this.sequence) return;
			this.render(review);
		} catch (error) {
			if (!this.active || sequence !== this.sequence) return;
			state.setting.setName("Defaults are unavailable");
			state.setError(
				error instanceof Error ? error.message : String(error),
			);
			state.addAction({
				label: "Review again",
				run: () => this.review(),
			});
			state.addAction({ label: "Close", run: () => this.close() });
		}
	}
	private render(review: DefaultsReview): void {
		const surface = this.clear();
		surface.row({ name: "Global settings note", description: review.path });
		if (!review.additions.length) {
			surface.action({
				name: "No missing approved defaults",
				description:
					"The note already has these properties, including any authored empty or null values. Nothing will be written.",
				label: "Close",
				run: () => this.close(),
			});
			return;
		}
		surface.section(
			`${review.additions.length} missing ${review.additions.length === 1 ? "property" : "properties"}`,
			"Existing properties will not be reordered or replaced. This action does not enable automatic completion.",
		);
		for (const addition of review.additions) {
			const row = surface.row({ name: addition.key });
			row.setting.descEl.createEl("pre", { text: addition.yaml });
		}
		const footer = surface.row({
			name: "Add reviewed defaults",
			description:
				"The exact source and approved values are rechecked before writing. Closing prevents a new write; a write already started may finish.",
		});
		footer.setting.settingEl.addClass("qws-commit-row");
		const cancel = footer.addAction({
			label: "Cancel",
			run: () => this.close(),
		});
		const refresh = footer.addAction({
			label: "Review again",
			run: () => this.review(),
		});
		const apply = footer.addAction({
			label: `Add ${review.additions.length} ${review.additions.length === 1 ? "default" : "defaults"}`,
			run: async () => {
				if (this.pending || !this.active) return;
				this.pending = true;
				apply.setDisabled(true);
				refresh.setDisabled(true);
				cancel.button.setButtonText("Close");
				footer.setError();
				try {
					await this.controller.apply(review, this.assertActive);
					if (!this.active) return;
					const done = this.clear();
					done.action({
						name: "Defaults added",
						description: `${review.additions.length} ${review.additions.length === 1 ? "property" : "properties"} added to ${review.path}. Authored values were preserved.`,
						label: "Done",
						run: () => this.close(),
					});
				} catch (error) {
					if (this.active) {
						footer.setError(
							error instanceof Error
								? error.message
								: String(error),
						);
						footer.setting.settingEl.scrollIntoView({
							block: "nearest",
						});
						apply.setDisabled(false);
						refresh.setDisabled(false);
					}
				} finally {
					this.pending = false;
				}
			},
		});
	}
	onClose(): void {
		this.active = false;
		this.sequence++;
		this.surface?.dispose();
		this.surface = null;
		this.contentEl.empty();
	}
}
