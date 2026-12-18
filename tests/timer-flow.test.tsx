// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimerEditor } from "@/components/timer-editor";
import { NavLinks } from "@/components/nav-links";
import type { Design, Timer } from "@/lib/records";
import { type Style } from "@/lib/style";
import { demoStyle, inDays } from "./demo";

const { push, path } = vi.hoisted(() => ({ push: vi.fn(), path: { value: "/" } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: () => undefined }),
  usePathname: () => path.value,
}));

const design = (id: string, name: string, style: Partial<Style>): Design => ({
  id: id.repeat(16), name, style: demoStyle(style), createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z",
});
const ONE = design("a", "Demo Brand", { digitColor: "aa0000" });
const TWO = design("b", "Demo Brand 2", { digitColor: "0000bb", width: 480, lang: "de" });
const DESIGNS = [ONE, TWO];

const savedTimer = (patch: Partial<Timer> = {}): Timer => ({
  id: `${ONE.id}-${"c".repeat(32)}`, designId: ONE.id, name: "Demo timer", style: ONE.style, end: inDays(4).slice(0, 16) + ":00+00:00",
  timeZone: "UTC", expired: "It is over", link: "https://shop.example.com/", archived: false,
  createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", ...patch,
});

const open = (props: Partial<Parameters<typeof TimerEditor>[0]> = {}) =>
  render(<TimerEditor origin="https://timer.example.com" isPlaceholder={false} designs={DESIGNS} {...props} />);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
/** Finds a field by its visible name. The label element can also contain a hint. */
const field = (name: string) => {
  const wrapper = screen.getByText(name, { selector: ".label" }).closest(".field")!;
  return [...wrapper.querySelectorAll<HTMLInputElement>("input, select")].at(-1)!;
};
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const choose = (name: string) => fireEvent.click(within(screen.getByRole("list")).getByText(name));

const FILLED = {
  Date: inDays(9).slice(0, 10), Time: "17:45", "Time zone": "America/New_York", "Name of this timer": "Spring",
  "Text after the deadline": "Too late", "Link when someone clicks the timer": "https://shop.example.com/spring",
};
const fill = () => Object.entries(FILLED).forEach(([name, value]) => type(name, value));
const expectFilled = () => Object.entries(FILLED).forEach(([name, value]) => expect(field(name).value, name).toBe(value));

let requests: { url: string; method: string; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  requests = [];
  push.mockClear();
  path.value = "/";
  window.scrollTo = () => undefined;
  // The test browser has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    requests.push({ url, method: init.method!, body });
    return Response.json({ ...savedTimer(), ...body, sizeChanged: body.style.width !== ONE.style.width });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("new timer", () => {
  it("starts with a choice of all designs and then shows the form", () => {
    open();
    expect(screen.getByRole("heading", { name: "Choose a design" })).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText("Date")).toBeNull();
    expect(screen.queryByRole("button", { name: "Keep current design" })).toBeNull();

    choose("Demo Brand 2");
    expect(screen.getByRole("heading", { name: "Design: Demo Brand 2" })).toBeTruthy();
    expect(button("Change design")).toBeTruthy();
    expect(field("Numbers").value).toBe("0000bb");
    expect(field("Total width").value).toBe("480");
    expect(field("Language").value).toBe("de");
    expect(field("Text after the deadline").value).toBe("Der Bestellschluss ist vorbei");
  });

  it("starts with the form when the design is already known", () => {
    open({ designId: TWO.id });
    expect(screen.getByRole("heading", { name: "Design: Demo Brand 2" })).toBeTruthy();
  });

  it("changes the design without a question and keeps what was entered", () => {
    open({ designId: ONE.id });
    fill();
    click("Change design");
    choose("Demo Brand 2");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(field("Numbers").value).toBe("0000bb");
    expectFilled();
  });

  it("asks before it replaces own changes to the appearance", () => {
    open({ designId: ONE.id });
    fill();
    type("Numbers", "00ff00");
    type("Label for days", "Sleeps");
    expect(screen.getByText("With changes for this timer")).toBeTruthy();

    click("Change design");
    choose("Demo Brand 2");
    expect(screen.getByRole("dialog")).toBeTruthy();
    click("Keep my changes");
    expect(screen.queryByRole("dialog")).toBeNull();
    click("Keep current design");
    expect(field("Numbers").value).toBe("00ff00");

    click("Change design");
    choose("Demo Brand 2");
    click("Use this design");
    expect(field("Numbers").value).toBe("0000bb");
    expect(field("Label for days").value).toBe("Sleeps");
    expect(field("Language").value).toBe("en");
    expectFilled();

    // The question is gone and does not come back on its own.
    click("Change design");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not ask when only the labels or an undone change differ", () => {
    open({ designId: ONE.id });
    type("Label for days", "Sleeps");
    type("Numbers", "00ff00");
    type("Numbers", "AA0000");
    click("Change design");
    choose("Demo Brand 2");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(field("Label for days").value).toBe("Sleeps");
  });

  it("asks while a setting of the appearance is not valid", () => {
    open({ designId: ONE.id });
    type("Numbers", "nope");
    click("Change design");
    choose("Demo Brand 2");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("saves the timer in the chosen design", async () => {
    open();
    choose("Demo Brand");
    fill();
    click("Change design");
    choose("Demo Brand 2");
    click("Save timer");
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      url: "/api/timers", method: "POST",
      body: { designId: TWO.id, name: "Spring", timeZone: "America/New_York", expired: "Too late", style: TWO.style },
    });
  });

  it.each([
    ["America/New_York", "America/New_York"], ["Asia/Tokyo", "Asia/Tokyo"], ["Mars/Base", "UTC"], [undefined, "UTC"],
  ])("starts with the time zone of the browser, %s as %s", (browser, expected) => {
    const original = Intl.DateTimeFormat.prototype.resolvedOptions;
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...original.call(this), timeZone: browser as string };
    });
    try {
      open({ designId: ONE.id });
      expect(field("Time zone").value).toBe(expected);
    } finally {
      spy.mockRestore();
    }
  });

  it("has no steps and offers no code without storage", () => {
    open({ designs: undefined });
    expect(screen.queryByLabelText("HTML for Klaviyo")).toBeNull();
    expect(screen.getByText(/Emails can only show saved timers/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Change design" })).toBeNull();
    expect(field("Date")).toBeTruthy();
  });
});

