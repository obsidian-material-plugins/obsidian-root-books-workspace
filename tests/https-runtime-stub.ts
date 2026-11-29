import { EventEmitter } from "node:events";

interface Scenario {
	status?: number;
	headers?: Record<string, string>;
	chunks?: Buffer[];
	interrupted?: boolean;
	error?: string;
	noResponse?: boolean;
}
let scenario: Scenario = {};
export const calls: { url: string; options: unknown; destroyed: boolean }[] =
	[];
export function setScenario(value: Scenario): void {
	scenario = value;
	calls.length = 0;
}
class Response extends EventEmitter {
	statusCode: number;
	headers: Record<string, string>;
	destroyed = false;
	constructor(value: Scenario) {
		super();
		this.statusCode = value.status ?? 200;
		this.headers = value.headers ?? {};
	}
	destroy(): void {
		this.destroyed = true;
	}
}
export function get(
	url: string,
	options: unknown,
	callback: (response: Response) => void,
): EventEmitter {
	const call = { url, options, destroyed: false };
	calls.push(call);
	const request = new EventEmitter() as EventEmitter & { destroy(): void };
	request.destroy = () => {
		call.destroyed = true;
	};
	const current = scenario;
	queueMicrotask(() => {
		if (current.noResponse || call.destroyed) return;
		if (current.error) {
			request.emit("error", new Error(current.error));
			return;
		}
		const response = new Response(current);
		callback(response);
		for (const chunk of current.chunks ?? []) {
			if (response.destroyed) return;
			response.emit("data", chunk);
		}
		if (!response.destroyed)
			response.emit(current.interrupted ? "aborted" : "end");
	});
	return request;
}
