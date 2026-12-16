import { execFile } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const [preparedDir] = process.argv.slice(2);
if (!preparedDir) throw new Error("Usage: node tools/jiamu-live/upload-dev.mjs <prepared-directory>");

const bucket = "illumi-family-files-dev";
const objectPrefix = `${bucket}/jiamu-camp/live`;
const contentTypes = {
	".webp": "image/webp",
	".mp4": "video/mp4",
	".js": "text/javascript; charset=utf-8",
	".html": "text/html; charset=utf-8",
};

const upload = async (key, file) => {
	const contentType = contentTypes[extname(file)];
	await run(
		"pnpm",
		[
			"exec", "wrangler", "r2", "object", "put", `${objectPrefix}/${key}`,
			"--env", "dev", "--remote", "--file", file, "--content-type", contentType,
		],
		{ timeout: extname(file) === ".mp4" ? 180_000 : 60_000 },
	);
};

const sessions = ["session-01", "session-02"];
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

const imagesAndScripts = jobs.filter(({ file }) => extname(file) !== ".mp4");
const videos = jobs.filter(({ file }) => extname(file) === ".mp4");
const queue = imagesAndScripts.entries();
const errors = [];
await Promise.all(
	Array.from({ length: 8 }, async () => {
		for (const [index, { key, file }] of queue) {
			if (errors.length > 0) break;
			try {
				await upload(key, file);
				if ((index + 1) % 20 === 0) console.log(`Uploaded asset ${index + 1}/${imagesAndScripts.length}`);
			} catch (error) {
				errors.push(error);
			}
		}
	}),
);
if (errors.length > 0) throw new AggregateError(errors, "Dev R2 asset uploads failed");
for (const { key, file } of videos) {
	await upload(key, file);
	console.log(`Uploaded MP4 asset ${key}`);
}

for (const session of sessions) {
	await upload(`${session}/index.html`, join(preparedDir, session, "index.html"));
	console.log(`Published ${session} HTML to the private dev bucket`);
}
