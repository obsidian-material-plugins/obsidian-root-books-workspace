import { ButtonComponent } from "obsidian";
import { moveProperty } from "./discovery-presentation";

export function renderPropertyOrderEditor(
	container: HTMLElement,
	order: readonly string[],
	change: (next: string[], key: string, direction: -1 | 1) => void,
): Map<
	string,
	{ group: HTMLElement; buttons: Map<number, HTMLButtonElement> }
> {
	const controls = new Map<
		string,
		{ group: HTMLElement; buttons: Map<number, HTMLButtonElement> }
	>();
	for (const [index, key] of order.entries()) {
		const row = container.createDiv({
			cls: "root-books-property-order-row",
		});
		row.createSpan({ text: key, cls: "root-books-property-order-key" });
		const group = row.createDiv({
			cls: "root-books-property-order-controls",
			attr: { role: "group", "aria-label": `Order ${key}` },
		});
		group.tabIndex = -1;
		const buttons = new Map<number, HTMLButtonElement>();
		controls.set(key, { group, buttons });
		for (const direction of [-1, 1] as const) {
			const label = `Move ${key} ${direction < 0 ? "up" : "down"}`;
			const button = new ButtonComponent(group)
				.setIcon(direction < 0 ? "arrow-up" : "arrow-down")
				.setTooltip(label)
				.setDisabled(
					direction < 0 ? index === 0 : index === order.length - 1,
				)
				.onClick(() =>
					change(moveProperty(order, key, direction), key, direction),
				);
			button.buttonEl.setAttribute("aria-label", label);
			buttons.set(direction, button.buttonEl);
		}
	}
	return controls;
}
