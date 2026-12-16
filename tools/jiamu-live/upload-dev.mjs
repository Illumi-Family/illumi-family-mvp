import { execFile } from "node:child_process";
import { appendFile, readFile, readdir, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";

const run = promisify(execFile);
const [preparedDir, sessionArg, journalArg] = process.argv.slice(2);
const supportedSessions = ["session-01", "session-02"];
if (!preparedDir || (sessionArg && !supportedSessions.includes(sessionArg))) {
	throw new Error("Usage: node tools/jiamu-live/upload-dev.mjs <prepared-directory> [session] [upload-journal]");
}

const bucket = "illumi-family-files-dev";
const objectPrefix = `${bucket}/jiamu-camp/live`;
const contentTypes = {
	".webp": "image/webp",
	".mp4": "video/mp4",
	".js": "text/javascript; charset=utf-8",
	".html": "text/html; charset=utf-8",
};

const journal = journalArg ?? join(preparedDir, ".dev-uploaded-assets");
const uploaded = new Set(
	(await readFile(journal, "utf8").catch((error) => {
		if (error.code === "ENOENT") return "";
		throw error;
	})).split("\n"),
);

const upload = async (key, file) => {
	const extension = extname(file);
	const args = [
		"exec", "wrangler", "r2", "object", "put", `${objectPrefix}/${key}`,
		"--env", "dev", "--remote", "--file", file, "--content-type", contentTypes[extension],
	];
	for (let attempt = 1; attempt <= 4; attempt++) {
		try {
			await run("pnpm", args, { timeout: extension === ".mp4" ? 180_000 : 60_000 });
			return;
		} catch (error) {
			if (attempt === 4) throw error;
			console.warn(`Retrying ${key} after upload attempt ${attempt}`);
			await delay(1000 * attempt);
		}
	}
};

const uploadAsset = async ({ key, file }) => {
	await upload(key, file);
	await appendFile(journal, `${key}\n`);
};

const sessions = sessionArg ? [sessionArg] : supportedSessions;
const jobs = [];
for (const session of sessions) {
	const dir = join(preparedDir, session);
	const index = await stat(join(dir, "index.html"));
	if (!index.isFile() || index.size === 0) throw new Error(`Missing HTML for ${session}`);
	const assets = await readdir(join(dir, "assets"));
	if (assets.length === 0 || assets.some((name) => !/^[a-f0-9]{64}\.(webp|mp4|js)$/.test(name))) {
		throw new Error(`Invalid prepared assets for ${session}`);
	}
	for (const name of assets) {
		jobs.push({ key: `${session}/assets/${name}`, file: join(dir, "assets", name) });
	}
}

const pending = jobs.filter(({ key }) => !uploaded.has(key));
const imagesAndScripts = pending.filter(({ file }) => extname(file) !== ".mp4");
const videos = pending.filter(({ file }) => extname(file) === ".mp4");
console.log(`Uploading ${pending.length} pending assets of ${jobs.length}`);
const queue = imagesAndScripts.entries();
const errors = [];
await Promise.all(
	Array.from({ length: 6 }, async () => {
		for (const [index, { key, file }] of queue) {
			try {
				await uploadAsset({ key, file });
				if ((index + 1) % 20 === 0) console.log(`Uploaded asset ${index + 1}/${imagesAndScripts.length}`);
			} catch (error) {
				errors.push(error);
			}
		}
	}),
);
if (errors.length > 0) throw new AggregateError(errors, "Dev R2 asset uploads failed");
for (const { key, file } of videos) {
	await uploadAsset({ key, file });
	console.log(`Uploaded MP4 asset ${key}`);
}

for (const session of sessions) {
	await upload(`${session}/index.html`, join(preparedDir, session, "index.html"));
	console.log(`Published ${session} HTML to the private dev bucket`);
}
