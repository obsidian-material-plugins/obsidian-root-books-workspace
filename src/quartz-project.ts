import { open, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { parseDocument } from "yaml";
import type { CompatibleProvider } from "./compatible-catalog";

const MAX_FILE_BYTES = 1024 * 1024;
export interface QuartzProjectLink {
	configPath: string;
	vaultPath: string;
	verification: "default-content" | "user-confirmed";
}
export interface QuartzProviderStatus {
	state:
		"unknown" | "not-configured" | "enabled" | "disabled" | "inconsistent";
	detail: string;
	filesPresent?: boolean;
	lockedRevision?: string;
}
export interface QuartzProjectStatus {
	link?: QuartzProjectLink;
	needsConfirmation: boolean;
	providers: Record<string, QuartzProviderStatus>;
}

function object(value: unknown): Record<string, unknown> | null {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}
function inside(root: string, candidate: string): boolean {
	const relative = path.relative(root, candidate);
	return (
		relative !== ".." &&
		!relative.startsWith(`..${path.sep}`) &&
		!path.isAbsolute(relative)
	);
}
async function existing(pathname: string): Promise<string | null> {
	try {
		return await realpath(pathname);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
	}
}
async function readInside(
	root: string,
	relative: string,
): Promise<string | null> {
	const candidate = path.resolve(root, relative);
	if (!inside(root, candidate))
		throw new Error("Project file path leaves the selected project.");
	const actual = await existing(candidate);
	if (actual === null) return null;
	if (!inside(root, actual))
		throw new Error(
			`Project file resolves outside the selected project: ${relative}`,
		);
	const handle = await open(actual, "r");
	try {
		const info = await handle.stat();
		if (!info.isFile() || info.size > MAX_FILE_BYTES)
			throw new Error(
				`Unsupported or oversized project file: ${relative}`,
			);
		const buffer = Buffer.alloc(MAX_FILE_BYTES + 1);
		const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
		if (bytesRead > MAX_FILE_BYTES)
			throw new Error(`Oversized project file: ${relative}`);
		return buffer.subarray(0, bytesRead).toString("utf8");
	} finally {
		await handle.close();
	}
}

/** Existence only: no config contents are read until an explicit connection. */
export async function suggestQuartzConfig(
	vaultPath: string,
): Promise<string | null> {
	const candidate = path.join(path.dirname(vaultPath), "quartz.config.yaml");
	try {
		return (await stat(candidate)).isFile() ? candidate : null;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
	}
}

/** Explicitly linked projects only. Never execute a config or write to the project. */
export async function readQuartzProject(
	configPath: string,
	vaultPath: string,
	providers: readonly CompatibleProvider[],
	confirmCustomContent = false,
): Promise<QuartzProjectStatus> {
	if (
		!path.isAbsolute(configPath) ||
		path.basename(configPath) !== "quartz.config.yaml"
	)
		throw new Error("Choose an absolute path to quartz.config.yaml.");
	const project = await realpath(path.dirname(configPath));
	const vault = await realpath(vaultPath);
	const rawConfig = await readInside(project, "quartz.config.yaml");
	if (rawConfig === null)
		throw new Error("The selected Quartz configuration is missing.");
	const document = parseDocument(rawConfig, { uniqueKeys: true });
	if (document.errors.length)
		throw new Error("The Quartz configuration is invalid YAML.");
	const config = object(document.toJS({ maxAliasCount: 0 }) as unknown);
	if (!config || !Array.isArray(config.plugins))
		throw new Error(
			"Unsupported Quartz configuration: expected a plugins list.",
		);
	const defaultContent = await existing(path.join(project, "content"));
	if (defaultContent !== null && defaultContent !== vault)
		throw new Error(
			"This project's content directory points to a different vault. Choose another project or continue without Quartz status.",
		);
	if (defaultContent === null && !confirmCustomContent)
		return { needsConfirmation: true, providers: {} };

	const result: QuartzProjectStatus = {
		link: {
			configPath: path.join(project, "quartz.config.yaml"),
			vaultPath: vault,
			verification:
				defaultContent === null ? "user-confirmed" : "default-content",
		},
		needsConfirmation: false,
		providers: {},
	};
	let lock: Record<string, unknown> | null = null;
	let lockIssue = "";
	try {
		const raw = await readInside(project, "quartz.lock.json");
		const parsed = raw === null ? null : object(JSON.parse(raw) as unknown);
		if (parsed?.version !== "1.0.0" || !object(parsed.plugins))
			throw new Error("Missing or unsupported Quartz lockfile.");
		lock = object(parsed.plugins);
	} catch (error) {
		lockIssue = error instanceof Error ? error.message : String(error);
	}
	for (const provider of providers.filter(({ host }) => host === "quartz")) {
		const installation = provider.installation;
		if (
			installation.kind !== "quartz-github" ||
			!("source" in installation) ||
			!installation.source
		) {
			result.providers[provider.id] = {
				state: "unknown",
				detail: "This provider has documentation only; installation cannot be verified.",
			};
			continue;
		}
		const source = installation.source;
		const name = source.split("/").at(-1)!;
		if (!/^github:[A-Za-z0-9-]+\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(source))
			throw new Error("Unsupported provider installation source.");
		try {
			const entries = config.plugins
				.map(object)
				.filter((entry) => entry?.source === source);
			const locked = object(lock?.[name]);
			const manifestRaw = await readInside(
				project,
				`.quartz/plugins/${name}/package.json`,
			);
			const manifest =
				manifestRaw === null
					? null
					: object(JSON.parse(manifestRaw) as unknown);
			const filesPresent = manifest !== null;
			const manifestName = object(manifest?.quartz)?.name;
			const lockedRevision =
				typeof locked?.commit === "string" &&
				/^[a-f0-9]{40}$/.test(locked.commit)
					? locked.commit
					: undefined;
			const evidence = { filesPresent, lockedRevision };
			if (!lock) {
				result.providers[provider.id] = {
					state: "unknown",
					detail: lockIssue,
					...evidence,
				};
			} else if (!entries.length) {
				result.providers[provider.id] = {
					state:
						locked || filesPresent
							? "inconsistent"
							: "not-configured",
					detail:
						locked || filesPresent
							? "Not configured, but lockfile or installed files still list this provider."
							: "Not configured in this project.",
					...evidence,
				};
			} else if (
				entries.length !== 1 ||
				typeof entries[0]?.enabled !== "boolean" ||
				locked?.source !== source ||
				!lockedRevision ||
				manifestName !== name
			) {
				result.providers[provider.id] = {
					state: "inconsistent",
					detail: "Configuration, lockfile, and installed manifest do not agree. Review the project before assuming the provider is ready.",
					...evidence,
				};
			} else {
				const enabled = entries[0].enabled;
				result.providers[provider.id] = {
					state: enabled ? "enabled" : "disabled",
					detail: enabled
						? "Configured and enabled; installed files are present."
						: "Configured but disabled; installed files are present.",
					...evidence,
				};
			}
		} catch (error) {
			result.providers[provider.id] = {
				state: "unknown",
				detail: error instanceof Error ? error.message : String(error),
			};
		}
	}
	return result;
}

export function quartzLinkStorageKey(vaultPath: string): string {
	return `root-books-workspace:quartz-link:v1:${createHash("sha256").update(path.resolve(vaultPath)).digest("hex")}`;
}
export function readSavedQuartzLink(
	storage: Pick<Storage, "getItem">,
	vaultPath: string,
): QuartzProjectLink | null {
	try {
		const value = object(
			JSON.parse(
				storage.getItem(quartzLinkStorageKey(vaultPath)) ?? "null",
			) as unknown,
		);
		return value &&
			typeof value.configPath === "string" &&
			path.isAbsolute(value.configPath) &&
			value.vaultPath === vaultPath &&
			(value.verification === "default-content" ||
				value.verification === "user-confirmed")
			? (value as unknown as QuartzProjectLink)
			: null;
	} catch {
		return null;
	}
}
