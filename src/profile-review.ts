import { normalizePath } from "obsidian";
import type { App } from "obsidian";
import {
	builtInWatchProfile,
	buildCommunityManagerExport,
	mergeWatchTarget,
	replaceWatchTarget,
	watchTargetKey,
	WATCH_PROFILE_FILENAME,
} from "./watch-profile";
import { parseProfileJson } from "./profile-json";
import { normalizeWatchProfile } from "./types";
import type { WatchedTarget } from "./types";
import { communityInstallManagerWatches } from "./integrations";

export const WATCH_RECOVERY_FILENAME = "obsidian-to-quartz-watch-recovery.json";
const PROFILE_LIMIT = 1024 * 1024;
const json = (value: unknown): string =>
	JSON.stringify(value, null, "\t") + "\n";
type RawFile = { path: string; raw: string | null };
type Change = RawFile & { after: string | null };
type Plan = { sources: RawFile[]; changes: Change[] };
type Recovery = {
	schemaVersion: 1;
	action: "stop" | "reset";
	createdAt: string;
	before: string | null;
	after: string | null;
};

export interface WatchProfileCapture {
	readonly path: string;
	readonly targets: readonly WatchedTarget[];
}
export interface ProfileReview {
	readonly kind: "stop" | "reset" | "restore" | "import" | "export";
	readonly title: string;
	readonly action: string;
	readonly destinations: readonly string[];
	readonly details: readonly string[];
	readonly changes: number;
}
export interface ProfileCommitResult {
	reloadWarning?: string;
}

