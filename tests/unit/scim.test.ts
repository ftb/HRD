import { describe, expect, it } from "vitest";
import {
  applyAttribute,
  bearerMatches,
  changesFromPatch,
  changesFromResource,
  emptyChanges,
  nameFrom,
  parseBool,
  parseFilter,
  scimEnabled,
  scimTokens,
  splitName,
  toResource,
  SCHEMA_ENTERPRISE,
  type UserRow,
} from "@/lib/scim";

const TOKEN = "t".repeat(40);

describe("SCIM token", () => {
  it("needs at least 32 characters and accepts the previous token during rotation", () => {
    expect(scimEnabled({ SCIM_TOKEN: "short" })).toBe(false);
    expect(scimEnabled({})).toBe(false);
    expect(scimTokens({ SCIM_TOKEN: TOKEN, SCIM_TOKEN_PREVIOUS: "p".repeat(32) })).toHaveLength(2);
  });
  it("matches only a well-formed Bearer header with a known token", () => {
    const tokens = [TOKEN];
    expect(bearerMatches(`Bearer ${TOKEN}`, tokens)).toBe(true);
    expect(bearerMatches(`bearer ${TOKEN}`, tokens)).toBe(true);
    expect(bearerMatches(`Bearer ${TOKEN}x`, tokens)).toBe(false);
    expect(bearerMatches(TOKEN, tokens)).toBe(false);
    expect(bearerMatches(null, tokens)).toBe(false);
    expect(bearerMatches("Bearer ", tokens)).toBe(false);
  });
});

describe("Entra quirks", () => {
  it("reads booleans sent as strings", () => {
    expect(parseBool("False")).toBe(false);
    expect(parseBool("True")).toBe(true);
    expect(parseBool(false)).toBe(false);
    expect(parseBool("maybe")).toBeNull();
  });

  it("applies a PATCH with capitalised operations and a path", () => {
    const c = changesFromPatch([
      { op: "Replace", path: "active", value: "False" },
      { op: "Replace", path: "userName", value: "New@Example.it" },
      { op: "Add", path: "name.givenName", value: "Anna" },
      { op: "Replace", path: 'phoneNumbers[type eq "work"].value', value: "+39 02 1234" },
      { op: "Replace", path: `${SCHEMA_ENTERPRISE}:manager`, value: { value: "7" } },
      { op: "Replace", path: `${SCHEMA_ENTERPRISE}:department`, value: "Engineering" },
    ]);
    if ("error" in c) throw new Error(c.error);
    expect(c.active).toBe(false);
    expect(c.userName).toBe("New@Example.it");
    expect(c.given).toBe("Anna");
    expect(c.phone).toBe("+39 02 1234");
    expect(c.manager).toBe("7");
    expect(c.department).toBe("Engineering");
  });

  it("applies a PATCH with the attributes in value and no path", () => {
    const c = changesFromPatch([{ op: "replace", value: { active: false, "name.familyName": "Rossi", title: "Dev" } }]);
    if ("error" in c) throw new Error(c.error);
    expect(c.active).toBe(false);
    expect(c.family).toBe("Rossi");
    expect(c.title).toBe("Dev");
  });

  it("remove clears an attribute", () => {
    const c = changesFromPatch([{ op: "remove", path: `${SCHEMA_ENTERPRISE}:manager` }]);
    if ("error" in c) throw new Error(c.error);
    expect(c.manager).toBeNull();
  });

  it("rejects unknown operations and a remove without path", () => {
    expect(changesFromPatch([{ op: "move", path: "x" }])).toHaveProperty("error");
    expect(changesFromPatch([{ op: "remove" }])).toHaveProperty("error");
    expect(changesFromPatch([{ op: "add", value: "text" }])).toHaveProperty("error");
  });

  it("never reads a role, whatever the request carries", () => {
    const c = changesFromResource({ userName: "a@x.it", roles: [{ value: "administrator" }], role: "administrator" });
    expect(c.ignored).toEqual(expect.arrayContaining(["roles", "role"]));
    expect(Object.keys(c)).not.toContain("role");
    const p = changesFromPatch([{ op: "replace", path: "role", value: "administrator" }]);
    if ("error" in p) throw new Error(p.error);
    expect(p.ignored).toContain("role");
  });

  it("reads a full resource, the email list only when there is no userName", () => {
    const a = changesFromResource({
      schemas: ["x"],
      userName: "a@x.it",
      externalId: "oid-1",
      displayName: "Anna Verdi",
      active: true,
      emails: [{ value: "other@x.it", primary: true }],
      [SCHEMA_ENTERPRISE]: { manager: { value: "3" }, department: "HR" },
    });
    expect(a.userName).toBe("a@x.it");
    expect(a.externalId).toBe("oid-1");
    expect(a.manager).toBe("3");
    expect(a.department).toBe("HR");
    expect(changesFromResource({ emails: [{ value: "m@x.it", type: "home" }, { value: "w@x.it", type: "work" }] }).userName).toBe("w@x.it");
  });
});

