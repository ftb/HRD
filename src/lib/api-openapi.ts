import { API_SCOPES } from "@/lib/api-keys";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/lib/api-v1";
import { PLAN_STATUSES } from "@/lib/plan-status";

/**
 * The OpenAPI 3.0 description of the public API (/api/v1), served at /api/v1/openapi.json. It is written by hand next to the
 * endpoints: tests/api/public-api.test.ts checks that every path listed here answers, so the two cannot drift apart unnoticed.
 */
export function openApiDocument() {
  const paging = [
    { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE } },
    { name: "after", in: "query", description: "The `nextAfter` of the previous page.", schema: { type: "integer", minimum: 1 } },
  ];
  const list = (summary: string, scope: string, schema: string, extra: unknown[] = []) => ({
    get: {
      summary,
      description: `Needs the \`${scope}\` scope.`,
      security: [{ apiKey: [] }],
      parameters: [...paging, ...extra],
      responses: {
        "200": { description: "A page", content: { "application/json": { schema: { type: "object", properties: { data: { type: "array", items: { $ref: `#/components/schemas/${schema}` } }, page: { $ref: "#/components/schemas/Page" } } } } } },
        "400": { $ref: "#/components/responses/BadRequest" },
        "401": { $ref: "#/components/responses/Unauthorized" },
        "403": { $ref: "#/components/responses/Forbidden" },
        "429": { $ref: "#/components/responses/TooMany" },
      },
    },
  });
  const one = (summary: string, scope: string, schema: string) => ({
    get: {
      summary,
      description: `Needs the \`${scope}\` scope.`,
      security: [{ apiKey: [] }],
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
      responses: {
        "200": { description: "The resource", content: { "application/json": { schema: { type: "object", properties: { data: { $ref: `#/components/schemas/${schema}` } } } } } },
        "401": { $ref: "#/components/responses/Unauthorized" },
        "403": { $ref: "#/components/responses/Forbidden" },
        "404": { description: "Not found" },
        "429": { $ref: "#/components/responses/TooMany" },
      },
    },
  });
  const str = { type: "string" };
  const strN = { type: "string", nullable: true };
  const int = { type: "integer" };
  const intN = { type: "integer", nullable: true };

  return {
    openapi: "3.0.3",
    info: {
      title: "HR Development public API",
      version: "1.0.0",
      description: `Read-only access to people, development plans and the catalogs. Keys are created by an administrator in Administration > Integrations and sent as \`Authorization: Bearer <key>\`. Scopes: ${API_SCOPES.join(", ")}. Lists are paged by id (\`limit\`, \`after\`).`,
    },
    servers: [{ url: "/api/v1" }],
    paths: {
      "/me": { get: { summary: "Who the key is", security: [{ apiKey: [] }], responses: { "200": { description: "The key: id, name and scopes" }, "401": { $ref: "#/components/responses/Unauthorized" } } } },
      "/employees": list("People", "employees:read", "Employee", [
        { name: "departmentId", in: "query", schema: { type: "integer" } },
        { name: "active", in: "query", description: "false lists the people switched off by the identity provider.", schema: { type: "boolean" } },
      ]),
      "/employees/{id}": one("One person", "employees:read", "Employee"),
      "/departments": list("Departments", "employees:read", "Department"),
      "/plans": list("Development plans (summary)", "plans:read", "Plan", [
        { name: "employeeId", in: "query", schema: { type: "integer" } },
        { name: "status", in: "query", schema: { type: "string", enum: [...PLAN_STATUSES] } },
      ]),
      "/plans/{id}": one("One plan with goals and objectives", "plans:read", "PlanDetail"),
      "/competencies": list("Competencies in use", "catalog:read", "Competency"),
      "/courses": list("Training courses in use", "catalog:read", "Course"),
    },
    components: {
      securitySchemes: { apiKey: { type: "http", scheme: "bearer", description: "An API key (hrd_...)" } },
      responses: {
        BadRequest: { description: "Invalid parameter (`code` says which)" },
        Unauthorized: { description: "Missing, unknown, revoked or expired key" },
        Forbidden: { description: "The key does not have the needed scope (`code`: scope_missing)" },
        TooMany: { description: "Rate limit (API_RATE_LIMIT_PER_MINUTE, default 600 a minute) or too many wrong keys; see `Retry-After`" },
      },
      schemas: {
        Page: { type: "object", properties: { limit: int, nextAfter: { ...intN, description: "null on the last page" } } },
        Employee: {
          type: "object",
          properties: { id: int, name: str, email: str, title: str, level: str, role: str, status: str, active: { type: "boolean" }, departmentId: intN, department: strN, managerId: intN, hireDate: strN, externalId: strN, createdAt: str, updatedAt: str },
        },
        Department: { type: "object", properties: { id: int, name: str, code: str, description: strN } },
        Plan: {
          type: "object",
          properties: {
            id: int, employeeId: int, employeeName: str, title: str, period: str, targetRole: str, status: str, priority: str,
            budget: { type: "object", properties: { allocated: int, spent: int } },
            completionPercentage: int, startDate: strN, targetCompletionDate: strN,
            signatures: { type: "object", properties: { manager: { type: "boolean" }, employee: { type: "boolean" } } },
            createdAt: str, updatedAt: str,
          },
        },
        PlanDetail: {
          allOf: [
            { $ref: "#/components/schemas/Plan" },
            { type: "object", properties: { goals: { type: "array", items: { type: "object" } }, objectives: { type: "array", items: { type: "object" } } } },
          ],
        },
        Competency: { type: "object", properties: { id: int, name: str, category: str, description: str, benchmarks: strN, validFrom: strN, validTo: strN } },
        Course: {
          type: "object",
          properties: { id: int, title: str, provider: str, category: str, frameworkCategory: str, durationHours: int, cost: int, level: str, description: str, skillsCovered: strN, certificationOffered: { type: "boolean" }, url: strN, validFrom: strN, validTo: strN },
        },
      },
    },
  };
}
