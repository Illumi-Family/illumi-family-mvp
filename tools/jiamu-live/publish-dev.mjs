import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

const run = promisify(execFile);
const toolsDir = fileURLToPath(new URL(".", import.meta.url));
const repo = resolve(toolsDir, "../..");
const defaultSourceDir = join(homedir(), "store", "小天使", "芹三泰", "嘉木圈规划", "百日社群", "直播 ppt");
const sources = new Map([
	["session-01", "01_第一场直播_v5_直播与分享版.html"],
	["session-02", "02_第二场直播_三境连接成长路径_直播与分享版.html"],
]);
const { positionals, values } = parseArgs({
	allowPositionals: true,
	options: {
		"dry-run": { type: "boolean" },
		"force-assets": { type: "boolean" },
		help: { type: "boolean" },
	},
});
const usage = "pnpm live:publish:dev <session-01|session-02> [HTML 文件] [--dry-run] [--force-assets]";
if (values.help) {
	console.log(usage);
	process.exit(0);
}
const [session, input] = positionals;
if (!sources.has(session) || positionals.length > 2) {
	throw new Error(usage);
}

const source = input ? resolve(input) : join(defaultSourceDir, sources.get(session));
const state = join(repo, ".wrangler", "jiamu-live");
const journal = join(state, `${session}.assets`);
const lock = join(state, `${session}.lock`);
const url = `https://dev.illumi-family.com/jiamu-camp/live/${session}`;
const object = `illumi-family-files-dev/jiamu-camp/live/${session}/index.html`;
const prepared = await mkdtemp(join(tmpdir(), "jiamu-live-publish-"));
const remoteFile = join(prepared, "remote.html");

const readRemoteHtml = async () => {
	try {
		await run("pnpm", [
			"exec", "wrangler", "r2", "object", "get", object,
			"--env", "dev", "--remote", "--file", remoteFile,
		], { cwd: repo, timeout: 60_000 });
	} catch (error) {
		if (/The specified key does not exist\./.test(error.stderr ?? "")) return null;
		throw error;
	}
	return readFile(remoteFile);
};

let locked = false;
try {
	if (!values["dry-run"]) {
		await mkdir(state, { recursive: true });
		await mkdir(lock).catch((error) => {
			if (error.code === "EEXIST") throw new Error(`已有发布正在处理 ${session}`);
			throw error;
		});
		locked = true;
	}

	console.log(`准备文件 ${source}`);
	const { stdout } = await run(process.execPath, [
		join(toolsDir, "prepare.mjs"), session, source, prepared,
	], { cwd: repo });
	process.stdout.write(stdout);
	const html = await readFile(join(prepared, session, "index.html"));
	const digest = createHash("sha256").update(html).digest("hex");
	if (values["dry-run"]) {
		console.log(`本地预检通过 · ${session} · ${digest}`);
	} else {
		const before = await readRemoteHtml();
		if (before?.equals(html) && !values["force-assets"]) {
			const names = await readdir(join(prepared, session, "assets"));
			const existing = new Set((await readFile(journal, "utf8").catch((error) => {
				if (error.code === "ENOENT") return "";
				throw error;
			})).split("\n"));
			const additions = names.map((name) => `${session}/assets/${name}`)
				.filter((key) => !existing.has(key));
			if (additions.length > 0) await appendFile(journal, `${additions.join("\n")}\n`);
			console.log("dev 已是该版本，无需上传。");
		} else {
			if (values["force-assets"]) await rm(journal, { force: true });
			const child = spawn(process.execPath, [
				join(toolsDir, "upload-dev.mjs"), prepared, session, journal,
			], { cwd: repo, stdio: "inherit" });
			await new Promise((resolveUpload, reject) => {
				child.once("error", reject);
				child.once("close", (code) => {
					if (code === 0) resolveUpload();
					else reject(new Error(`上传失败，重跑此命令可继续。退出状态 ${code}`));
				});
			});
			const after = await readRemoteHtml();
			if (!after?.equals(html)) throw new Error("dev R2 读回校验失败，请重跑命令。");
			console.log("发布成功，已从 dev R2 读回核对。");
		}
		console.log(`${session} · ${digest}\n${url}`);
	}
} finally {
	if (locked) await rm(lock, { recursive: true, force: true });
	await rm(prepared, { recursive: true, force: true });
}
