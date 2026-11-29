import { Setting } from "obsidian";
import type { App, Modal } from "obsidian";
import { createSettingsSurface } from "@obsidian-material-plugins/obsidian-ui";
import { CompatibleDiscoveryModal } from "./compatible-discovery";
import type { RootBooksWorkspaceSettings } from "./types";
import type { PropertyPreferences } from "./property-preferences";

export function renderPropertySettings(
	setting: Setting,
	app: App,
	settings: RootBooksWorkspaceSettings,
	preferences: PropertyPreferences,
	show: (modal: Modal) => void,
	reviewDefaults: () => void,
): () => void {
	const container = setting.descEl.createDiv({
		cls: "root-books-property-settings",
	});
	const surface = createSettingsSurface(container, {
		Setting,
		description:
			"Material Plugins settings · Arrange existing properties without adding values. Authored values, comments and multiline text are kept.",
	});
	let active = true;
	let positionPending = false;
	let autoPending = false;
	const assertActive = () => {
		if (!active) throw new Error("This settings surface is closed.");
	};
	const position = surface.row({ name: "Position in settings notes" });
	position.setting.addDropdown((dropdown) => {
		dropdown
			.addOption("top", "Top")
			.addOption("bottom", "Bottom")
			.setValue(settings.propertyPosition)
			.onChange(async (value) => {
				if (positionPending || !active) return;
				positionPending = true;
				dropdown.setDisabled(true);
				position.setError();
				try {
					await preferences.setPosition(
						value === "top" ? "top" : "bottom",
						assertActive,
					);
				} catch (error) {
					if (active) position.setError(String(error));
				} finally {
					positionPending = false;
					if (active)
						dropdown
							.setValue(settings.propertyPosition)
							.setDisabled(false);
				}
			});
	});
	const open = (view: "discover" | "order") => {
		if (!active) return;
		show(
			new CompatibleDiscoveryModal(
				app,
				settings.propertyOrder,
				(order, assertDialogActive) => {
					return preferences.setOrder(order, assertDialogActive);
				},
				view,
			),
		);
	};
	surface.action({
		name: "Order of existing properties",
		description: "Changes order only. No Quartz project is required.",
		label: "Arrange shared properties",
		run: () => open("order"),
	});
	surface.action({
		name: "Compatible plugins",
		description:
			"Browse reviewed capabilities and optional read-only Quartz status.",
		label: "Browse compatible plugins",
		run: () => open("discover"),
	});
	surface.action({
		name: "Missing global defaults",
		description:
			"Review the actual global note and missing approved values before adding them. Local notes stay sparse.",
		label: "Review and add defaults",
		run: () => {
			if (active) reviewDefaults();
		},
	});
	const automatic = surface.row({
		name: "Automatically complete global defaults",
		description:
			"Off by default. After a later edit to a recognized property in the global note, leaving Properties may add missing approved defaults. Enabling this preference writes no note values; use Review and add defaults for existing notes.",
	});
	automatic.setting.addToggle((toggle) => {
		toggle
			.setValue(settings.completeGlobalProperties)
			.onChange(async (value) => {
				if (autoPending || !active) return;
				autoPending = true;
				toggle.setDisabled(true);
				automatic.setError();
				try {
					await preferences.setAutomaticCompletion(
						value,
						assertActive,
					);
				} catch (error) {
					if (active) automatic.setError(String(error));
				} finally {
					autoPending = false;
					if (active)
						toggle
							.setValue(settings.completeGlobalProperties)
							.setDisabled(false);
				}
			});
	});
	return () => {
		active = false;
		surface.dispose();
		container.remove();
	};
}
