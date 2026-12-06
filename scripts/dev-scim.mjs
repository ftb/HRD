#!/usr/bin/env node
/**
 * Plays the part of Entra ID's provisioning service, to try SCIM by hand against a local app. NOT for production.
 *
 *   SCIM_TOKEN=<the app's token> node scripts/dev-scim.mjs <command> ...
 *
 *   list                              all accounts
 *   get <email>                       one account
 *   create <email> "<Name>" [title]   what Entra does for a new person (role: always employee)
 *   rename <email> "<New Name>"       PATCH of the name
 *   title <email> "<Job title>"       PATCH of the job title
 *   deactivate <email>                PATCH active=False, the way Entra writes it (a string)
 *   activate <email>                  PATCH active=True
 *   delete <email>                    DELETE: switches the account off, never removes it
 *
 * Variables: SCIM_TOKEN (required), APP_BASE_URL (default http://localhost:3000).
 */
const BASE = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const TOKEN = process.env.SCIM_TOKEN;
if (!TOKEN) {
  console.error("Imposta SCIM_TOKEN (lo stesso valore dell'app, almeno 32 caratteri).");
  process.exit(2);
}

async function call(method, path, body) {
  const res = await fetch(`${BASE}/api/scim/v2${path}`, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/scim+json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const show = (u) => `${String(u.id).padStart(4)}  ${u.active ? "attivo   " : "DISATTIVO"}  ${u.userName}  ${u.displayName}${u.title ? `  (${u.title})` : ""}${u.externalId ? `  ext=${u.externalId}` : ""}`;

async function find(email) {
  const r = await call("GET", `/Users?filter=${encodeURIComponent(`userName eq "${email}"`)}`);
  return r.body?.Resources?.[0] ?? null;
}

const patch = (id, ops) => call("PATCH", `/Users/${id}`, { schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"], Operations: ops });

const [cmd, email, arg1, arg2] = process.argv.slice(2);

async function main() {
  if (cmd === "list") {
    const r = await call("GET", "/Users?count=200");
    if (r.status !== 200) return fail(r);
    r.body.Resources.forEach((u) => console.log(show(u)));
    return console.log(`${r.body.totalResults} account`);
  }
  if (!email) return usage();
  if (cmd === "create") {
    if (!arg1) return usage();
    const r = await call("POST", "/Users", {
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
      externalId: `dev-${Buffer.from(email).toString("hex").slice(0, 24)}`,
      userName: email,
      displayName: arg1,
      title: arg2 ?? "",
      active: true,
    });
    return r.status === 201 ? console.log("creato:", show(r.body)) : fail(r);
  }
  const user = await find(email);
  if (!user) return console.error(`Nessun account con userName ${email}`) || process.exit(1);
  if (cmd === "get") return console.log(JSON.stringify(user, null, 2));
  const ops = {
    rename: [{ op: "Replace", path: "displayName", value: arg1 }],
    title: [{ op: "Replace", path: "title", value: arg1 }],
    deactivate: [{ op: "Replace", path: "active", value: "False" }],
    activate: [{ op: "Replace", path: "active", value: "True" }],
  }[cmd];
  if (ops) {
    const r = await patch(user.id, ops);
    return r.status === 200 ? console.log("ok:", show(r.body)) : fail(r);
  }
  if (cmd === "delete") {
    const r = await call("DELETE", `/Users/${user.id}`);
    return r.status === 204 ? console.log("disattivato (l'account resta, con i suoi dati)") : fail(r);
  }
  usage();
}

function fail(r) {
  console.error(`Errore ${r.status}:`, r.body?.detail ?? JSON.stringify(r.body));
  process.exit(1);
}
function usage() {
  console.error('Uso: node scripts/dev-scim.mjs list | get|deactivate|activate|delete <email> | create <email> "<Nome>" [titolo] | rename|title <email> "<testo>"');
  process.exit(2);
}
main().catch((e) => {
  console.error("Impossibile contattare l'app:", e.message);
  process.exit(1);
});
