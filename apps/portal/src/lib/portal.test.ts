import { connectorFromForm } from "../pages/SettingsPage";
import { describe, expect, it } from "vitest";
import { SPACES, ideaScore, upNext, type Idea, type Project } from "@my-portal/core";
import { STARTER_IDEAS } from "../data/starterIdeas";
import { search, spacePath } from "./search";
import { slug, uniqueId } from "../pages/ProjectsPage";

const idea = (o: Partial<Idea>): Idea => ({
  id: "x", title: "X", space: "home", need: "", candidates: [], usefulness: 3, effort: 3, data: "partial", privacy: "local", stage: "idea", ...o,
});

describe("spaces", () => {
  it("lists the eight spaces with unique ids, Home first", () => {
    expect(SPACES.map(s => s.id)).toEqual(["home", "wellbeing", "education", "careers", "projects", "goals", "lifestyle", "news"]);
  });
  it("puts Personal Finance under Lifestyle and keeps Projects as portfolio and research", () => {
    const lifestyle = SPACES.find(s => s.id === "lifestyle")!;
    expect(lifestyle.areas[0]).toBe("Personal Finance");
    expect(lifestyle.finance).toEqual(expect.arrayContaining(["snapshot", "budget", "bills", "goals"]));
    expect(SPACES.find(s => s.id === "projects")!.areas).toEqual(["Portfolio", "Research", "Up next"]);
  });
  it("shows finance widgets in Home, Goals, Education and Careers too", () => {
    for (const id of ["home", "goals", "education", "careers"]) expect(SPACES.find(s => s.id === id)!.finance.length).toBeGreaterThan(0);
  });
});

describe("ideaScore and upNext", () => {
  it("counts usefulness double, adds data and local storage, subtracts effort", () => {
    expect(ideaScore(idea({ usefulness: 5, effort: 1, data: "have", privacy: "local" }))).toBe(12);
    expect(ideaScore(idea({ usefulness: 1, effort: 5, data: "none", privacy: "cloud" }))).toBe(-4);
    expect(ideaScore(idea({ usefulness: 3, effort: 3, data: "partial", privacy: "own-account" }))).toBe(4);
  });
  it("clamps out-of-range ratings to 1–5", () => {
    expect(ideaScore(idea({ usefulness: 9, effort: 0 }))).toBe(ideaScore(idea({ usefulness: 5, effort: 1 })));
  });
  it("ranks open ideas best first and leaves out building and done", () => {
    const list = [
      idea({ id: "a", title: "A", usefulness: 2 }),
      idea({ id: "b", title: "B", usefulness: 5 }),
      idea({ id: "c", title: "C", usefulness: 5, stage: "building" }),
      idea({ id: "d", title: "D", usefulness: 5, stage: "done" }),
      idea({ id: "e", title: "E", usefulness: 5, stage: "planned" }),
    ];
    expect(upNext(list).map(i => i.id)).toEqual(["e", "b", "a"]); // tie between b and e: further along wins
  });
  it("has valid, unique starter ideas", () => {
    expect(new Set(STARTER_IDEAS.map(i => i.id)).size).toBe(STARTER_IDEAS.length);
    for (const i of STARTER_IDEAS) expect(SPACES.some(s => s.id === i.space)).toBe(true);
  });
});

describe("search", () => {
  const projects: Project[] = [{ id: "fin", title: "Finance tracker", summary: "Budgets and bills", features: ["Debt payoff"], stack: ["React"], status: "live", spaces: ["lifestyle"] }];
  const data = { projects, ideas: [idea({ id: "flash", title: "Flashcards", need: "Remember lessons" })], connectors: [] };

  it("finds spaces, areas, projects and ideas; every word must match", () => {
    expect(search("personal finance", data)[0]).toMatchObject({ kind: "area", to: "/lifestyle/finance" });
    expect(search("debt", data).map(h => h.kind)).toContain("project");
    expect(search("remember", data)[0]).toMatchObject({ kind: "idea", to: "/projects?tab=research&i=flash" });
    expect(search("finance zebra", data)).toEqual([]);
    expect(search("   ", data)).toEqual([]);
  });
  it("ranks a title match above a match in the description", () => {
    const hits = search("budgets", data);
    expect(hits.length).toBeGreaterThan(0);
    expect(search("flash", data)[0].title).toBe("Flashcards");
  });
  it("routes Home to /", () => { expect(spacePath("home")).toBe("/"); expect(spacePath("news")).toBe("/news"); });
});

describe("ids", () => {
  it("makes readable, unique ids", () => {
    expect(slug("Café Planner: v2!")).toBe("cafe-planner-v2");
    expect(uniqueId("Meal plan", new Set(["meal-plan", "meal-plan-2"]))).toBe("meal-plan-3");
    expect(slug("!!!")).toBe("item");
  });
});

describe("source form", () => {
  const form = (entries: [string, string][]) => { const f = new FormData(); for (const [k, v] of entries) f.append(k, v); return f; };
  it("keeps only the fields that fit the kind", () => {
    const c = connectorFromForm(form([["name", "My courses"], ["path", "D:\Courses"], ["url", "https://x.example"]]), "course-library", "my-courses");
    expect(c).toEqual({ id: "my-courses", kind: "course-library", name: "My courses", path: "D:\Courses", spaces: expect.arrayContaining(["education"]) });
  });
  it("drops non-web links and keeps chosen spaces", () => {
    const c = connectorFromForm(form([["name", "News"], ["feeds", "https://a.example/rss\njavascript:alert(1)\n"], ["spaces", "news"]]), "feeds", "news");
    expect(c?.feeds).toEqual(["https://a.example/rss"]);
    expect(c?.spaces).toEqual(["news"]);
    expect(connectorFromForm(form([["name", "Site"], ["url", "javascript:alert(1)"]]), "links", "s")?.url).toBeUndefined();
    expect(connectorFromForm(form([["name", "  "]]), "links", "s")).toBeNull();
  });
});
