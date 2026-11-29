import assert from "node:assert/strict";
import test from "node:test";
import { filenameAgreement } from "../src/filename-agreement";

test("nonempty but disagreeing source names report exact local/global mismatches without mutation", () => {
	const convention = {
		pattern: "_settings",
		rootPath: "Global.md",
		extension: ".md",
	};
	const folders = {
		folderNoteName: "index",
		folderNoteType: ".md",
		storageLocation: "insideFolder",
	};
	const sort = {
		indexNoteNameForFolderNotes: "index",
		additionalSortspecFile: "",
	};
	const original = structuredClone({ folders, sort });
	assert.ok(
		filenameAgreement(convention, folders, sort, "Vault").every(
			(item) => item.status === "warning",
		),
	);
	assert.deepEqual({ folders, sort }, original);
	folders.folderNoteName = "_settings";
	sort.indexNoteNameForFolderNotes = "_settings";
	sort.additionalSortspecFile = "Global.md";
	assert.ok(
		filenameAgreement(convention, folders, sort, "Vault").every(
			(item) => item.status === "ok",
		),
	);
	assert.ok(
		filenameAgreement(convention, {}, {}, "Vault").every(
			(item) => item.status === "warning",
		),
	);
});
