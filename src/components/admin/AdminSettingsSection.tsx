"use client";

import {
  LANGUAGE_CODES,
  LANGUAGE_INFO,
  parseEnabledLanguages,
  serializeEnabledLanguages,
  type LanguageCode,
} from "@/lib/languages";
import { CURRENCIES, CURRENCY_KEY, DEFAULT_CURRENCY, currencySymbol, parseCurrency, type CurrencyCode } from "@/lib/money";
import React, { useState, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import { Settings, Save, Globe } from "lucide-react";

interface AdminSettingsSectionProps {
  notify: (message: string, type?: "success" | "error") => void;
  onDataChanged: () => void;
}

/** System settings (language, organization, notifications, optional modules, AI). The values are read when the tab opens. */
export function AdminSettingsSection({ notify, onDataChanged }: AdminSettingsSectionProps) {
  const { t, locale, refreshSystemSettings, refreshModules } = useApp();

  // System settings state
  const [adminDefaultLang, setAdminDefaultLang] = useState<string>("en");
  const [adminEnabledLangs, setAdminEnabledLangs] = useState<string[]>([...LANGUAGE_CODES]);
  const [adminOrgName, setAdminOrgName] = useState<string>("TalentForge Enterprise");
  const [adminDefaultPeriod, setAdminDefaultPeriod] = useState<string>("Annual 2026");
  const [adminCurrency, setAdminCurrency] = useState<CurrencyCode>(DEFAULT_CURRENCY);
  const [adminDueSoonDays, setAdminDueSoonDays] = useState<string>("14");
  const [adminCheckInDays, setAdminCheckInDays] = useState<string>("30");
  const [adminDigestHour, setAdminDigestHour] = useState<string>("8");
  const [adminTalentPools, setAdminTalentPools] = useState<boolean>(false);
  const [adminSuccession, setAdminSuccession] = useState<boolean>(false);
  const [adminAi, setAdminAi] = useState<boolean>(false);
  const [adminOneToOne, setAdminOneToOne] = useState<boolean>(false);
  const [adminRecognitions, setAdminRecognitions] = useState<boolean>(false);
  const [aiStatus, setAiStatus] = useState<{ configured?: boolean; provider?: string | null; model?: string | null } | null>(null);
  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false);
  // The form is shown once the stored values are in: text typed before would be overwritten by them.
  const [loaded, setLoaded] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [stRes, aiRes] = await Promise.all([fetch("/api/admin/settings"), fetch("/api/ai/status", { cache: "no-store" })]);
        if (cancelled) return;
        if (stRes.ok) {
          const stData = await stRes.json();
          if (stData.settingsMap && !cancelled) {
            if (stData.settingsMap.default_language) setAdminDefaultLang(stData.settingsMap.default_language);
            setAdminEnabledLangs(parseEnabledLanguages(stData.settingsMap.enabled_languages));
            if (stData.settingsMap.organization_name) setAdminOrgName(stData.settingsMap.organization_name);
            setAdminCurrency(parseCurrency(stData.settingsMap[CURRENCY_KEY]));
            if (stData.settingsMap.default_plan_period) setAdminDefaultPeriod(stData.settingsMap.default_plan_period);
            if (stData.settingsMap.notify_due_soon_days) setAdminDueSoonDays(stData.settingsMap.notify_due_soon_days);
            if (stData.settingsMap.notify_checkin_days) setAdminCheckInDays(stData.settingsMap.notify_checkin_days);
            if (stData.settingsMap.digest_hour) setAdminDigestHour(stData.settingsMap.digest_hour);
            setAdminTalentPools(stData.settingsMap.feature_talent_pools === "true");
            setAdminSuccession(stData.settingsMap.feature_succession === "true");
            setAdminAi(stData.settingsMap.ai_enabled === "true");
            setAdminOneToOne(stData.settingsMap.feature_one_to_one === "true");
            setAdminRecognitions(stData.settingsMap.feature_recognitions === "true");
          }
        }
        if (aiRes.ok) {
          const status = await aiRes.json();
          if (status && !cancelled) setAiStatus(status);
        }
      } catch (e) {
        console.error("Failed to load the settings:", e);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      // One request: the default language is checked against the selectable ones sent with it.
      const updates = [
        { key: "default_language", value: adminDefaultLang },
        { key: "enabled_languages", value: serializeEnabledLanguages(adminEnabledLangs as LanguageCode[]), description: "Languages people can choose (codes separated by commas)" },
        { key: "organization_name", value: adminOrgName.trim() },
        { key: "default_plan_period", value: adminDefaultPeriod },
        { key: CURRENCY_KEY, value: adminCurrency },
        { key: "notify_due_soon_days", value: adminDueSoonDays },
        { key: "notify_checkin_days", value: adminCheckInDays },
        { key: "digest_hour", value: adminDigestHour },
        { key: "feature_talent_pools", value: String(adminTalentPools) },
        { key: "feature_succession", value: String(adminSuccession) },
        { key: "feature_one_to_one", value: String(adminOneToOne) },
        { key: "feature_recognitions", value: String(adminRecognitions) },
        { key: "ai_enabled", value: String(adminAi) },
      ];
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (${response.status})`);
      }

      await refreshSystemSettings();
      await refreshModules();
      notify(t.systemSettingsSaved, "success");
      onDataChanged();
    } catch (err: any) {
      notify(err?.message ? `${t.errSaveSettingsFailed}: ${err.message}` : t.errSaveSettingsFailed, "error");
    } finally {
      setIsSavingSettings(false);
    }
  };

  if (!loaded) {
    return <div data-testid="admin-settings-loading" className="py-16 text-center text-sm text-slate-400">{t.loadingDataBtn}</div>;
  }

  return (
  <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6 animate-in fade-in duration-200">
    <div>
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
          <Globe className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-lg font-bold text-slate-900">{t.systemDefaultLanguageTitle}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{t.systemDefaultLanguageDesc}</p>
        </div>
      </div>
    </div>

    <form onSubmit={handleSaveSystemSettings} className="space-y-6">
      {/* Language Selection Grid */}
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
          {t.systemDefaultLanguageTitle} · {t.languagesEnabledTitle}
        </label>

        <div data-testid="admin-language-cards" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {LANGUAGE_CODES.map((code) => {
            const item = LANGUAGE_INFO[code];
            const isSelected = adminDefaultLang === code;
            const isEnabled = adminEnabledLangs.includes(code);
            return (
              <div
                key={code}
                data-testid={`admin-language-${code}`}
                onClick={() => {
                  // the default language is always selectable
                  setAdminDefaultLang(code);
                  setAdminEnabledLangs((list) => (list.includes(code) ? list : [...list, code]));
                }}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? "border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/10 shadow-sm ring-2 ring-indigo-500/20"
                    : isEnabled
                      ? "border-slate-200 hover:border-indigo-300 dark:hover:border-indigo-400/30 bg-slate-50 hover:bg-white"
                      : "border-dashed border-slate-300 bg-slate-50/50 opacity-70 hover:opacity-100"
                }`}
              >
                <div className="flex items-start justify-between">
                  <span className="text-2xl">{item.flag}</span>
                  {isSelected && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-600 text-white">
                      {t.languageDefaultBadge}
                    </span>
                  )}
                </div>
                <div className="mt-3">
                  <span className="font-bold text-slate-900 text-sm block">{item.label}</span>
                  <span className="text-[11px] text-slate-500 font-medium">{item.english}</span>
                </div>
                <label
                  className="mt-3 flex items-center gap-2 text-[11px] font-semibold text-slate-700"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    data-testid={`admin-language-enabled-${code}`}
                    checked={isEnabled}
                    disabled={isSelected}
                    onChange={(e) =>
                      setAdminEnabledLangs((list) => (e.target.checked ? [...list, code] : list.filter((c) => c !== code)))
                    }
                    className="size-4 rounded border-slate-300 accent-indigo-600"
                  />
                  {t.languageSelectable}
                </label>
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-slate-500 mt-2">{t.languagesEnabledHint}</p>
        {adminEnabledLangs.length === 1 && (
          <p data-testid="admin-language-one-hint" className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
            {t.languagesOnlyOneHint}
          </p>
        )}
        <p className="text-[11px] text-slate-500 mt-2">
          {t.settingsUserLanguageNote}
        </p>
      </div>

      {/* General Organization Settings */}
      <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1.5">
            {t.settingsOrgNameLabel}
          </label>
          <input
            type="text"
            required
            value={adminOrgName}
            onChange={(e) => setAdminOrgName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1.5">
            {t.settingsPeriodLabel}
          </label>
          <input
            type="text"
            required
            value={adminDefaultPeriod}
            onChange={(e) => setAdminDefaultPeriod(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block font-semibold text-slate-700 mb-1.5" htmlFor="admin-currency">
            {t.settingsCurrencyLabel}
          </label>
          <select
            id="admin-currency"
            data-testid="admin-currency"
            value={adminCurrency}
            onChange={(e) => setAdminCurrency(e.target.value as CurrencyCode)}
            className="w-full sm:w-64 px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium bg-white"
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code} ({currencySymbol(code, locale)})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500 mt-1.5">{t.settingsCurrencyHint}</p>
        </div>
      </div>

      {/* Notifications */}
      <div className="pt-4 border-t border-slate-100 space-y-3 text-xs">
        <div>
          <h4 className="font-bold text-slate-900 text-sm">{t.notifSettingsTitle}</h4>
          <p className="text-slate-500 mt-0.5">{t.notifSettingsHint}</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5" htmlFor="admin-due-soon-days">
              {t.notifDueSoonDays}
            </label>
            <input
              id="admin-due-soon-days"
              data-testid="admin-due-soon-days"
              type="number"
              min={1}
              max={60}
              step={1}
              required
              value={adminDueSoonDays}
              onChange={(e) => setAdminDueSoonDays(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5" htmlFor="admin-checkin-days">
              {t.notifCheckInDays}
            </label>
            <input
              id="admin-checkin-days"
              data-testid="admin-checkin-days"
              type="number"
              min={7}
              max={90}
              step={1}
              required
              value={adminCheckInDays}
              onChange={(e) => setAdminCheckInDays(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5" htmlFor="admin-digest-hour">
              {t.notifDigestHour}
            </label>
            <input
              id="admin-digest-hour"
              data-testid="admin-digest-hour"
              type="number"
              min={0}
              max={23}
              step={1}
              required
              value={adminDigestHour}
              onChange={(e) => setAdminDigestHour(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
            />
            <p className="text-slate-500 mt-1">{t.notifDigestHourHint}</p>
          </div>
        </div>
      </div>

      {/* Talent management: optional parts */}
      <div className="pt-4 border-t border-slate-100 space-y-3 text-xs">
        <div>
          <h4 className="font-bold text-slate-900 text-sm">{t.talentFeaturesTitle}</h4>
          <p className="text-slate-500 mt-0.5">{t.talentFeaturesDesc}</p>
        </div>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            data-testid="admin-feature-pools"
            checked={adminTalentPools}
            onChange={(e) => setAdminTalentPools(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            <span className="block font-semibold text-slate-700">{t.talentFeaturePools}</span>
            <span className="text-slate-500">{t.talentFeaturePoolsDesc}</span>
          </span>
        </label>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            data-testid="admin-feature-succession"
            checked={adminSuccession}
            onChange={(e) => setAdminSuccession(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            <span className="block font-semibold text-slate-700">{t.talentFeatureSucc}</span>
            <span className="text-slate-500">{t.talentFeatureSuccDesc}</span>
          </span>
        </label>
      </div>

      {/* Optional sections: 1:1 meetings and recognitions */}
      <div className="pt-4 border-t border-slate-100 space-y-3 text-xs" data-testid="admin-modules-section">
        <div>
          <h4 className="font-bold text-slate-900 text-sm">{t.modulesTitle}</h4>
          <p className="text-slate-500 mt-0.5">{t.modulesDesc}</p>
        </div>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            data-testid="admin-module-one-to-one"
            checked={adminOneToOne}
            onChange={(e) => setAdminOneToOne(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            <span className="block font-semibold text-slate-700">{t.oneToOneTitle}</span>
            <span className="text-slate-500">{t.moduleOneToOneDesc}</span>
          </span>
        </label>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            data-testid="admin-module-recognitions"
            checked={adminRecognitions}
            onChange={(e) => setAdminRecognitions(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            <span className="block font-semibold text-slate-700">{t.recognitionsTitle}</span>
            <span className="text-slate-500">{t.moduleRecognitionsDesc}</span>
          </span>
        </label>
      </div>

      {/* AI summaries: off until an administrator switches them on */}
      <div className="pt-4 border-t border-slate-100 space-y-3 text-xs" data-testid="admin-ai-section">
        <div>
          <h4 className="font-bold text-slate-900 text-sm">{t.aiAdminTitle}</h4>
          <p className="text-slate-500 mt-0.5">{t.aiAdminDesc}</p>
        </div>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            data-testid="admin-ai-enabled"
            checked={adminAi}
            onChange={(e) => setAdminAi(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            <span className="block font-semibold text-slate-700">{t.aiAdminEnable}</span>
            <span className="text-slate-500">{t.aiAdminEnableDesc}</span>
          </span>
        </label>
        <p className="text-slate-600" data-testid="admin-ai-status">
          <span className="font-semibold">{t.aiAdminProvider}:</span>{" "}
          {aiStatus?.configured ? `${aiStatus.provider}${aiStatus.model ? ` (${aiStatus.model})` : ""}` : t.aiAdminNotConfigured}
        </p>
        {!aiStatus?.configured && <p className="text-slate-500">{t.aiAdminConfigHint}</p>}
      </div>

      <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
        <span className="text-xs text-slate-500" data-testid="admin-settings-effect-note">
          {t.settingsEffectNote}
        </span>
        <button
          type="submit"
          data-testid="admin-settings-save"
          disabled={isSavingSettings}
          className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{isSavingSettings ? t.settingsSaving : t.saveSystemSettings}</span>
        </button>
      </div>
    </form>
  </div>
  );
}
