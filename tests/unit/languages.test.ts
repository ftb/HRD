import { describe, expect, it } from "vitest";
import {
  effectiveLanguage,
  languageSettingsProblem,
  parseEnabledLanguages,
  serializeEnabledLanguages,
} from "@/lib/languages";

describe("parseEnabledLanguages", () => {
  it("reads the codes, in the fixed order, ignoring spaces, case and unknown codes", () => {
    expect(parseEnabledLanguages("it,en")).toEqual(["en", "it"]);
    expect(parseEnabledLanguages(" IT , de ,xx")).toEqual(["de", "it"]);
    expect(parseEnabledLanguages("fr")).toEqual(["fr"]);
  });

  it("means every language when nothing valid is stored", () => {
    const all = ["en", "es", "fr", "de", "it"];
    expect(parseEnabledLanguages(undefined)).toEqual(all);
    expect(parseEnabledLanguages(null)).toEqual(all);
    expect(parseEnabledLanguages("")).toEqual(all);
    expect(parseEnabledLanguages("xx,yy")).toEqual(all);
  });

  it("serializes back to the same list", () => {
    expect(serializeEnabledLanguages(["it", "en"])).toBe("en,it");
    expect(parseEnabledLanguages(serializeEnabledLanguages(["de", "fr"]))).toEqual(["fr", "de"]);
  });
});

describe("effectiveLanguage", () => {
  it("keeps the person's language while it is selectable, otherwise uses the default", () => {
    expect(effectiveLanguage("en", ["en", "it"], "it")).toBe("en");
    expect(effectiveLanguage("de", ["en", "it"], "it")).toBe("it");
    expect(effectiveLanguage(undefined, ["en", "it"], "it")).toBe("it");
    expect(effectiveLanguage("klingon", ["en", "it"], "en")).toBe("en");
  });
});

describe("languageSettingsProblem", () => {
  it("accepts a default language that is selectable", () => {
    expect(languageSettingsProblem("it,en", "it")).toBeNull();
    expect(languageSettingsProblem("fr", "fr")).toBeNull();
    expect(languageSettingsProblem(" it , en ", "en")).toBeNull();
  });

  it("rejects an empty list, unknown codes and a default that is not selectable", () => {
    expect(languageSettingsProblem("", "it")).toBe("enabled_empty");
    expect(languageSettingsProblem(" , ", "it")).toBe("enabled_empty");
    expect(languageSettingsProblem("it,xx", "it")).toBe("enabled_invalid");
    expect(languageSettingsProblem("it,en", "xx")).toBe("default_invalid");
    expect(languageSettingsProblem("it,en", "de")).toBe("default_not_enabled");
  });
});
