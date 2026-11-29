import assert from "node:assert/strict";
import test from "node:test";
import { reopenInOriginWindow } from "../src/modal-return";

test("Community-window closure must finish changing focus before the modal reopens", async () => {
	let tick = 0;
	let opened = 0;
	const vault = {} as Window;
	const origin = {
		closed: false,
		focus: () => undefined,
		document: { hasFocus: () => tick !== 1 },
		setTimeout: (callback: () => void) => {
			tick++;
			callback();
			return tick;
		},
	} as unknown as Window;
	assert.equal(
		await reopenInOriginWindow(
			origin,
			() => {
				opened++;
				assert.ok(tick >= 4);
			},
			() => (tick === 1 ? vault : origin),
		),
		true,
	);
	assert.equal(opened, 1);
});

test("a closed or unfocusable origin never receives a hidden returned modal", async () => {
	let attempts = 0;
	let opened = 0;
	const fixture = {
		closed: true,
		focus: () => {
			attempts++;
		},
		document: { hasFocus: () => false },
		setTimeout: (callback: () => void) => {
			callback();
			return 1;
		},
	};
	const origin = fixture as unknown as Window;
	assert.equal(
		await reopenInOriginWindow(
			origin,
			() => opened++,
			() => origin,
		),
		false,
	);
	assert.equal(attempts, 0);
	fixture.closed = false;
	assert.equal(
		await reopenInOriginWindow(
			origin,
			() => opened++,
			() => origin,
		),
		false,
	);
	assert.equal(attempts, 30);
	assert.equal(opened, 0);
});

test("desktop popouts use native focus when DOM focus cannot bring Settings forward", async () => {
	let focused = false;
	let nativeCalls = 0;
	let opened = false;
	const origin = {
		closed: false,
		focus: () => undefined,
		document: { hasFocus: () => focused },
		electronWindow: {
			focus: () => {
				nativeCalls++;
				focused = true;
			},
		},
		setTimeout: (callback: () => void) => {
			callback();
			return 1;
		},
	} as unknown as Window;
	assert.equal(
		await reopenInOriginWindow(
			origin,
			() => {
				opened = true;
			},
			() => origin,
		),
		true,
	);
	assert.equal(nativeCalls, 1);
	assert.equal(opened, true);
});
