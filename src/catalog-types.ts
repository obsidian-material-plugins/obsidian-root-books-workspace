export interface ContractReference {
	id: string;
	version: number;
}
export interface PropertyAlias {
	key: string;
	scope: "global" | "local";
	mode: "read-only-migration";
	conflict: "report";
}
export interface CompatibleProperty {
	contract: "property-descriptor/v1";
	id: string;
	key: string;
	owner: ContractReference;
	description: string;
	scope: "global" | "local" | "both-inherited" | "both-targeted";
	inheritance: "none" | "replace" | "merge" | "targeted";
	inheritanceRule: string;
	valueSchema: string;
	missing: string;
	invalid: string;
	empty: string;
	default:
		| { kind: "value"; value: unknown }
		| { kind: "consumer-defined" | "none" };
	permissions: {
		readers: "any-compatible-plugin";
		writers: "one-active-provider-per-host";
		explicitDelegation: boolean;
		backgroundWrites: "forbidden" | "owner-only";
		defaultInsertion: "never" | "global-opt-in";
	};
	editorHint: "text" | "boolean" | "number" | "multiline" | "read-only";
	aliases: PropertyAlias[];
}
interface Evidence {
	url: string;
	reviewedOn: string;
}
export interface CompatibleCapability {
	id: string;
	name: string;
	description: string;
	owner: ContractReference;
	kind: "per-note" | "runtime";
}
export interface CompatibleProvider {
	id: string;
	name: string;
	host: "obsidian" | "quartz";
	classification: "organization" | "third-party";
	repository: string;
	implements: ContractReference;
	propertyIds: string[];
	capabilityIds?: string[];
	access: ("read" | "write")[];
	package: { version: string; revision: string };
	installation:
		| { kind: "obsidian-community"; id: string; verification: Evidence }
		| { kind: "quartz-github"; source: string; verification: Evidence }
		| { kind: "documentation"; url: string };
	verification: { reviewedOn: string; evidence: string[]; note: string };
}
export interface CompatibleRegistry {
	contract: "compatible-plugin-registry/v1";
	registryVersion: 1;
	revision: number;
	publishedOn: string;
	properties: CompatibleProperty[];
	capabilities?: CompatibleCapability[];
	providers: CompatibleProvider[];
}
