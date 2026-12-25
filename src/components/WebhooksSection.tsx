"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { Check, Copy, Send, Trash2, Webhook } from "lucide-react";
import { useApp } from "@/context/AppContext";

/** A webhook as /api/admin/webhooks lists it (never the full address or the secret). Dates are ms since epoch. */
interface WebhookItem {
  id: number;
  name: string;
  kind: "generic" | "teams";
  host: string;
  events: string[];
  active: boolean;
  lastStatus: "sent" | "failed" | null;
  lastDeliveryAt: number | null;
}

/** A delivery as /api/admin/webhooks/{id}/deliveries lists it. */
interface DeliveryItem {
  id: number;
  eventType: string;
  status: "pending" | "sent" | "failed";
  attempts: number;
  lastCode: number | null;
  lastError: string | null;
  createdAt: number;
}

const inputClass = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-gray-800";

/**
 * The webhooks block of the Integrations page: add a webhook (a Teams channel or signed JSON), choose its events, send a
 * test, pause it, read its deliveries (and retry a failed one) and delete it. The signing secret of a "generic" webhook is
 * shown once, when it is created.
 */
export function WebhooksSection() {
  const { t, locale } = useApp();
  const [items, setItems] = useState<WebhookItem[] | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ id: number; ok: boolean; text: string } | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"generic" | "teams">("teams");
  const [url, setUrl] = useState("");
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [created, setCreated] = useState<{ name: string; secret: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [deliveries, setDeliveries] = useState<DeliveryItem[] | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/webhooks", { cache: "no-store" });
      if (!res.ok) throw new Error("load");
      const data = await res.json();
      setItems(data.webhooks);
      setEvents(data.events);
      setError(null);
    } catch {
      setError(t.intLoadError);
    }
  }, [t]);

  const loadDeliveries = useCallback(async (id: number) => {
    const res = await fetch(`/api/admin/webhooks/${id}/deliveries`, { cache: "no-store" });
    setDeliveries(res.ok ? (await res.json()).deliveries : []);
  }, []);

  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);

  const eventLabel: Record<string, string> = {
    "plan.sign_requested": t.whEvent_sign_requested,
    "plan.sign_waiting": t.whEvent_sign_waiting,
    "plan.started": t.whEvent_started,
    "plan.due_soon": t.whEvent_due_soon,
    "plan.overdue": t.whEvent_overdue,
    "plan.checkin_late": t.whEvent_checkin_late,
  };
  const statusLabel = { pending: t.whStatusPending, sent: t.whStatusSent, failed: t.whStatusFailed };
  const statusTone = { pending: "bg-slate-100 text-slate-600", sent: "bg-emerald-50 text-emerald-700", failed: "bg-rose-50 text-rose-700" };
  const selected = chosen ?? events;
  const stamp = (ms: number) => new Date(ms).toLocaleString(locale);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/webhooks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, kind, url, events: selected }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.whCreateError);
        return;
      }
      setCreated(data.secret ? { name: data.name, secret: data.secret } : null);
      setCopied(false);
      setName("");
      setUrl("");
      setChosen(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function patch(item: WebhookItem, body: Record<string, unknown>) {
    const res = await fetch(`/api/admin/webhooks/${item.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) await load();
    else setError(t.whCreateError);
  }

  async function remove(item: WebhookItem) {
    if (!confirm(t.whDeleteConfirm)) return;
    const res = await fetch(`/api/admin/webhooks/${item.id}`, { method: "DELETE" });
    if (res.ok) {
      if (open === item.id) setOpen(null);
      await load();
    } else setError(t.whCreateError);
  }

  async function test(item: WebhookItem) {
    setNotice(null);
    const res = await fetch(`/api/admin/webhooks/${item.id}/test`, { method: "POST" });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) return setError(t.whCreateError);
    setNotice({
      id: item.id,
      ok: data.ok,
      text: data.ok ? t.whTestOk.replace("{code}", String(data.code)) : t.whTestFail.replace("{error}", data.error ?? ""),
    });
    await load();
  }

  async function toggleDeliveries(item: WebhookItem) {
    if (open === item.id) return setOpen(null);
    setOpen(item.id);
    setDeliveries(null);
    await loadDeliveries(item.id);
  }

  async function retry(webhookId: number, deliveryId: number) {
    const res = await fetch(`/api/admin/webhooks/${webhookId}/deliveries/${deliveryId}/retry`, { method: "POST" });
    if (res.ok) await loadDeliveries(webhookId);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900" data-testid="webhooks">
      <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
        <Webhook className="h-4 w-4" />
        {t.whTitle}
      </h4>
      <p className="max-w-3xl text-xs text-slate-500">{t.whIntro}</p>

      {error && (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700" data-testid="webhook-error">
          {error}
        </p>
      )}

      {created && (
        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-400/30 dark:bg-emerald-500/10" data-testid="webhook-created">
          <p className="text-sm font-bold text-emerald-800">{t.whCreated}</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 break-all rounded-lg bg-white px-3 py-2 text-xs text-slate-800 dark:bg-gray-800 dark:text-slate-100" data-testid="webhook-secret">
              {created.secret}
            </code>
            <button type="button" onClick={() => void copy(created.secret)} className="flex items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-emerald-700 dark:bg-gray-800">
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? t.intCopied : t.intCopy}
            </button>
          </div>
          <button type="button" onClick={() => setCreated(null)} className="text-xs font-bold text-emerald-800 underline">
            {t.intKeyDone}
          </button>
        </div>
      )}

      <form onSubmit={create} className="space-y-2" data-testid="webhook-form">
        <div className="flex flex-wrap gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.whName} maxLength={120} required data-testid="webhook-name" className={`${inputClass} min-w-48`} />
          <select value={kind} onChange={(e) => setKind(e.target.value as "generic" | "teams")} aria-label={t.whKind} data-testid="webhook-kind" className={inputClass}>
            <option value="teams">{t.whKindTeams}</option>
            <option value="generic">{t.whKindGeneric}</option>
          </select>
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t.whUrl} required data-testid="webhook-url" className={`${inputClass} min-w-72 flex-1`} />
        </div>
        <p className="text-xs text-slate-500">{kind === "teams" ? t.whUrlHintTeams : t.whUrlHintGeneric}</p>
        <div className="flex flex-wrap gap-3">
          {events.map((ev) => (
            <label key={ev} className="flex items-center gap-1.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={selected.includes(ev)}
                onChange={(e) => setChosen(e.target.checked ? [...selected, ev] : selected.filter((x) => x !== ev))}
                data-testid={`webhook-event-${ev}`}
              />
              {eventLabel[ev] ?? ev}
            </label>
          ))}
        </div>
        <button
          type="submit"
          disabled={busy || !name.trim() || !url.trim() || selected.length === 0}
          data-testid="webhook-create"
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {t.whCreate}
        </button>
      </form>

      {items && items.length === 0 && (
        <p className="py-4 text-center text-sm text-slate-500" data-testid="webhooks-empty">
          {t.whNone}
        </p>
      )}
      {items && items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="webhooks-table">
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-2 pr-3">{t.intColName}</th>
                <th className="py-2 pr-3">{t.whKind}</th>
                <th className="py-2 pr-3">{t.whEvents}</th>
                <th className="py-2 pr-3">{t.whColLast}</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {items.map((w) => (
                <Fragment key={w.id}>
                  <tr className="border-t border-slate-100 align-top dark:border-white/10" data-testid={`webhook-row-${w.id}`}>
                    <td className="py-2 pr-3">
                      <div className="font-bold text-slate-800">{w.name}</div>
                      <div className="font-mono text-xs text-slate-500">{w.host}</div>
                      {!w.active && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">{t.whPaused}</span>}
                    </td>
                    <td className="py-2 pr-3 text-xs text-slate-600">{w.kind === "teams" ? t.whKindTeams : t.whKindGeneric}</td>
                    <td className="py-2 pr-3 text-xs text-slate-600">{w.events.map((ev) => eventLabel[ev] ?? ev).join(", ")}</td>
                    <td className="py-2 pr-3 text-xs text-slate-600">
                      {w.lastDeliveryAt ? (
                        <>
                          <span className={`rounded-full px-2 py-0.5 font-bold ${w.lastStatus === "failed" ? statusTone.failed : statusTone.sent}`}>
                            {w.lastStatus === "failed" ? t.whStatusFailed : t.whStatusSent}
                          </span>{" "}
                          {stamp(w.lastDeliveryAt)}
                        </>
                      ) : (
                        t.intNever
                      )}
                    </td>
                    <td className="space-x-3 whitespace-nowrap py-2 text-right text-xs font-bold">
                      <button type="button" onClick={() => void test(w)} data-testid={`webhook-test-${w.id}`} className="inline-flex items-center gap-1 text-indigo-600 hover:underline">
                        <Send className="h-3.5 w-3.5" />
                        {t.whTest}
                      </button>
                      <button type="button" onClick={() => void patch(w, { active: !w.active })} data-testid={`webhook-toggle-${w.id}`} className="text-slate-600 hover:underline">
                        {w.active ? t.whPause : t.whResume}
                      </button>
                      <button type="button" onClick={() => void toggleDeliveries(w)} data-testid={`webhook-deliveries-${w.id}`} className="text-slate-600 hover:underline">
                        {open === w.id ? t.whHide : t.whDeliveries}
                      </button>
                      <button type="button" onClick={() => void remove(w)} data-testid={`webhook-delete-${w.id}`} className="inline-flex items-center gap-1 text-rose-600 hover:underline">
                        <Trash2 className="h-3.5 w-3.5" />
                        {t.whDelete}
                      </button>
                    </td>
                  </tr>
                  {notice?.id === w.id && (
                    <tr>
                      <td colSpan={5} className={`pb-2 text-xs font-bold ${notice.ok ? "text-emerald-700" : "text-rose-700"}`} data-testid="webhook-test-result">
                        {notice.text}
                      </td>
                    </tr>
                  )}
                  {open === w.id && (
                    <tr>
                      <td colSpan={5} className="pb-3" data-testid={`webhook-log-${w.id}`}>
                        {!deliveries ? (
                          "…"
                        ) : deliveries.length === 0 ? (
                          <p className="text-xs text-slate-500">{t.whNoDeliveries}</p>
                        ) : (
                          <table className="w-full text-left text-xs">
                            <thead className="uppercase tracking-wide text-slate-500">
                              <tr>
                                <th className="py-1 pr-3">{t.whColEvent}</th>
                                <th className="py-1 pr-3">{t.whColWhen}</th>
                                <th className="py-1 pr-3">{t.intColStatus}</th>
                                <th className="py-1 pr-3">{t.whColAttempts}</th>
                                <th className="py-1 pr-3">{t.whColResult}</th>
                                <th className="py-1" />
                              </tr>
                            </thead>
                            <tbody>
                              {deliveries.map((d) => (
                                <tr key={d.id} className="border-t border-slate-100 dark:border-white/10">
                                  <td className="py-1 pr-3">{eventLabel[d.eventType] ?? d.eventType}</td>
                                  <td className="py-1 pr-3">{stamp(d.createdAt)}</td>
                                  <td className="py-1 pr-3">
                                    <span className={`rounded-full px-2 py-0.5 font-bold ${statusTone[d.status]}`}>{statusLabel[d.status]}</span>
                                  </td>
                                  <td className="py-1 pr-3">{d.attempts}</td>
                                  <td className="py-1 pr-3">{d.lastError ?? (d.lastCode ? `HTTP ${d.lastCode}` : "")}</td>
                                  <td className="py-1 text-right">
                                    {d.status === "failed" && (
                                      <button type="button" onClick={() => void retry(w.id, d.id)} data-testid={`webhook-retry-${d.id}`} className="font-bold text-indigo-600 hover:underline">
                                        {t.whRetry}
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
