// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TestGif } from "@/app/setup/test-gif";

const refused = () => new Response(null, { status: 404, headers: { "X-Timer-Source": "none" } });
const gif = () => new Response(`GIF89a${"x".repeat(2000)}`, { headers: { "X-Timer-Source": "url" } });

/** Answers requests with and without cookies separately. */
const serve = (anonymous: () => Response, loggedIn: () => Response) =>
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => (init.credentials === "omit" ? anonymous() : loggedIn()));

beforeEach(() => {
  URL.createObjectURL = () => "blob:test";
  URL.revokeObjectURL = () => undefined;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows the test timer that was rendered with the login", async () => {
  serve(refused, gif);
  render(<TestGif />);
  expect(await screen.findByText("TEST_GIF_OK")).toBeTruthy();
  expect(screen.getByAltText("Test timer")).toBeTruthy();
});

it.each<[string, () => Response]>([
  ["shows a login page", () => new Response("Log in", { status: 401 })],
  ["redirects to another site", () => { throw new TypeError("Failed to fetch"); }],
])("notices that Vercel %s", async (_, anonymous) => {
  serve(anonymous, gif);
  render(<TestGif />);
  expect(await screen.findByText("TEST_GIF_FAILED")).toBeTruthy();
  expect(screen.getByText(/Deployment Protection/)).toBeTruthy();
});

it("says so if the test timer is not rendered", async () => {
  serve(refused, refused);
  render(<TestGif />);
  expect(await screen.findByText("TEST_GIF_FAILED")).toBeTruthy();
  expect(screen.getByText(/Log in again/)).toBeTruthy();
});
