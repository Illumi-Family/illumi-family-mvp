import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app";
import type { AppBindings } from "../../types";
import { readByteRange } from "./live.router";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("../../shared/auth/better-auth", () => ({
	createAuth: () => ({ api: { getSession } }),
}));
vi.mock("../../shared/auth/admin-access", () => ({
	getAdminEmailWhitelist: () => ["admin@example.com"],
	isWhitelistedAdminEmail: (email: string, list: string[]) => list.includes(email),
}));

const base = "/jiamu-camp/live";
const movie = `${base}/session-01/assets/${"a".repeat(64)}.mp4`;
const app = createApp();
const get = vi.fn();
const head = vi.fn();

const env = {
	APP_ENV: "dev",
	FILES: { get, head },
} as unknown as AppBindings;

const signIn = (email = "admin@example.com") =>
	getSession.mockResolvedValue({
		session: { id: "session" },
		user: { id: "staff", email, emailVerified: true },
	});

beforeEach(() => {
	vi.resetAllMocks();
	getSession.mockResolvedValue(null);
	get.mockImplementation(() => ({
		body: new Response("preview").body,
		size: 16,
	}));
	head.mockResolvedValue({ size: 16 });
});

describe("Jiamu live previews", () => {
	it("requires administrator access on HTML and media", async () => {
		for (const path of [`${base}/session-01`, movie]) {
			expect((await app.request(path, {}, env)).status).toBe(401);
			signIn("member@example.com");
			expect((await app.request(path, {}, env)).status).toBe(403);
			getSession.mockResolvedValue(null);
		}
		expect(get).not.toHaveBeenCalled();
	});

	it("serves both approved HTML paths with private headers", async () => {
		signIn();
		for (const session of ["session-01", "session-02"]) {
			const response = await app.request(`${base}/${session}`, {}, env);
			expect(response.status).toBe(200);
			expect(response.headers.get("Cache-Control")).toBe("private, no-store");
			expect(response.headers.get("Content-Security-Policy")).toContain("script-src 'self'");
			expect(get).toHaveBeenLastCalledWith(`jiamu-camp/live/${session}/index.html`);
		}
		expect((await app.request(`${base}/session-03`, {}, env)).status).toBe(404);
	});

	it("keeps the preview disabled in prod", async () => {
		signIn();
		const prod = { ...env, APP_ENV: "prod" };
		expect((await app.request(`${base}/session-01`, {}, prod)).status).toBe(404);
		expect(get).not.toHaveBeenCalled();
	});

	it("delivers a partial MP4 and rejects an unsatisfiable byte range", async () => {
		signIn();
		const partial = await app.request(movie, { headers: { Range: "bytes=2-5" } }, env);
		expect(partial.status).toBe(206);
		expect(partial.headers.get("Content-Range")).toBe("bytes 2-5/16");
		expect(partial.headers.get("Content-Length")).toBe("4");
		expect(get).toHaveBeenCalledWith(expect.any(String), { range: { offset: 2, length: 4 } });

		const invalid = await app.request(movie, { headers: { Range: "bytes=16-" } }, env);
		expect(invalid.status).toBe(416);
		expect(invalid.headers.get("Content-Range")).toBe("bytes */16");
		expect(get).toHaveBeenCalledTimes(1);
	});

	it("parses open-ended and suffix byte ranges", () => {
		expect(readByteRange("bytes=4-", 16)).toEqual({ offset: 4, length: 12 });
		expect(readByteRange("bytes=-4", 16)).toEqual({ offset: 12, length: 4 });
		expect(readByteRange("bytes=15-19", 16)).toEqual({ offset: 15, length: 1 });
		expect(readByteRange("bytes=0-2,5-7", 16)).toBeNull();
	});
});
