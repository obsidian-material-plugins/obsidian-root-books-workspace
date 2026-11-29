import type { IntegrationAudit, WatchedTarget } from "./types";

export interface WatchAuditSnapshot {
	checking: boolean;
	targets: number;
	rules: number;
	audits: readonly IntegrationAudit[] | null;
	checkedAt: number | null;
	error: string | null;
	profileIssue: string | null;
}

/** Read-only receipts: an older audit cannot describe a newly edited profile. */
export class WatchAuditState {
	private epoch = 0;
	private value: WatchAuditSnapshot = {
		checking: false,
		targets: 0,
		rules: 0,
		audits: null,
		checkedAt: null,
		error: null,
		profileIssue: null,
	};
	constructor(private readonly changed: () => void = () => {}) {}
	current(): WatchAuditSnapshot {
		return structuredClone(this.value);
	}
	setProfile(targets: readonly WatchedTarget[], issue: string | null): void {
		this.epoch++;
		this.value = {
			checking: false,
			targets: targets.length,
			rules: targets.reduce(
				(sum, target) => sum + target.checks.length,
				0,
			),
			audits: null,
			checkedAt: null,
			error: null,
			profileIssue: issue,
		};
		this.changed();
	}
	begin(): number {
		this.value.checking = true;
		this.changed();
		return ++this.epoch;
	}
	succeed(
		receipt: number,
		audits: readonly IntegrationAudit[],
		at = Date.now(),
	): boolean {
		if (receipt !== this.epoch) return false;
		this.value = {
			...this.value,
			checking: false,
			audits: structuredClone([...audits]),
			checkedAt: at,
			error: null,
		};
		this.changed();
		return true;
	}
	fail(receipt: number, error: unknown): void {
		if (receipt !== this.epoch) return;
		this.value = {
			...this.value,
			checking: false,
			error: error instanceof Error ? error.message : String(error),
		};
		this.changed();
	}
	stop(): void {
		this.epoch++;
		this.value.checking = false;
	}
}

export function watchCoverageText(state: WatchAuditSnapshot): string {
	const coverage = `${state.targets} configured target${state.targets === 1 ? "" : "s"} · ${state.rules} setting rule${state.rules === 1 ? "" : "s"}`;
	if (!state.audits)
		return `${coverage} · ${state.error ? "Check unavailable" : state.checking ? "Checking…" : "Not checked yet"}`;
	const matching = state.audits.filter((audit) => audit.configured).length;
	return `${coverage} · ${matching} of ${state.audits.length} targets match${state.error ? " at the last successful check" : ""}`;
}
