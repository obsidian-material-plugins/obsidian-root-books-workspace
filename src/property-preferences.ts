import type { RootBooksWorkspaceSettings } from "./types";
import type { PropertyPosition } from "./property-organizer";

/** Persist a preference before arranging; a partial arrange does not undo a saved preference. */
export class PropertyPreferences {
	private tail: Promise<void> = Promise.resolve();
	constructor(
		private readonly settings: RootBooksWorkspaceSettings,
		private readonly save: () => Promise<void>,
		private readonly arrange: () => Promise<void>,
		private readonly assertRunning: () => void,
	) {}
	private change<
		K extends
			"propertyPosition" | "propertyOrder" | "completeGlobalProperties",
	>(
		key: K,
		value: RootBooksWorkspaceSettings[K],
		arrange: boolean,
		surface: () => void,
	): Promise<void> {
		const task = this.tail
			.catch(() => undefined)
			.then(async () => {
				this.assertRunning();
				surface();
				const previous = this.settings[key];
				this.settings[key] = value;
				try {
					await this.save();
				} catch (error) {
					this.settings[key] = previous;
					throw error;
				}
				if (arrange) {
					this.assertRunning();
					surface();
					await this.arrange();
				}
			});
		this.tail = task;
		return task;
	}
	setPosition(
		value: PropertyPosition,
		surface: () => void = () => undefined,
	): Promise<void> {
		return this.change("propertyPosition", value, true, surface);
	}
	setOrder(
		value: readonly string[],
		surface: () => void = () => undefined,
	): Promise<void> {
		return this.change("propertyOrder", [...value], true, surface);
	}
	setAutomaticCompletion(
		value: boolean,
		surface: () => void = () => undefined,
	): Promise<void> {
		return this.change("completeGlobalProperties", value, false, surface);
	}
	drain(): Promise<void> {
		return this.tail.catch(() => undefined);
	}
}
