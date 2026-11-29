/** Native child-window closure can focus the vault after the return click. */
export async function reopenInOriginWindow(
	origin: Window,
	open: () => void,
	currentWindow: () => Window = () => activeWindow,
): Promise<boolean> {
	let stable = 0;
	for (let attempt = 0; attempt < 30; attempt++) {
		if (origin.closed) return false;
		// Obsidian's desktop popouts expose their native window, as its own
		// workspace focus adapter does. DOM focus alone can leave Settings behind.
		const nativeWindow = (
			origin as Window & {
				electronWindow?: { focus?: () => void };
			}
		).electronWindow;
		if (!origin.document.hasFocus()) nativeWindow?.focus?.();
		origin.focus();
		if (currentWindow() === origin && origin.document.hasFocus()) {
			if (++stable >= 3) {
				open();
				return true;
			}
		} else stable = 0;
		await new Promise<void>((resolve) => origin.setTimeout(resolve, 50));
	}
	return false;
}