describe("saved timer", () => {
  it.each(["Pacific/Auckland", "US/Eastern"])("keeps its time zone %s", (timeZone) => {
    open({ timer: savedTimer({ timeZone }) });
    expect(field("Time zone").value).toBe(timeZone);
  });

  it("opens unchanged", () => {
    open({ timer: savedTimer() });
    expect(screen.getByRole("heading", { name: "Design: Demo Brand" })).toBeTruthy();
    expect((button("Save changes") as HTMLButtonElement).disabled).toBe(true);
  });

  it("takes the look of another design for this timer only and asks for new code after a new size", async () => {
    open({ timer: savedTimer() });
    click("Change design");
    choose("Demo Brand 2");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(field("Name of this timer").value).toBe("Demo timer");
    expect(field("Text after the deadline").value).toBe("It is over");
    expect(field("Language").value).toBe("en");
    expect(screen.getByRole("link", { name: "Back to timers" }).getAttribute("href")).toBe(`/designs/${ONE.id}`);

    click("Save changes");
    await screen.findByText(/You changed the size of this timer, so copy the HTML again/);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      url: `/api/timers/${savedTimer().id}`, method: "PUT",
      body: { name: "Demo timer", link: "https://shop.example.com/", style: { ...TWO.style, lang: "en" } },
    });
  });

  it("asks first if the timer has its own look", () => {
    open({ timer: savedTimer({ style: { ...ONE.style, radius: 33 } }) });
    click("Change design");
    choose("Demo Brand 2");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("recognizes the look of another design", () => {
    open({ timer: savedTimer({ style: { ...TWO.style, lang: "en" } }) });
    expect(screen.getByRole("heading", { name: "Design: Demo Brand 2" })).toBeTruthy();
    expect(screen.queryByText("With changes for this timer")).toBeNull();
  });
});

describe("navigation", () => {
  it.each([
    ["/", "New timer"], [`/designs/${ONE.id}/timers/new`, "New timer"], ["/designs", "Designs and timers"],
    [`/timers/${savedTimer().id}`, "Designs and timers"], ["/setup", "Setup"], ["/settings", "Settings"],
  ])("marks the active entry on %s", (current, name) => {
    path.value = current;
    render(<NavLinks hasStore />);
    const links = screen.getAllByRole("link");
    expect(links.filter((link) => link.getAttribute("aria-current")).map((link) => link.textContent)).toEqual([name]);
    for (const entry of [...links, button("Log out")]) {
      expect(entry.querySelector("svg")?.getAttribute("stroke-width")).toBe("1.67");
    }
  });
});
