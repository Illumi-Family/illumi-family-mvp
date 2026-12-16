import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const [session, source, output] = process.argv.slice(2);
if (!/^session-0[12]$/.test(session ?? "") || !source || !output) {
	throw new Error("Usage: node tools/jiamu-live/prepare.mjs <session-01|session-02> <html-file> <output-directory>");
}

const assetDir = join(output, session, "assets");
const assetUrl = `/jiamu-camp/live/${session}/assets`;
const assets = new Map();
const clips = new Map();

const addAsset = (bytes, extension) => {
	const digest = createHash("sha256").update(bytes).digest("hex");
	const file = `${digest}.${extension}`;
	assets.set(file, bytes);
	return `${assetUrl}/${file}`;
};

let html = await readFile(source, "utf8");
html = html.replace(/data:image\/webp;base64,([A-Za-z0-9+/=]+)/g, (_data, encoded) => {
	return addAsset(Buffer.from(encoded, "base64"), "webp");
});
html = html.replace(
	/<script type="application\/octet-stream" id="clip-data-(\d+)">\s*([A-Za-z0-9+/=]+)\s*<\/script>/g,
	(_tag, id, encoded) => {
		const bytes = Buffer.from(encoded, "base64");
		if (bytes.subarray(4, 8).toString() !== "ftyp" || clips.has(id)) {
			throw new Error(`Invalid or duplicate MP4 clip ${id}`);
		}
		clips.set(id, addAsset(bytes, "mp4"));
		return "";
	},
);
let scriptCount = 0;
html = html.replace(/<script>([\s\S]*?)<\/script>/g, (_tag, sourceScript) => {
	scriptCount++;
	let script = sourceScript;
	if (clips.size > 0) {
		const originalClipCode = /const encoded = document\.getElementById\('clip-data-' \+ button\.dataset\.clip\)\.textContent;[\s\S]*?clipVideo\.src = clipUrl;/;
		if (!originalClipCode.test(script)) throw new Error("Unrecognized inline MP4 player");
		script = script
			.replace(originalClipCode, `clipVideo.src = ${JSON.stringify(Object.fromEntries(clips))}[button.dataset.clip];`)
			.replace(/\nlet clipUrl;/, "")
			.replace(/\n\s*URL\.revokeObjectURL\(clipUrl\);/, "");
	}
	const url = addAsset(Buffer.from(script), "js");
	return `<script src="${url}"></script>`;
});

if (scriptCount !== 1 || /data:[^;]+;base64,|clip-data-|<script(?! src="\/jiamu-camp\/live\/)/i.test(html)) {
	throw new Error("Unexpected embedded asset or script. Review the source format.");
}

await mkdir(assetDir, { recursive: true });
await Promise.all([...assets].map(([file, bytes]) => writeFile(join(assetDir, file), bytes)));
await writeFile(join(output, session, "index.html"), html);
console.log(`${session}: ${Buffer.byteLength(html)} HTML bytes, ${assets.size} assets, ${clips.size} MP4 clips`);
