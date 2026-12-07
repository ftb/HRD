#!/usr/bin/env node
/**
 * A stand-in for Microsoft Entra ID, to try single sign-on by hand on your own machine (no tenant needed).
 * NOT for production: it signs in whoever you pick, with no password.
 *
 *   npm run dev:idp                      # http://127.0.0.1:4010
 *   AUTH_MODE=both OIDC_ISSUER=http://127.0.0.1:4010 OIDC_CLIENT_ID=dev-client OIDC_CLIENT_SECRET=dev-secret \
 *     APP_BASE_URL=http://localhost:3000 npm run dev
 *
 * Then "Accedi con Microsoft" on the sign-in page opens this provider's page: pick a person and you are back in the app.
 * It speaks what the app uses of OpenID Connect (discovery, keys, authorization code with PKCE, id token signed RS256
 * with Entra-like claims: oid, tid, preferred_username, email, name; `sub` differs from `oid`, as in Entra).
 *
 * Variables: IDP_PORT (4010), OIDC_CLIENT_ID (dev-client), OIDC_CLIENT_SECRET (dev-secret),
 *            DEV_IDP_USERS (comma-separated emails to offer; default: the demo accounts).
 * The signing key is kept in .dev-idp-key.json, so restarting this script does not invalidate the app's cached keys.
 */
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { exportJWK, generateKeyPair, importJWK, SignJWT } from "jose";

const PORT = Number(process.env.IDP_PORT ?? 4010);
const ISSUER = `http://127.0.0.1:${PORT}`;
const CLIENT_ID = process.env.OIDC_CLIENT_ID ?? "dev-client";
const CLIENT_SECRET = process.env.OIDC_CLIENT_SECRET ?? "dev-secret";
const TENANT = "00000000-1111-2222-3333-444444444444";
const KEY_FILE = ".dev-idp-key.json";

const DEFAULT_USERS = [
  "admin@company.internal",
  "elena.rostova@company.internal",
  "sarah.jenkins@company.internal",
  "alex.rivera@company.internal",
  "nuova.persona@company.internal",
];
const users = (process.env.DEV_IDP_USERS ?? "").split(",").map((u) => u.trim()).filter(Boolean);
const OFFERED = users.length ? users : DEFAULT_USERS;

