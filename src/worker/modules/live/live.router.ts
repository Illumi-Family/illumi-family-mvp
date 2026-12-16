import { Hono } from "hono";
import { requireAdminSession } from "../../shared/auth/session";
import type { AppContext } from "../../types";

const liveRouter = new Hono<AppContext>();
const objectPrefix = "jiamu-camp/live";
const sessions = new Set(["session-01", "session-02"]);
const assetNames = /^[a-f0-9]{64}\.(webp|mp4|js)$/;
const assetTypes = {
	webp: "image/webp",
	mp4: "video/mp4",
	js: "text/javascript; charset=utf-8",
} as const;

export const readByteRange = (header: string, size: number) => {
	const match = /^bytes=(\d*)-(\d*)$/.exec(header);
	if (!match || (!match[1] && !match[2]) || size === 0) return null;
	const start = match[1] ? Number(match[1]) : 0;
	const end = match[2] ? Number(match[2]) : size - 1;
	if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return null;
	if (!match[1]) {
		const length = Math.min(end, size);
		return length > 0 ? { offset: size - length, length } : null;
	}
	if (start >= size || end < start) return null;
	return { offset: start, length: Math.min(end, size - 1) - start + 1 };
};

liveRouter.use("*", async (c, next) => {
	c.header("Cache-Control", "private, no-store");
	c.header("X-Robots-Tag", "noindex, nofollow");
	c.header("X-Content-Type-Options", "nosniff");
	c.header("Cross-Origin-Resource-Policy", "same-origin");
	if (c.env.APP_ENV !== "dev") return c.notFound();
	await next();
});

liveRouter.get("/:session", requireAdminSession, async (c) => {
	const session = c.req.param("session");
	if (!sessions.has(session)) return c.notFound();

	const page = await c.env.FILES.get(`${objectPrefix}/${session}/index.html`);
	if (!page) return c.notFound();
	c.header("Content-Type", "text/html; charset=utf-8");
	c.header(
		"Content-Security-Policy",
		"default-src 'none'; img-src 'self'; media-src 'self'; script-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
	);
	return c.body(page.body);
});

liveRouter.get("/:session/assets/:name", requireAdminSession, async (c) => {
	const { session, name } = c.req.param();
	const extension = assetNames.exec(name)?.[1] as keyof typeof assetTypes | undefined;
	if (!sessions.has(session) || !extension) return c.notFound();

	const key = `${objectPrefix}/${session}/assets/${name}`;
	const rangeHeader = extension === "mp4" ? c.req.header("Range") : undefined;
	let range: ReturnType<typeof readByteRange> = null;
	let size: number | undefined;
	if (rangeHeader) {
		const metadata = await c.env.FILES.head(key);
		if (!metadata) return c.notFound();
		size = metadata.size;
		range = readByteRange(rangeHeader, size);
		if (!range) {
			c.header("Content-Range", `bytes */${size}`);
			return c.body(null, 416);
		}
	}

	const asset = await c.env.FILES.get(key, range ? { range } : undefined);
	if (!asset) return c.notFound();
	c.header("Content-Type", assetTypes[extension]);
	c.header("Content-Length", String(range?.length ?? asset.size));
	if (extension === "mp4") c.header("Accept-Ranges", "bytes");
	if (range) {
		const end = range.offset + range.length - 1;
		c.header("Content-Range", `bytes ${range.offset}-${end}/${size}`);
		return c.body(asset.body, 206);
	}
	return c.body(asset.body);
});

export { liveRouter };
