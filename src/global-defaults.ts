import { TFile } from "obsidian";
import type { App } from "obsidian";
import { parseDocument } from "yaml";
import type { FolderNoteConventionResolver } from "./folder-note-convention";
import type { PortableProperty } from "./property-organizer";
import { settingsNoteWriteGate } from "./settings-note-write-gate";

export interface DefaultAddition {
	readonly key: string;
	readonly yaml: string;
	readonly owner: string;
}
export interface DefaultsReview {
	readonly path: string;
	readonly additions: readonly DefaultAddition[];
}

/** Add missing approved values without moving or serializing authored YAML. */
export function planGlobalDefaults(
	source: string,
	properties: readonly PortableProperty[],
) {
	const match = /^(---\r?\n)([\s\S]*?)(\r?\n---)(?=\r?\n|$)/.exec(source);
	if (!match && source.startsWith("---"))
		throw new Error(
			"Repair the incomplete frontmatter before reviewing defaults.",
		);
	const document = parseDocument(match?.[2] ?? "", {
		strict: true,
		uniqueKeys: true,
	});
	if (document.errors.length)
		throw new Error(
			"Repair invalid or duplicate frontmatter before reviewing defaults.",
		);
	let values: unknown;
	try {
		values = document.toJS({ maxAliasCount: 100 });
	} catch {
		throw new Error(
			"Repair frontmatter aliases before reviewing defaults.",
		);
	}
	if (
		values !== null &&
		(typeof values !== "object" || Array.isArray(values))
	)
		throw new Error("Frontmatter must be a property mapping.");
	const additions: DefaultAddition[] = [];
	const seen = new Set(Object.keys(values ?? {}));
	for (const property of properties) {
		if (
			property.scope === "local" ||
			property.defaultYaml === undefined ||
			seen.has(property.key)
		)
			continue;
		if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(property.key))
			throw new Error("An approved default has an invalid property key.");
		seen.add(property.key);
		additions.push({
			key: property.key,
			yaml: property.defaultYaml,
			owner: property.owner,
		});
	}
	if (!additions.length) return { after: source, additions };
	const newline = (match?.[1] ?? source).includes("\r\n") ? "\r\n" : "\n";
	const inserted = additions
		.map((item) => `${item.key}: ${item.yaml.replace(/\r?\n/g, newline)}`)
		.join(newline);
	const after = match
		? match[1]! +
			match[2]! +
			(match[2] ? newline : "") +
			inserted +
			match[3]! +
			source.slice(match[0].length)
		: `---${newline}${inserted}${newline}---${newline}${source}`;
	const check = parseDocument(
		/^(---\r?\n)([\s\S]*?)(\r?\n---)/.exec(after)![2]!,
		{ strict: true, uniqueKeys: true },
	);
	if (check.errors.length)
		throw new Error(
			"The approved defaults cannot be safely inserted into this frontmatter.",
		);
	return { after, additions };
}

interface ReviewedPlan {
	file: TFile;
	source: string;
	after: string;
	path: string;
	convention: string;
	properties: string;
}
export class GlobalDefaultsController {
	private readonly reviews = new WeakMap<DefaultsReview, ReviewedPlan>();
	private readonly running = new Set<Promise<void>>();
	private stopped = false;
	private applying = false;
	constructor(
		private readonly app: App,
		private readonly convention: FolderNoteConventionResolver,
		private readonly properties: () => readonly PortableProperty[],
		private readonly assertRunning: () => void,
	) {}
	private assertActive(surface: () => void): void {
		if (this.stopped)
			throw new Error(
				"Property tools have stopped. Reopen this review after enabling the plugin.",
			);
		this.assertRunning();
		surface();
	}
	async review(
		surface: () => void = () => undefined,
	): Promise<DefaultsReview> {
		this.assertActive(surface);
		await this.convention.refreshAppliedConvention(true);
		this.assertActive(surface);
		if (this.convention.issue) throw new Error(this.convention.issue);
		const path = this.convention.rootPath();
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile))
			throw new Error(
				`Global settings note not found: ${path}. Create it explicitly, then review again.`,
			);
		const signature = JSON.stringify(this.convention.snapshot());
		const properties = this.properties();
		const source = await this.app.vault.read(file);
		this.assertActive(surface);
		const plan = planGlobalDefaults(source, properties);
		const review: DefaultsReview = Object.freeze({
			path,
			additions: Object.freeze(
				plan.additions.map((item) => Object.freeze(item)),
			),
		});
		this.reviews.set(review, {
			file,
			source,
			after: plan.after,
			path,
			convention: signature,
			properties: JSON.stringify(properties),
		});
		return review;
	}
	async apply(
		review: DefaultsReview,
		surface: () => void = () => undefined,
	): Promise<void> {
		this.assertActive(surface);
		const plan = this.reviews.get(review);
		if (!plan)
			throw new Error(
				"This review is no longer available. Review defaults again.",
			);
		if (this.applying)
			throw new Error("A defaults operation is already pending.");
		this.applying = true;
		const task = settingsNoteWriteGate().write(async () => {
			this.assertActive(surface);
			await this.convention.refreshAppliedConvention(true);
			this.assertActive(surface);
			if (
				this.convention.issue ||
				JSON.stringify(this.convention.snapshot()) !==
					plan.convention ||
				this.convention.rootPath() !== plan.path ||
				this.app.vault.getAbstractFileByPath(plan.path) !== plan.file ||
				JSON.stringify(this.properties()) !== plan.properties
			)
				throw new Error(
					"The note location or approved defaults changed. Review again before adding values.",
				);
			if (plan.after === plan.source) return;
			await this.app.vault.process(plan.file, (current) => {
				this.assertActive(surface);
				if (current !== plan.source)
					throw new Error(
						"The global note changed since review. Review again; no values were added.",
					);
				return plan.after;
			});
			this.reviews.delete(review);
		});
		this.running.add(task);
		try {
			await task;
		} finally {
			this.running.delete(task);
			this.applying = false;
		}
	}
	async dispose(): Promise<void> {
		this.stopped = true;
		await Promise.allSettled(this.running);
	}
}
