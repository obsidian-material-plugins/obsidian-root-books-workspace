import { Modal, Setting } from "obsidian";
import type { App } from "obsidian";
import { createSettingsSurface } from "@obsidian-material-plugins/obsidian-ui";
import type { SettingsSurface } from "@obsidian-material-plugins/obsidian-ui";
import type { ProfileReview, WatchProfileController } from "./profile-review";

export class ProfileReviewModal extends Modal {
	private active = false;
	private pending = false;
	private sequence = 0;
	private surfaces: SettingsSurface<Setting>[] = [];
	constructor(
		app: App,
		private readonly controller: WatchProfileController,
		private readonly load: () => Promise<ProfileReview>,
		private readonly applied: () => void,
	) {
		super(app);
	}
	private readonly assertActive = () => {
		if (!this.active)
			throw new Error(
				"This profile review is closed. Reopen it before applying changes.",
			);
	};
	onOpen(): void {
		this.active = true;
		this.modalEl.addClass("qws-profile-dialog-0-1-1-preview-2");
		void this.review();
	}
	private clear(): {
		body: SettingsSurface<Setting>;
		footer: SettingsSurface<Setting>;
	} {
		for (const surface of this.surfaces) surface.dispose();
		this.contentEl.empty();
		const body = createSettingsSurface(
			this.contentEl.createDiv({ cls: "qws-dialog-body" }),
			{
				Setting,
				description:
					"Material Plugins · Reviewed profile changes never correct live plugin preferences.",
			},
		);
		const footer = createSettingsSurface(
			this.contentEl.createDiv({ cls: "qws-dialog-footer" }),
			{ Setting },
		);
		this.surfaces = [body, footer];
		return { body, footer };
	}
	private async review(): Promise<void> {
		if (!this.active || this.pending) return;
		const sequence = ++this.sequence;
		this.setTitle("Review watch profile action");
		const { body, footer } = this.clear();
		const state = body.row({ name: "Reading current profile files…" });
		footer.action({
			name: "Leave profile files unchanged",
			label: "Cancel",
			run: () => this.close(),
		});
		try {
			const review = await this.load();
			if (this.active && sequence === this.sequence) this.render(review);
		} catch (error) {
			if (!this.active || sequence !== this.sequence) return;
			state.setting.setName("Profile action is unavailable");
			state.setError(
				error instanceof Error ? error.message : String(error),
			);
			state.addAction({
				label: "Review again",
				run: () => this.review(),
			});
		}
	}
	private render(review: ProfileReview): void {
		this.setTitle(review.title);
		const { body, footer } = this.clear();
		for (const detail of review.details) body.row({ name: detail });
		for (const path of review.destinations)
			body.row({ name: "Destination", description: path });
		if (!review.changes) {
			footer.action({
				name: "No profile changes to apply",
				label: "Close",
				run: () => this.close(),
			});
			return;
		}
		const commit = footer.row({
			name: "Apply this review",
			description:
				"Files are checked again before writing. Closing prevents a new action; an already started action may finish.",
		});
		commit.setting.settingEl.addClass("qws-commit-row");
		const cancel = commit.addAction({
			label: "Cancel",
			run: () => this.close(),
		});
		const recheck = commit.addAction({
			label: "Review again",
			run: () => this.review(),
		});
		const apply = commit.addAction({
			label: review.action,
			run: async () => {
				if (this.pending || !this.active) return;
				this.pending = true;
				apply.setDisabled(true);
				recheck.setDisabled(true);
				cancel.button.setButtonText("Close");
				commit.setError();
				try {
					const result = await this.controller.apply(
						review,
						this.assertActive,
					);
					if (!this.active) return;
					this.applied();
					const done = this.clear();
					const resultRow = done.body.row({
						name: "Profile action completed",
						description: review.title,
					});
					if (result.reloadWarning)
						resultRow.setError(result.reloadWarning);
					done.footer.action({
						name: "Close this review",
						label: "Done",
						run: () => this.close(),
					});
				} catch (error) {
					if (this.active) {
						commit.setError(
							error instanceof Error
								? error.message
								: String(error),
						);
						apply.setDisabled(false);
						recheck.setDisabled(false);
					}
				} finally {
					this.pending = false;
				}
			},
		});
		apply.button.buttonEl.addClass("mod-cta");
	}
	onClose(): void {
		this.active = false;
		this.sequence++;
		for (const surface of this.surfaces) surface.dispose();
		this.surfaces = [];
		this.contentEl.empty();
	}
}
