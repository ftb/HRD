"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, KeyRound, Plug, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { WebhooksSection } from "@/components/WebhooksSection";
import { TeamsSection } from "@/components/TeamsSection";

/** An API key as /api/admin/api-keys lists it (never the secret). Dates are ms since epoch. */
interface ApiKeyItem {
  id: number;
  name: string;
  prefix: string;
  scopes: string[];
  status: "active" | "revoked" | "expired";
  createdAt: number;
  createdByName: string | null;
  expiresAt: number | null;
  lastUsedAt: number | null;
}

/** Classes of the text fields of the panel. */
const inputClass = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-gray-800";

/**
 * The Integrations page of the Administration (administrators only). It holds the API keys of the public API (/api/v1):
 * create a key (name, scopes, optional expiry), see it once, list the keys with their last use and revoke them,
 * the alerts in Microsoft Teams (TeamsSection) and the outgoing webhooks (WebhooksSection).
 */
export function IntegrationsPanel() {
  const { t, locale } = useApp();
  const [keys, setKeys] = useState<ApiKeyItem[] | null>(null);
  const [scopes, setScopes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [expiresOn, setExpiresOn] = useState("");
  const [created, setCreated] = useState<{ name: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/api-keys", { cache: "no-store" });
      if (!res.ok) throw new Error("load");
      const data = await res.json();
      setKeys(data.keys);
      setScopes(data.scopes);
      setError(null);
    } catch {
      setError(t.intLoadError);
    }
  }, [t]);

  useEffect(() => {
    // the first load runs after the first render, like the other administration lists
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);

  const scopeLabel: Record<string, string> = { "employees:read": t.intScopeEmployees, "plans:read": t.intScopePlans, "catalog:read": t.intScopeCatalog };
  const statusLabel = { active: t.intStatusActive, revoked: t.intStatusRevoked, expired: t.intStatusExpired };
  const statusTone = { active: "bg-emerald-50 text-emerald-700", revoked: "bg-slate-100 text-slate-600", expired: "bg-amber-50 text-amber-700" };
  const when = (ms: number | null, empty: string) => (ms ? new Date(ms).toLocaleDateString(locale) : empty);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/api-keys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, scopes: chosen, expiresOn: expiresOn || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.intCreateError);
        return;
      }
      setCreated({ name: data.name, key: data.key });
      setCopied(false);
      setName("");
      setChosen([]);
      setExpiresOn("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function revoke(item: ApiKeyItem) {
    if (!confirm(t.intRevokeConfirm.replace("{name}", item.name))) return;
    const res = await fetch(`/api/admin/api-keys/${item.id}`, { method: "DELETE" });
    if (res.ok) await load();
    else setError(t.intCreateError);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (!keys) return <p className="py-10 text-center text-sm text-slate-500">{error ?? "…"}</p>;

  return (
    <div className="space-y-4" data-testid="integrations">
      <div className="flex items-start gap-2">
        <div className="rounded-xl bg-indigo-50 p-2 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
          <Plug className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-lg font-bold text-slate-900">{t.intTitle}</h3>
          <p className="max-w-2xl text-xs text-slate-500">{t.intIntro}</p>
        </div>
      </div>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900" data-testid="api-keys">
        <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
          <KeyRound className="h-4 w-4" />
          {t.intApiKeysTitle}
        </h4>
        <p className="text-xs text-slate-500">
          {t.intApiKeysIntro}{" "}
          <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="font-bold text-indigo-600 underline">
            {t.intOpenApi}
          </a>
        </p>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700" data-testid="api-key-error">
            {error}
          </p>
        )}

        {created && (
          <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-400/30 dark:bg-emerald-500/10" data-testid="api-key-created">
            <p className="text-sm font-bold text-emerald-800">{t.intKeyCreated.replace("{name}", created.name)}</p>
            <p className="text-xs text-emerald-800">{t.intKeyCreatedWarning}</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 break-all rounded-lg bg-white px-3 py-2 text-xs text-slate-800 dark:bg-gray-800 dark:text-slate-100" data-testid="api-key-secret">
                {created.key}
              </code>
              <button type="button" onClick={() => void copy(created.key)} className="flex items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-emerald-700 dark:bg-gray-800">
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? t.intCopied : t.intCopy}
              </button>
            </div>
            <button type="button" onClick={() => setCreated(null)} className="text-xs font-bold text-emerald-800 underline">
              {t.intKeyDone}
            </button>
          </div>
        )}

        <form onSubmit={create} className="grid gap-3 md:grid-cols-[1fr_auto]" data-testid="api-key-form">
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.intKeyName}
                maxLength={120}
                required
                data-testid="api-key-name"
                className={`${inputClass} min-w-56 flex-1`}
              />
              <label className="flex items-center gap-2 text-xs text-slate-600">
                {t.intKeyExpires}
                <input type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} data-testid="api-key-expires" className={inputClass} />
              </label>
            </div>
            <div className="flex flex-wrap gap-3">
              {scopes.map((s) => (
                <label key={s} className="flex items-center gap-1.5 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={chosen.includes(s)}
                    onChange={(e) => setChosen(e.target.checked ? [...chosen, s] : chosen.filter((x) => x !== s))}
                    data-testid={`api-key-scope-${s}`}
                  />
                  {scopeLabel[s] ?? s}
                </label>
              ))}
            </div>
          </div>
          <button
            type="submit"
            disabled={busy || !name.trim() || chosen.length === 0}
            data-testid="api-key-create"
            className="self-start rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {t.intCreateKey}
          </button>
        </form>

        {keys.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500" data-testid="api-keys-empty">
            {t.intNoKeys}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="api-keys-table">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-3">{t.intColName}</th>
                  <th className="py-2 pr-3">{t.intColKey}</th>
                  <th className="py-2 pr-3">{t.intColScopes}</th>
                  <th className="py-2 pr-3">{t.intColLastUsed}</th>
                  <th className="py-2 pr-3">{t.intColExpires}</th>
                  <th className="py-2 pr-3">{t.intColStatus}</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id} className="border-t border-slate-100 dark:border-white/10" data-testid={`api-key-row-${k.id}`}>
                    <td className="py-2 pr-3 font-bold text-slate-800">{k.name}</td>
                    <td className="py-2 pr-3 font-mono text-xs text-slate-600">{k.prefix}…</td>
                    <td className="py-2 pr-3 text-xs text-slate-600">{k.scopes.map((s) => scopeLabel[s] ?? s).join(", ")}</td>
                    <td className="py-2 pr-3 text-xs text-slate-600">{when(k.lastUsedAt, t.intNever)}</td>
                    <td className="py-2 pr-3 text-xs text-slate-600">{when(k.expiresAt, "—")}</td>
                    <td className="py-2 pr-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${statusTone[k.status]}`}>{statusLabel[k.status]}</span>
                    </td>
                    <td className="py-2 text-right">
                      {k.status !== "revoked" && (
                        <button type="button" onClick={() => void revoke(k)} data-testid={`api-key-revoke-${k.id}`} className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:underline">
                          <Trash2 className="h-3.5 w-3.5" />
                          {t.intRevoke}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <TeamsSection />

      <WebhooksSection />
    </div>
  );
}
