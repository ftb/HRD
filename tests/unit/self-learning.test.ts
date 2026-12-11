import { describe, expect, it } from "vitest";
import { checkBlueprintGoals, checkGoalResource, isWebUrl } from "@/lib/self-learning";

describe("isWebUrl", () => {
  it("accepts http and https links only", () => {
    expect(isWebUrl("https://www.youtube.com/watch?v=abc")).toBe(true);
    expect(isWebUrl("http://example.org/podcast/12")).toBe(true);
    expect(isWebUrl("javascript:alert(1)")).toBe(false);
    expect(isWebUrl("data:text/html,<b>x</b>")).toBe(false);
    expect(isWebUrl("ftp://example.org/file")).toBe(false);
    expect(isWebUrl("example.org")).toBe(false);
    expect(isWebUrl("")).toBe(false);
  });
});

describe("checkGoalResource", () => {
  it("type, author/channel and link of a self-learning initiative are all optional; a type, when given, must be valid", () => {
    const none = { resource: { resourceType: null, resourceCreator: null, resourceUrl: null } };
    expect(checkGoalResource({ frameworkCategory: "self_learning" })).toEqual(none);
    expect(checkGoalResource({ frameworkCategory: "self_learning", resourceType: "", resourceCreator: " ", resourceUrl: "" })).toEqual(none);
    expect(checkGoalResource({ frameworkCategory: "self_learning", resourceType: "magazine" })).toEqual({ problem: "resource_type_invalid" });
    expect(checkGoalResource({ frameworkCategory: "self_learning", resourceType: "book" })).toEqual({
      resource: { resourceType: "book", resourceCreator: null, resourceUrl: null },
    });
    expect(checkGoalResource({ frameworkCategory: "self_learning", resourceCreator: "TED" })).toEqual({
      resource: { resourceType: null, resourceCreator: "TED", resourceUrl: null },
    });
  });

  it("keeps and trims what is given for each of the four types", () => {
    for (const type of ["book", "film", "video", "podcast"]) {
      expect(
        checkGoalResource({ frameworkCategory: "self_learning", resourceType: type, resourceCreator: "  Jane Doe ", resourceUrl: " https://example.org/x " })
      ).toEqual({ resource: { resourceType: type, resourceCreator: "Jane Doe", resourceUrl: "https://example.org/x" } });
    }
  });

  it("refuses links that are not web pages and values that are too long", () => {
    const base = { frameworkCategory: "self_learning", resourceType: "video" };
    expect(checkGoalResource({ ...base, resourceUrl: "javascript:alert(1)" })).toEqual({ problem: "resource_url_invalid" });
    expect(checkGoalResource({ ...base, resourceUrl: "https://example.org/" + "a".repeat(2000) })).toEqual({ problem: "resource_too_long" });
    expect(checkGoalResource({ ...base, resourceCreator: "x".repeat(301) })).toEqual({ problem: "resource_too_long" });
  });

  it("other categories store no resource, whatever is sent; an unknown category is refused", () => {
    for (const cat of ["experiential_70", "social_20", "formal_10"]) {
      expect(checkGoalResource({ frameworkCategory: cat, resourceType: "book", resourceUrl: "javascript:x" })).toEqual({
        resource: { resourceType: null, resourceCreator: null, resourceUrl: null },
      });
    }
    expect(checkGoalResource({ frameworkCategory: "nope" })).toEqual({ problem: "category_invalid" });
    expect(checkGoalResource({ frameworkCategory: undefined })).toEqual({ problem: "category_invalid" });
  });
});

describe("checkBlueprintGoals", () => {
  it("keeps the goals of a plan model as they are, with a default category", () => {
    const res = checkBlueprintGoals([{ title: "A", priority: "high", estimatedHours: 40 }, { title: "B", frameworkCategory: "social_20" }]);
    expect(res).toEqual({
      goals: [
        { title: "A", priority: "high", estimatedHours: 40, frameworkCategory: "experiential_70" },
        { title: "B", frameworkCategory: "social_20" },
      ],
    });
  });

  it("a self-learning goal may carry a resource, or none at all", () => {
    expect(
      checkBlueprintGoals([
        { title: "Read something", frameworkCategory: "self_learning" },
        { title: "A podcast", frameworkCategory: "self_learning", resourceType: "podcast", resourceCreator: " HBR ", resourceUrl: "https://example.org/p" },
      ])
    ).toEqual({
      goals: [
        { title: "Read something", frameworkCategory: "self_learning", resourceType: null, resourceCreator: null, resourceUrl: null },
        { title: "A podcast", frameworkCategory: "self_learning", resourceType: "podcast", resourceCreator: "HBR", resourceUrl: "https://example.org/p" },
      ],
    });
  });

  it("other categories drop any resource; problems name the goal", () => {
    expect(checkBlueprintGoals([{ title: "C", frameworkCategory: "formal_10", resourceType: "book", resourceUrl: "javascript:1" }])).toEqual({
      goals: [{ title: "C", frameworkCategory: "formal_10" }],
    });
    expect(checkBlueprintGoals([{ title: "ok" }, { title: "bad", frameworkCategory: "self_learning", resourceUrl: "javascript:1" }])).toEqual({
      problem: "resource_url_invalid",
      index: 1,
    });
    expect(checkBlueprintGoals([{ title: "x", frameworkCategory: "nope" }])).toEqual({ problem: "category_invalid", index: 0 });
    expect(checkBlueprintGoals(["text"])).toEqual({ problem: "category_invalid", index: 0 });
    expect(checkBlueprintGoals(undefined)).toEqual({ goals: [] });
  });
});
