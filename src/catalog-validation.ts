import Ajv2020 from "ajv/dist/2020.js";
import type { AnySchemaObject } from "ajv";
import { parseDocument } from "yaml";
import snapshot from "./catalog-validation/contracts.json";
import type {
	CompatibleProperty,
	CompatibleCapability,
	CompatibleProvider,
	CompatibleRegistry,
	ContractReference,
} from "./catalog-types";

export const MAX_CATALOG_BYTES = 256 * 1024;
interface ContractVersion {
	kind?: string;
	version: number;
	status: string;
	schema?: string;
	frontmatter?: { key: string; scope: string; aliases: unknown[] }[];
}
interface TrustedContracts {
	catalog: {
		contracts: { id: string; kind: string; versions: ContractVersion[] }[];
	};
	schemas: Record<string, AnySchemaObject>;
}
const trusted = snapshot as unknown as TrustedContracts;
let validator: Ajv2020 | undefined;
function schemas(): Ajv2020 {
	if (!validator) {
		validator = new Ajv2020({
			allErrors: false,
			strict: true,
			strictTypes: false,
			ownProperties: true,
		});
		for (const schema of Object.values(trusted.schemas))
			validator.addSchema(schema);
	}
	return validator;
}
function ensure(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(message);
}
export function sameCatalogData(left: unknown, right: unknown): boolean {
	return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}