// The same person always gets the same object id, like in Entra.
const oidFor = (email) => {
  const h = createHash("sha1").update(`dev-idp:${email.toLowerCase()}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};
const nameFor = (email) =>
  email
    .split("@")[0]
    .split(/[._-]/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");

let privateKey;
let publicJwk;
if (fs.existsSync(KEY_FILE)) {
  const saved = JSON.parse(fs.readFileSync(KEY_FILE, "utf8"));
  privateKey = await importJWK(saved.private, "RS256");
  publicJwk = saved.public;
} else {
  const pair = await generateKeyPair("RS256", { extractable: true });
  publicJwk = { ...(await exportJWK(pair.publicKey)), kid: "dev1", alg: "RS256", use: "sig" };
  fs.writeFileSync(KEY_FILE, JSON.stringify({ private: await exportJWK(pair.privateKey), public: publicJwk }), { mode: 0o600 });
  privateKey = pair.privateKey;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const codes = new Map(); // code -> { email, name, nonce, challenge }

function page(title, body) {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font:16px system-ui,sans-serif;max-width:30rem;margin:3rem auto;padding:0 1rem;color:#1b1b1b}h1{font-size:1.2rem}
.tag{background:#fde68a;border-radius:4px;padding:.1rem .4rem;font-size:.8rem}label{display:block;padding:.45rem .6rem;border:1px solid #ccc;border-radius:6px;margin:.35rem 0;cursor:pointer}
input[type=text]{width:100%;padding:.45rem;border:1px solid #ccc;border-radius:6px;box-sizing:border-box}button{margin-top:1rem;padding:.6rem 1.2rem;border:0;border-radius:6px;background:#2563eb;color:#fff;font-size:1rem;cursor:pointer}small{color:#555}</style>${body}`;
}

function loginPage(q) {
  const hidden = ["redirect_uri", "state", "nonce", "code_challenge", "client_id"].map((k) => `<input type="hidden" name="${k}" value="${esc(q.get(k) ?? "")}">`).join("");
  const hint = q.get("login_hint") ?? "";
  const options = OFFERED.map((e, i) => `<label><input type="radio" name="pick" value="${esc(e)}" ${hint ? (hint === e ? "checked" : "") : i === 0 ? "checked" : ""}> ${esc(e)} <small>(${esc(nameFor(e))})</small></label>`).join("");
  return page(
    "Accesso (provider di prova)",
    `<h1>Provider di prova <span class="tag">non è Microsoft</span></h1>
<p>Scegli chi accede all'app. Nessuna password: serve solo a provare.</p>
<form method="post" action="/authorize">${hidden}${options}
<label><input type="radio" name="pick" value="__custom" ${hint && !OFFERED.includes(hint) ? "checked" : ""}> Un altro indirizzo:
<input type="text" name="custom" placeholder="nome.cognome@company.internal" value="${esc(OFFERED.includes(hint) ? "" : hint)}"></label>
<button>Accedi</button></form>`
  );
}

const readBody = async (req) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw;
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", ISSUER);
  const send = (status, type, body, headers = {}) => {
    res.writeHead(status, { "content-type": type, ...headers });
    res.end(body);
  };
  const json = (status, body) => send(status, "application/json", JSON.stringify(body));

  try {
    if (url.pathname === "/.well-known/openid-configuration") {
      return json(200, {
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/jwks`,
        end_session_endpoint: `${ISSUER}/logout`,
      });
    }
    if (url.pathname === "/jwks") return json(200, { keys: [publicJwk] });

    if (url.pathname === "/authorize" && req.method === "GET") {
      if (url.searchParams.get("client_id") !== CLIENT_ID) return send(400, "text/plain", `client_id sconosciuto (atteso "${CLIENT_ID}": OIDC_CLIENT_ID dell'app deve coincidere)`);
      return send(200, "text/html; charset=utf-8", loginPage(url.searchParams));
    }
    if (url.pathname === "/authorize" && req.method === "POST") {
      const f = new URLSearchParams(await readBody(req));
      const email = (f.get("pick") === "__custom" ? f.get("custom") ?? "" : f.get("pick") ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(400, "text/plain", "Indirizzo non valido");
      const back = new URL(f.get("redirect_uri") ?? "");
      if (!["localhost", "127.0.0.1"].includes(back.hostname)) return send(400, "text/plain", "redirect_uri non locale: rifiutato");
      const code = randomUUID();
      codes.set(code, { email, name: nameFor(email), nonce: f.get("nonce"), challenge: f.get("code_challenge") });
      back.searchParams.set("code", code);
      back.searchParams.set("state", f.get("state") ?? "");
      console.log(`[idp] ${email} accede (oid ${oidFor(email)})`);
      return send(302, "text/plain", "", { location: back.toString() });
    }

    if (url.pathname === "/token" && req.method === "POST") {
      const f = new URLSearchParams(await readBody(req));
      const entry = codes.get(f.get("code") ?? "");
      codes.delete(f.get("code") ?? ""); // a code works once
      if (!entry) return json(400, { error: "invalid_grant" });
      if (f.get("client_id") !== CLIENT_ID || f.get("client_secret") !== CLIENT_SECRET) return json(401, { error: "invalid_client" });
      if (createHash("sha256").update(f.get("code_verifier") ?? "").digest("base64url") !== entry.challenge) return json(400, { error: "invalid_grant", error_description: "PKCE" });
      const now = Math.floor(Date.now() / 1000);
      const idToken = await new SignJWT({
        oid: oidFor(entry.email),
        tid: TENANT,
        email: entry.email,
        preferred_username: entry.email,
        name: entry.name,
        nonce: entry.nonce,
      })
        .setProtectedHeader({ alg: "RS256", kid: publicJwk.kid })
        .setIssuer(ISSUER)
        .setAudience(CLIENT_ID)
        .setSubject(`pairwise-${oidFor(entry.email)}`) // like Entra: sub is not oid
        .setIssuedAt(now)
        .setExpirationTime(now + 3600)
        .sign(privateKey);
      return json(200, { id_token: idToken, token_type: "Bearer" });
    }

    if (url.pathname === "/logout") {
      const back = url.searchParams.get("post_logout_redirect_uri");
      console.log("[idp] uscita richiesta dall'app");
      return send(200, "text/html; charset=utf-8", page("Uscito", `<h1>Uscito dal provider di prova</h1>${back ? `<p><a href="${esc(back)}">Torna all'app</a></p>` : ""}`));
    }
    send(404, "text/plain", "Not found");
  } catch (err) {
    console.error("[idp] errore:", err);
    send(500, "text/plain", "Errore");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Provider di prova su ${ISSUER}  (client "${CLIENT_ID}", secret "${CLIENT_SECRET}")`);
  console.log("Avvia l'app con:");
  console.log(`  AUTH_MODE=both OIDC_ISSUER=${ISSUER} OIDC_CLIENT_ID=${CLIENT_ID} OIDC_CLIENT_SECRET=${CLIENT_SECRET} APP_BASE_URL=http://localhost:3000 npm run dev`);
});
