"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, KeyRound, RefreshCw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import type { SsoStatus, StatusWarning } from "@/lib/sso-status";

/** A label and value line of a card. */
function Row({ label, children, testId }: { label: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-1.5 text-sm" data-testid={testId}>
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-all text-right font-semibold text-slate-800 dark:text-slate-100">{children}</dd>
    </div>
  );
}

/** A titled group of rows. */
function Card({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} className="space-y-1 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-gray-800">
      <h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{title}</h4>
      <dl className="divide-y divide-slate-100 dark:divide-white/10">{children}</dl>
    </section>
  );
}

/** Badge colors of each provisioning state (see ScimHealth in src/lib/sso-status.ts). */
const HEALTH_TONE: Record<string, string> = {
  ok: "bg-emerald-50 text-emerald-700 border-emerald-200",
  waiting: "bg-amber-50 text-amber-700 border-amber-200",
  stale: "bg-rose-50 text-rose-700 border-rose-200",
  off: "bg-slate-100 text-slate-600 border-slate-200",
};

/**
 * The "Sign-in and synchronization" page of the administration: sign-in mode, SCIM state and activity, people counts and warnings, read from /api/admin/sso-status (administrators only).
 */
export function SsoStatusPanel() {
  const { t, locale } = useApp();
  const [status, setStatus] = useState<SsoStatus | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/sso-status", { cache: "no-store" });
      if (!res.ok) throw new Error("load");
      setStatus(await res.json());
      setError(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    // the first load runs after the first render, like the other administration lists
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);

  const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString(locale) : t.ssoNever);
  const yesNo = (v: boolean) => (v ? t.ssoYes : t.ssoNo);

  if (error && !status) return <p className="py-10 text-center text-sm text-rose-600">{t.ssoLoadError}</p>;
  if (!status) return <p className="py-10 text-center text-sm text-slate-500">…</p>;

  const modeLabel = { password: t.ssoModePassword, both: t.ssoModeBoth, sso: t.ssoModeSso }[status.mode];
  const healthLabel = { off: t.ssoScimOff, waiting: t.ssoScimWaiting, ok: t.ssoScimOk, stale: t.ssoScimStale }[status.scim.health];
  const warningText: Record<StatusWarning, string> = {
    auth_mode_invalid: t.ssoWarnModeInvalid,
    scim_token_short: t.ssoWarnTokenShort,
    sso_not_usable: t.ssoWarnSsoNotUsable,
    no_local_admin: t.ssoWarnNoLocalAdmin,
    scim_waiting: t.ssoWarnScimWaiting,
    scim_stale: t.ssoWarnScimStale,
    unlinked_people: t.ssoWarnUnlinked.replace("{n}", String(status.people.unlinked)),
    domains_open: t.ssoWarnDomains,
  };
  const eventLabel: Record<string, string> = {
    "scim.user.create": t.ssoEvCreate,
    "scim.user.update": t.ssoEvUpdate,
    "scim.user.deactivate": t.ssoEvDeactivate,
    "scim.user.reactivate": t.ssoEvReactivate,
    "scim.ip_blocked": t.ssoEvBlocked,
  };
  const activity: [string, string][] = [
    ["user.create", t.ssoActCreate],
    ["user.update", t.ssoActUpdate],
    ["user.deactivate", t.ssoActDeactivate],
    ["user.reactivate", t.ssoActReactivate],
    ["ip_blocked", t.ssoActBlocked],
  ];

  return (
    <div className="space-y-4" data-testid="sso-status">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <div className="rounded-xl bg-indigo-50 p-2 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">{t.ssoTitle}</h3>
            <p className="max-w-2xl text-xs text-slate-500">{t.ssoIntro}</p>
          </div>
        </div>
        <button
          type="button"
          data-testid="sso-refresh"
          onClick={() => void load()}
          disabled={busy}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-60 dark:border-white/15 dark:bg-gray-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
          {t.ssoRefresh}
        </button>
      </div>

      <section
        data-testid="sso-warnings"
        className={`rounded-2xl border p-4 ${status.warnings.length ? "border-amber-200 bg-amber-50 dark:border-amber-400/30 dark:bg-amber-500/10" : "border-emerald-200 bg-emerald-50 dark:border-emerald-400/30 dark:bg-emerald-500/10"}`}
      >
        <h4 className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
          {status.warnings.length ? <AlertTriangle className="h-4 w-4 text-amber-600" /> : <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
          {t.ssoWarningsTitle}
        </h4>
        {status.warnings.length === 0 ? (
          <p className="text-sm text-slate-600">{t.ssoAllGood}</p>
        ) : (
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
            {status.warnings.map((w) => (
              <li key={w} data-testid={`sso-warning-${w}`}>
                {warningText[w]}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t.ssoSectionSignIn} testId="sso-card-signin">
          <Row label={modeLabel} testId="sso-mode">
            <span className="text-xs font-bold uppercase text-indigo-700">{status.mode}</span>
          </Row>
          {status.sso.usable && (
            <>
              <Row label={t.ssoIssuer}>{status.sso.issuer}</Row>
              {status.sso.tenantId && <Row label={t.ssoTenant}>{status.sso.tenantId}</Row>}
              <Row label={t.ssoRedirect}>{status.sso.redirectUri}</Row>
              <Row label={t.ssoLinkByEmail}>{yesNo(status.sso.linkByEmail)}</Row>
              <Row label={t.ssoAutoProvision}>{yesNo(status.sso.autoProvision)}</Row>
              <Row label={t.ssoDomains}>{status.sso.allowedDomains.length ? status.sso.allowedDomains.join(", ") : t.ssoAnyDomain}</Row>
              <Row label={t.ssoLastLogin}>{when(status.sso.lastLoginAt)}</Row>
              <Row label={t.ssoSignedIn7}>{status.sso.peopleSignedInLast7Days}</Row>
            </>
          )}
          {status.mode !== "password" && <Row label={t.ssoLocalAdmins}>{status.sso.localAdmins}</Row>}
        </Card>

        <Card title={t.ssoSectionScim} testId="sso-card-scim">
          <div className="py-2">
            <span data-testid="sso-scim-health" data-health={status.scim.health} className={`inline-block rounded-xl border px-2.5 py-1 text-xs font-bold ${HEALTH_TONE[status.scim.health]}`}>
              {healthLabel}
            </span>
          </div>
          {status.scim.enabled && (
            <>
              {status.scim.endpoint && <Row label={t.ssoScimEndpoint}>{status.scim.endpoint}</Row>}
              <Row label={t.ssoScimTokens}>
                {status.scim.tokens}
                {status.scim.rotating && <span className="ml-2 text-[11px] font-normal text-amber-700">{t.ssoScimRotating}</span>}
              </Row>
              <Row label={t.ssoScimLastContact} testId="sso-scim-last-contact">
                {when(status.scim.lastContactAt)}
              </Row>
              <Row label={t.ssoScimLastChange}>{when(status.scim.lastChangeAt)}</Row>
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t.ssoSectionPeople} testId="sso-card-people">
          <Row label={t.ssoPeopleActive}>{status.people.active}</Row>
          <Row label={t.ssoPeopleDeactivated}>{status.people.deactivated}</Row>
          <Row label={t.ssoPeopleLinked}>{status.people.linked}</Row>
          <Row label={t.ssoPeopleSso}>{status.people.withSsoSignIn}</Row>
          <Row label={t.ssoPeopleUnlinked} testId="sso-people-unlinked">
            {status.people.unlinked}
          </Row>
        </Card>

        {status.scim.enabled && (
          <section data-testid="sso-activity" className="space-y-1 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-gray-800">
            <h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{t.ssoActivity}</h4>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-400">
                  <th className="py-1 text-left font-medium" />
                  <th className="py-1 text-right font-medium">{t.ssoLast7}</th>
                  <th className="py-1 text-right font-medium">{t.ssoLast30}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {activity.map(([key, label]) => (
                  <tr key={key} data-testid={`sso-activity-${key}`}>
                    <td className="py-1.5 text-slate-500">{label}</td>
                    <td className="py-1.5 text-right font-semibold">{status.scim.last7Days[key] ?? 0}</td>
                    <td className="py-1.5 text-right font-semibold">{status.scim.last30Days[key] ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>

      {status.scim.enabled && (
        <section data-testid="sso-recent" className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-gray-800">
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{t.ssoRecentTitle}</h4>
          {status.recent.length === 0 ? (
            <p className="text-sm text-slate-400">{t.ssoRecentEmpty}</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-white/10">
              {status.recent.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5 text-xs">
                  <span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{eventLabel[e.action] ?? e.action}</span>
                    {e.employeeName && <span className="text-slate-500"> · {e.employeeName}</span>}
                  </span>
                  <span className="text-slate-400">{new Date(e.at).toLocaleString(locale)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