function canonical(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(canonical);
	if (!value || typeof value !== "object") return value;
	return Object.fromEntries(
		Object.entries(value)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([key, item]) => [key, canonical(item)]),
	);
}
function validateSchema<T>(
	relative: string,
	value: unknown,
): asserts value is T {
	const [file, pointer] = relative.split("#");
	const schema = file ? trusted.schemas[file] : undefined;
	ensure(
		schema && typeof schema.$id === "string",
		"This catalog needs an unsupported contract. Update Quartz Workspace Sync before using it.",
	);
	const check = schemas().getSchema<T>(
		`${schema.$id}${pointer ? `#${pointer}` : ""}`,
	);
	ensure(check, "Unsupported contract schema reference.");
	ensure(
		check(value),
		`Invalid catalog data: ${schemas().errorsText(check.errors)}`,
	);
}
function text(value: string, maxWords = Infinity): void {
	ensure(value.trim(), "Text must be nonempty.");
	ensure(!/[<>`\r\n]|\[[^\]]*\]\(/u.test(value), "Text must be plain text.");
	ensure(
		value.trim().split(/\s+/u).length <= maxWords,
		"Description exceeds 50 words.",
	);
}
function contractEntry(reference: ContractReference): ContractVersion {
	const contract = trusted.catalog.contracts.find(
		({ id }) => id === reference.id,
	);
	const version = contract?.versions.find(
		({ version }) => version === reference.version,
	);
	ensure(
		version,
		`Unknown contract ${reference.id}/v${reference.version}. Update Quartz Workspace Sync before using this catalog.`,
	);
	ensure(
		!["retired", "deprecated"].includes(version.status),
		"Owner must be current.",
	);
	return { ...version, kind: contract?.kind };
}
export function validateCompatiblePropertyShape(
	value: unknown,
): asserts value is CompatibleProperty {
	validateSchema<CompatibleProperty>(
		"contracts/property-descriptor/v1/schema.json",
		value,
	);
}

/** Only trusted bundled schemas validate a value; downloaded schemas never run. */
export function compatiblePropertyValueIsValid(
	property: CompatibleProperty,
	value: unknown,
): boolean {
	try {
		validateSchema(property.valueSchema, value);
		return true;
	} catch {
		return false;
	}
}
export function validateCompatibleProperty(
	value: unknown,
): asserts value is CompatibleProperty {
	validateCompatiblePropertyShape(value);
	const owner = contractEntry(value.owner);
	const declaration = owner.frontmatter?.find(({ key }) => key === value.key);
	ensure(declaration, "Key is not declared by the owner contract.");
	ensure(
		value.scope === declaration.scope,
		"Scope differs from owner contract.",
	);
	ensure(
		sameCatalogData(value.aliases, declaration.aliases),
		"Aliases differ from owner contract.",
	);
	text(value.description, 50);
	text(value.inheritanceRule);
	const [file, pointer] = value.valueSchema.split("#");
	ensure(file === owner.schema, "Value schema must belong to owner.");
	ensure(
		pointer === `/properties/${value.key}`,
		"Schema pointer must match canonical key.",
	);
	const schema = file ? trusted.schemas[file] : undefined;
	ensure(
		schema &&
			typeof schema.$id === "string" &&
			schemas().getSchema(`${schema.$id}#${pointer}`),
		"Unsupported value schema.",
	);
	if (value.default.kind === "value")
		validateSchema(value.valueSchema, value.default.value);
	const keys = new Set([value.key]);
	for (const alias of value.aliases) {
		ensure(!keys.has(alias.key), "Duplicate or canonical alias.");
		keys.add(alias.key);
		ensure(
			value.scope.startsWith("both-") || value.scope === alias.scope,
			"Alias scope differs from owner.",
		);
	}
}
function date(value: string, upperBound?: string): void {
	ensure(
		new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value,
		"Invalid calendar date.",
	);
	if (upperBound) ensure(value <= upperBound, "Review postdates snapshot.");
}
function safeUrl(value: string): void {
	const url = new URL(value);
	ensure(
		url.protocol === "https:" &&
			[
				"github.com",
				"raw.githubusercontent.com",
				"docs.obsidian.md",
				"help.obsidian.md",
			].includes(url.hostname),
		"Unsupported catalog URL.",
	);
	ensure(
		!url.username && !url.password && !url.port,
		"Credentials and ports are forbidden in catalog URLs.",
	);
	ensure(
		!value.includes("\\") &&
			![...value].some(
				(character) =>
					character.charCodeAt(0) <= 32 ||
					character.charCodeAt(0) === 127,
			),
		"Unsafe URL.",
	);
}
function pinned(provider: CompatibleProvider, evidence: string): boolean {
	const repository = provider.repository.slice("https://github.com/".length);
	const actual = new URL(evidence).href;
	return (
		actual.startsWith(
			`${provider.repository}/blob/${provider.package.revision}/`,
		) ||
		actual.startsWith(
			`https://raw.githubusercontent.com/${repository}/${provider.package.revision}/`,
		)
	);
}
export function parseCompatibleRegistry(raw: string): CompatibleRegistry {
	ensure(
		Buffer.byteLength(raw, "utf8") <= MAX_CATALOG_BYTES,
		"Catalog exceeds 256 KiB.",
	);
	const value: unknown = JSON.parse(raw);
	// JSON.parse discards earlier duplicate keys, including escaped spellings.
	// Check the original mapping keys before trusting the parsed snapshot.
	ensure(
		parseDocument(raw, { uniqueKeys: true, strict: true }).errors.length ===
			0,
		"Catalog JSON contains duplicate keys or invalid mappings.",
	);
	validateSchema<CompatibleRegistry>(
		"contracts/compatible-plugin-registry/v1/schema.json",
		value,
	);
	date(value.publishedOn);
	const properties = new Map<string, CompatibleProperty>();
	const keys = new Set<string>();
	for (const property of value.properties) {
		ensure(!properties.has(property.id), "Duplicate descriptor id.");
		properties.set(property.id, property);
		for (const key of [
			property.key,
			...property.aliases.map(({ key }) => key),
		]) {
			ensure(!keys.has(key), "Two owners for a key or alias.");
			keys.add(key);
		}
	}
	for (const property of value.properties)
		validateCompatibleProperty(property);
	const capabilities = new Map<string, CompatibleCapability>();
	for (const capability of value.capabilities ?? []) {
		ensure(
			!capabilities.has(capability.id) && !properties.has(capability.id),
			"Duplicate capability id.",
		);
		capabilities.set(capability.id, capability);
		text(capability.name);
		text(capability.description, 50);
		const contract = contractEntry(capability.owner);
		ensure(
			(capability.kind === "runtime"
				? "runtime-capability"
				: "document") === contract.kind,
			"Capability kind differs from contract.",
		);
	}
	const providerIds = new Set<string>();
	const provided = new Set<string>();
	const providedCapabilities = new Set<string>();
	for (const provider of value.providers) {
		ensure(!providerIds.has(provider.id), "Duplicate provider id.");
		providerIds.add(provider.id);
		text(provider.name);
		text(provider.verification.note);
		contractEntry(provider.implements);
		ensure(
			provider.propertyIds.length || provider.capabilityIds?.length,
			"Provider must offer at least one property or capability.",
		);
		safeUrl(provider.repository);
		if (provider.classification === "organization")
			ensure(
				provider.repository.startsWith(
					"https://github.com/obsidian-material-plugins/",
				),
				"Organization attribution mismatch.",
			);
		for (const id of provider.propertyIds) {
			const property = properties.get(id);
			ensure(property, `Unknown property ${id}.`);
			ensure(
				sameCatalogData(provider.implements, property.owner),
				"Provider contract differs from owner.",
			);
			provided.add(id);
		}
		for (const id of provider.capabilityIds ?? []) {
			const capability = capabilities.get(id);
			ensure(capability, `Unknown capability ${id}.`);
			ensure(
				sameCatalogData(provider.implements, capability.owner),
				"Provider contract differs from capability owner.",
			);
			providedCapabilities.add(id);
		}
		date(provider.verification.reviewedOn, value.publishedOn);
		for (const evidence of provider.verification.evidence)
			safeUrl(evidence);
		ensure(
			provider.verification.evidence.some((evidence) =>
				pinned(provider, evidence),
			),
			"Evidence must include pinned provider source.",
		);
		const installation = provider.installation;
		if (installation.kind === "documentation") {
			safeUrl(installation.url);
			continue;
		}
		safeUrl(installation.verification.url);
		date(installation.verification.reviewedOn, value.publishedOn);
		if (installation.kind === "quartz-github") {
			ensure(
				installation.source ===
					`github:${provider.repository.slice("https://github.com/".length)}`,
				"Install source differs from provider.",
			);
			ensure(
				pinned(provider, installation.verification.url),
				"Install method needs pinned evidence.",
			);
		} else
			ensure(
				/^https:\/\/(?:github\.com\/obsidianmd\/obsidian-releases\/blob|raw\.githubusercontent\.com\/obsidianmd\/obsidian-releases)\/(?:master|[a-f0-9]{40})\/community-plugins\.json$/u.test(
					installation.verification.url,
				),
				"Install ID needs Community Directory evidence.",
			);
	}
	ensure(
		provided.size === properties.size,
		"Every property needs a reviewed provider.",
	);
	ensure(
		providedCapabilities.size === capabilities.size,
		"Every capability needs a reviewed provider.",
	);
	return value;
}