describe("names", () => {
  it("splits and joins", () => {
    expect(splitName("Anna Maria Verdi")).toEqual({ givenName: "Anna", familyName: "Maria Verdi" });
    expect(nameFrom({ ...emptyChanges(), displayName: "Anna Verdi" })).toBe("Anna Verdi");
    expect(nameFrom({ ...emptyChanges(), given: "Giulia", family: "Neri" })).toBe("Giulia Neri");
  });
  it("a change of only the given name keeps the family name", () => {
    expect(nameFrom({ ...emptyChanges(), given: "Giulia" }, "Anna Verdi")).toBe("Giulia Verdi");
    expect(nameFrom({ ...emptyChanges(), family: "Neri" }, "Anna Verdi")).toBe("Anna Neri");
  });
  it("is null when the request says nothing about the name", () => {
    expect(nameFrom(emptyChanges(), "Anna Verdi")).toBeNull();
  });
});

describe("filters", () => {
  it("accepts eq on userName, externalId and id", () => {
    expect(parseFilter('userName eq "a@x.it"')).toEqual({ attr: "username", value: "a@x.it" });
    expect(parseFilter('externalId eq "abc"')).toEqual({ attr: "externalid", value: "abc" });
    expect(parseFilter('id eq "12"')).toEqual({ attr: "id", value: "12" });
    expect(parseFilter(null)).toBeNull();
  });
  it("refuses anything else instead of returning everyone", () => {
    expect(parseFilter('userName co "a"')).toBe("invalid");
    expect(parseFilter('userName eq "a" or userName eq "b"')).toBe("invalid");
  });
});

describe("resource", () => {
  const row: UserRow = {
    id: 5, name: "Anna Verdi", email: "anna@x.it", title: "Dev", phone: "123", preferredLanguage: "it",
    scimExternalId: "oid-1", deactivatedAt: null, managerId: 2, departmentName: "Eng",
    createdAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-02T00:00:00Z"),
  };
  it("describes the account and never carries the password or the role", () => {
    const r = toResource(row) as Record<string, any>;
    expect(r.id).toBe("5");
    expect(r.externalId).toBe("oid-1");
    expect(r.userName).toBe("anna@x.it");
    expect(r.active).toBe(true);
    expect(r[SCHEMA_ENTERPRISE]).toEqual({ department: "Eng", manager: { value: "2" } });
    expect(JSON.stringify(r)).not.toMatch(/password|role/i);
    expect((toResource({ ...row, deactivatedAt: 1 }) as any).active).toBe(false);
  });
});

describe("applyAttribute", () => {
  it("collects attributes it does not keep, so they are accepted and ignored", () => {
    const c = emptyChanges();
    applyAttribute(c, "addresses", [{ streetAddress: "x" }]);
    expect(c.ignored).toEqual(["addresses"]);
  });
});