/** Explicit, source-checked profile writes. No live plugin preference is a destination. */
export class WatchProfileController {
	private readonly captures = new WeakMap<WatchProfileCapture, RawFile>();
	private readonly reviews = new WeakMap<ProfileReview, Plan>();
	private readonly applied = new WeakSet<ProfileReview>();
	private readonly pending = new WeakSet<ProfileReview>();
	private queue: Promise<void> = Promise.resolve();
	private closed = false;
	constructor(
		private readonly app: App,
		private readonly changed: () => Promise<void>,
		private readonly running: () => void = () => {},
	) {}
	private path(name: string): string {
		return normalizePath(`${this.app.vault.configDir}/${name}`);
	}
	private assertRunning(): void {
		if (this.closed) throw new Error("Watch profile tools are stopping.");
		this.running();
	}
	private async read(name: string, limit = PROFILE_LIMIT): Promise<RawFile> {
		const path = this.path(name);
		const adapter = this.app.vault.adapter;
		const raw = (await adapter.exists(path))
			? await adapter.read(path)
			: null;
		if (raw !== null && new TextEncoder().encode(raw).length > limit)
			throw new Error(`${path} is too large to review safely.`);
		return { path, raw };
	}
	private targets(file: RawFile): WatchedTarget[] {
		return file.raw === null
			? builtInWatchProfile().targets
			: normalizeWatchProfile(parseProfileJson(file.raw)).targets;
	}
	async capture(): Promise<WatchProfileCapture> {
		this.assertRunning();
		const file = await this.read(WATCH_PROFILE_FILENAME);
		const capture = Object.freeze({
			path: file.path,
			targets: structuredClone(this.targets(file)),
		});
		this.captures.set(capture, file);
		return capture;
	}
	async saveEdit(
		capture: WatchProfileCapture,
		target: WatchedTarget,
		originalKey: string | undefined,
		active: () => void,
	): Promise<ProfileCommitResult> {
		const file = this.captures.get(capture);
		if (!file) throw new Error("Reopen the watch editor before saving.");
		const current = this.targets(file);
		if (
			originalKey === undefined &&
			current.some(
				(item) => watchTargetKey(item) === watchTargetKey(target),
			)
		)
			throw new Error(
				"This target is already watched. Open Edit watch rules instead of replacing it from Add.",
			);
		if (
			originalKey !== undefined &&
			(!current.some((item) => watchTargetKey(item) === originalKey) ||
				originalKey !== watchTargetKey(target))
		)
			throw new Error(
				"The original watched target changed. Reopen its editor.",
			);
		const targets = replaceWatchTarget(current, target, originalKey);
		const validated = normalizeWatchProfile({ schemaVersion: 3, targets });
		return this.commit(
			{ sources: [file], changes: [{ ...file, after: json(validated) }] },
			active,
		);
	}
	private review(
		kind: ProfileReview["kind"],
		title: string,
		action: string,
		details: string[],
		plan: Plan,
	): ProfileReview {
		const changed = plan.changes.filter((file) => file.raw !== file.after);
		const result = Object.freeze({
			kind,
			title,
			action,
			destinations: Object.freeze(changed.map((file) => file.path)),
			details: Object.freeze(details),
			changes: changed.length,
		});
		this.reviews.set(result, { ...plan, changes: changed });
		return result;
	}
	private async recoverable(
		action: "stop" | "reset",
		profile: RawFile,
		after: string | null,
	): Promise<Plan> {
		const recovery = await this.read(
			WATCH_RECOVERY_FILENAME,
			8 * PROFILE_LIMIT,
		);
		const record: Recovery = {
			schemaVersion: 1,
			action,
			createdAt: new Date().toISOString(),
			before: profile.raw,
			after,
		};
		return {
			sources: [profile, recovery],
			changes:
				profile.raw === after
					? []
					: [
							{ ...recovery, after: json(record) },
							{ ...profile, after },
						],
		};
	}
	async reviewStop(key: string): Promise<ProfileReview> {
		this.assertRunning();
		const file = await this.read(WATCH_PROFILE_FILENAME);
		const targets = this.targets(file);
		const target = targets.find((item) => watchTargetKey(item) === key);
		if (!target)
			throw new Error(
				"This target is no longer watched. Reopen Monitoring.",
			);
		const next = targets.filter((item) => watchTargetKey(item) !== key);
		return this.review(
			"stop",
			`Stop watching ${target.name}`,
			"Stop watching",
			[
				`${target.checks.length} setting rule${target.checks.length === 1 ? "" : "s"} and this watched target will be removed.`,
				"The target's installation, enablement and live preferences stay unchanged.",
				"A recovery copy of the previous watch profile will replace the last recovery copy.",
			],
			await this.recoverable(
				"stop",
				file,
				json({ schemaVersion: 3, targets: next }),
			),
		);
	}
	async reviewReset(): Promise<ProfileReview> {
		this.assertRunning();
		const file = await this.read(WATCH_PROFILE_FILENAME);
		let current =
			"The current override could not be parsed; its exact bytes will be kept for recovery.";
		try {
			const targets = this.targets(file);
			current = `Replaces ${targets.length} current targets and ${targets.reduce((n, t) => n + t.checks.length, 0)} rules with the bundled profile.`;
		} catch {
			/* Explicit reset can recover a malformed override without interpreting it. */
		}
		const defaults = builtInWatchProfile().targets;
		return this.review(
			"reset",
			"Restore bundled watch profile",
			"Restore bundled defaults",
			[
				current,
				`Bundled profile: ${defaults.length} targets, ${defaults.reduce((n, t) => n + t.checks.length, 0)} setting rules.`,
				`Removes only ${file.path}; no live plugin settings change.`,
				"The previous override is kept in a recovery copy.",
				"This replaces the last recovery copy with the current override.",
			],
			await this.recoverable("reset", file, null),
		);
	}
	async reviewRestore(): Promise<ProfileReview> {
		this.assertRunning();
		const file = await this.read(WATCH_PROFILE_FILENAME);
		const recovery = await this.read(
			WATCH_RECOVERY_FILENAME,
			8 * PROFILE_LIMIT,
		);
		if (recovery.raw === null)
			throw new Error("No saved watch-profile recovery is available.");
		const value: unknown = parseProfileJson(recovery.raw);
		if (!value || typeof value !== "object" || Array.isArray(value))
			throw new Error("The recovery record is invalid.");
		const record = value as Partial<Recovery>;
		if (
			record.schemaVersion !== 1 ||
			!["stop", "reset"].includes(record.action ?? "") ||
			typeof record.createdAt !== "string" ||
			!(record.before === null || typeof record.before === "string") ||
			!(record.after === null || typeof record.after === "string")
		)
			throw new Error(
				"The recovery record is unsupported or incomplete.",
			);
		if (file.raw !== record.after)
			throw new Error(
				"The watch profile changed after this recovery copy. It will not be overwritten. Review the saved recovery file separately.",
			);
		return this.review(
			"restore",
			"Restore previous watch profile",
			"Restore previous profile",
			[
				`Undoes the reviewed ${record.action} from ${record.createdAt}.`,
				"Restores the exact previous override, or returns to bundled defaults if there was no override.",
				"The current profile must still match the recorded result. Live plugin settings stay unchanged.",
			],
			{
				sources: [file, recovery],
				changes: [
					{ ...file, after: record.before },
					{ ...recovery, after: null },
				],
			},
		);
	}
	async reviewImport(): Promise<ProfileReview> {
		this.assertRunning();
		const file = await this.read(WATCH_PROFILE_FILENAME);
		const sources = await this.communitySources();
		const incoming = await communityInstallManagerWatches(this.app, {
			list:
				sources[0].raw === null ? [] : parseProfileJson(sources[0].raw),
			settings:
				sources[1].raw === null ? {} : parseProfileJson(sources[1].raw),
		});
		const targets = this.targets(file);
		let added = 0;
		let replaced = 0;
		for (const target of incoming) {
			const old = targets.find(
				(t) => watchTargetKey(t) === watchTargetKey(target),
			);
			for (const check of target.checks)
				if (old?.checks.some((c) => c.path === check.path)) replaced++;
				else added++;
			mergeWatchTarget(targets, target);
		}
		return this.review(
			"import",
			"Import watch expectations",
			"Import reviewed expectations",
			[
				"Direction: Community Install Manager profiles → QWS watch profile.",
				`${incoming.length} community targets; ${added} added setting rules; ${replaced} existing rules replaced.`,
				"Other watches remain. This changes expectations only, without applying live preferences.",
			],
			{
				sources: [file, ...sources],
				changes: [
					{
						...file,
						after: incoming.length
							? json(
									normalizeWatchProfile({
										schemaVersion: 3,
										targets,
									}),
								)
							: file.raw,
					},
				],
			},
		);
	}
	private async communitySources(): Promise<[RawFile, RawFile]> {
		const [list, settings] = await Promise.all([
			this.read("community-plugins-list.json"),
			this.read("community-plugins-settings.json"),
		]);
		if (list.raw !== null && !Array.isArray(parseProfileJson(list.raw)))
			throw new Error(
				`${list.path} must contain a JSON array; it will not be replaced.`,
			);
		if (settings.raw !== null) {
			const value: unknown = parseProfileJson(settings.raw);
			if (!value || typeof value !== "object" || Array.isArray(value))
				throw new Error(
					`${settings.path} must contain a JSON object; it will not be replaced.`,
				);
		}
		return [list, settings];
	}
	async reviewExport(): Promise<ProfileReview> {
		this.assertRunning();
		const file = await this.read(WATCH_PROFILE_FILENAME);
		const [list, settings] = await this.communitySources();
		const result = buildCommunityManagerExport(
			this.targets(file),
			list.raw === null ? [] : parseProfileJson(list.raw),
			settings.raw === null ? {} : parseProfileJson(settings.raw),
		);
		return this.review(
			"export",
			"Export watch expectations",
			"Export reviewed expectations",
			[
				"Direction: QWS watch profile → Community Install Manager profiles.",
				`${result.addedPlugins} IDs added; ${result.exportedSettings} exact values exported; ${result.skippedChecks} non-exact or unsafe rules skipped.`,
				"Unrelated entries and version pins remain. Export does not apply live preferences.",
			],
			{
				sources: [file, list, settings],
				changes: [
					{ ...list, after: json(result.pluginList) },
					{ ...settings, after: json(result.settings) },
				],
			},
		);
	}
	async apply(
		review: ProfileReview,
		active: () => void,
	): Promise<ProfileCommitResult> {
		const plan = this.reviews.get(review);
		if (!plan || this.applied.has(review))
			throw new Error(
				"Review this profile action again before applying it.",
			);
		if (this.pending.has(review))
			throw new Error("This profile action is already running.");
		this.pending.add(review);
		try {
			const result = await this.commit(plan, active);
			this.applied.add(review);
			return result;
		} finally {
			this.pending.delete(review);
		}
	}
	private async assertSources(files: readonly RawFile[]): Promise<void> {
		for (const file of files) {
			if (!file.path.startsWith(this.app.vault.configDir + "/"))
				throw new Error(
					"The vault configuration directory changed. Review again.",
				);
			const raw = (await this.app.vault.adapter.exists(file.path))
				? await this.app.vault.adapter.read(file.path)
				: null;
			if (raw !== file.raw)
				throw new Error(
					`${file.path} changed after review. Review again before retrying.`,
				);
		}
	}
	private async write(path: string, raw: string | null): Promise<void> {
		if (raw === null) {
			if (await this.app.vault.adapter.exists(path))
				await this.app.vault.adapter.remove(path);
		} else await this.app.vault.adapter.write(path, raw);
	}
	private commit(
		plan: Plan,
		active: () => void,
	): Promise<ProfileCommitResult> {
		const run = this.queue
			.catch(() => undefined)
			.then(async () => {
				this.assertRunning();
				active();
				await this.assertSources(plan.sources);
				this.assertRunning();
				active();
				for (const file of plan.changes)
					if (
						file.after !== null &&
						new TextEncoder().encode(file.after).length >
							(file.path === this.path(WATCH_RECOVERY_FILENAME)
								? 8 * PROFILE_LIMIT
								: PROFILE_LIMIT)
					)
						throw new Error(
							`${file.path} would exceed the profile size limit. No files were changed.`,
						);
				const started: Change[] = [];
				try {
					for (const change of plan.changes) {
						await this.assertSources([change]);
						started.push(change);
						await this.write(change.path, change.after);
					}
				} catch (error) {
					for (const change of [...started].reverse()) {
						try {
							const now = (await this.app.vault.adapter.exists(
								change.path,
							))
								? await this.app.vault.adapter.read(change.path)
								: null;
							if (now === change.raw) continue;
							if (now !== change.after)
								throw new Error(
									"The file no longer contains this operation's exact bytes.",
								);
							await this.write(change.path, change.raw);
						} catch (rollback) {
							throw new Error(
								`Profile action failed: ${String(error)} Recovery needs attention at ${change.path}: ${String(rollback)}. Earlier recovery data was kept.`,
								{ cause: error },
							);
						}
					}
					throw error;
				}
				try {
					await this.changed();
					return {};
				} catch (error) {
					return {
						reloadWarning: `Profile files were saved, but Monitoring could not reload them: ${String(error)}. Reopen Monitoring to recheck.`,
					};
				}
			});
		this.queue = run.then(
			() => undefined,
			() => undefined,
		);
		return run;
	}
	dispose(): Promise<void> {
		this.closed = true;
		return this.queue.catch(() => undefined);
	}
}
