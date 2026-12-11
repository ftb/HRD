import { describe, expect, it } from "vitest";
import { checkGoalResource, isWebUrl } from "@/lib/self-learning";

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
  it("a self-learning initiative needs a valid type; author/channel and link are optional", () => {
    expect(checkGoalResource({ frameworkCategory: "self_learning" })).toEqual({ problem: "resource_type_required" });
    expect(checkGoalResource({ frameworkCategory: "self_learning", resourceType: "" })).toEqual({ problem: "resource_type_required" });
    expect(checkGoalResource({ frameworkCategory: "self_learning", resourceType: "magazine" })).toEqual({ problem: "resource_type_invalid" });
    expect(checkGoalResource({ frameworkCategory: "self_learning", resourceType: "book" })).toEqual({
      resource: { resourceType: "book", resourceCreator: null, resourceUrl: null },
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
