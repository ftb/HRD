"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { SupportedLocale } from "@/types";
import { DEMO_MODE } from "@/lib/demo";
import ThemeScope from "@/components/ThemeScope";
import BrandMark, { BrandLogo } from "@/components/shell/BrandMark";
import {
  ShieldCheck,
  UserCheck,
  User,
  Lock,
  Mail,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Globe,
  Award,
  Layers,
  Briefcase,
  Settings,
} from "lucide-react";

/**
 * Sign-in page: password form, single sign-on button when enabled (/api/auth/config) and, in demo mode only, the quick sign-in as one of the sample people. Shows the reason of a failed single sign-on (`?sso_error=`).
 */
export default function LoginPage() {
  const router = useRouter();
  const { user, login, quickLoginAsPersona, locale, setLocale, enabledLanguages, t, organizationName } = useApp();

  const [email, setEmail] = useState<string>(DEMO_MODE ? "alex.rivera@company.internal" : "");
  const [password, setPassword] = useState<string>("");
  const [demoPassword, setDemoPassword] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  // Single sign-on: whether to offer it, and whether the password form is the main way in or only for local administrators.
  const [sso, setSso] = useState<{ ssoEnabled: boolean; passwordPrimary: boolean } | null>(null);
  const [showPasswordForm, setShowPasswordForm] = useState<boolean>(false);

  useEffect(() => {
    fetch("/api/auth/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => setSso(c ? { ssoEnabled: !!c.ssoEnabled, passwordPrimary: !!c.passwordPrimary } : { ssoEnabled: false, passwordPrimary: true }))
      .catch(() => setSso({ ssoEnabled: false, passwordPrimary: true }))
      .finally(() => {
        // The identity provider sends the browser back here with the reason when a sign-in did not go through.
        const code = new URLSearchParams(window.location.search).get("sso_error");
        if (!code) return;
        setError(
          code === "deactivated"
            ? t.ssoErrDeactivated
            : ["no_account", "email_missing", "domain_not_allowed", "identity_conflict"].includes(code)
              ? t.ssoErrNoAccount
              : t.ssoErrGeneric
        );
      });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The demo password comes from the server (it answers only in demo mode), not from the client bundle.
  useEffect(() => {
    if (!DEMO_MODE) return;
    fetch("/api/demo")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.password) {
          setDemoPassword(d.password);
          setPassword((current) => current || d.password);
        }
      })
      .catch(() => undefined);
  }, []);

  const demoPersonas = [
    {
      roleName: t.administratorRole,
      name: "Sophia Thorne",
      title: "Enterprise System Administrator",
      department: "Global Operations & Security",
      email: "admin@company.internal",
      icon: Settings,
      color: "from-purple-600 to-gray-900",
      badgeColor: "bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-300",
      avatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&h=256&q=80",
      description: "Master administrative authority across career blueprints, target benchmark tiers, system defaults, and global access.",
    },
    {
      roleName: t.hrRole,
      name: "Elena Rostova",
      title: "Director of People & Talent",
      department: "People & Talent (HR)",
      email: "elena.rostova@company.internal",
      icon: ShieldCheck,
      color: "from-indigo-600 to-indigo-800",
      badgeColor: "bg-indigo-100 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-300",
      avatar: "https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=256&h=256&q=80",
      description: "Full oversight of organization IDPs, 70-20-10 analytics, competency matrix, and learning budget approvals.",
    },
    {
      roleName: t.managerRole,
      name: "Sarah Jenkins",
      title: "VP of Engineering",
      department: "Engineering & Tech",
      email: "sarah.jenkins@company.internal",
      icon: UserCheck,
      color: "from-amber-600 to-amber-800",
      badgeColor: "bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300",
      avatar: "https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&w=256&h=256&q=80",
      description: "Manages engineering direct reports, conducts 1-on-1 milestone reviews, and signs off on promotions.",
    },
    {
      roleName: t.employeeRole,
      name: "Alex Rivera",
      title: "Senior Fullstack Engineer",
      department: "Engineering & Tech",
      email: "alex.rivera@company.internal",
      icon: User,
      color: "from-emerald-600 to-emerald-800",
      badgeColor: "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300",
      avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&h=256&q=80",
      description: "Target: Staff Engineer / Technical Lead. 4 milestones (AWS certification, RFC, peer coaching).",
    },
    {
      roleName: t.employeeRole,
      name: "Priya Patel",
      title: "Product Manager",
      department: "Product & Design",
      email: "priya.patel@company.internal",
      icon: Award,
      color: "from-purple-600 to-purple-800",
      badgeColor: "bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-300",
      avatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&h=256&q=80",
      description: "Target: Senior Product Manager. Reforge Product Strategy Cohort and core onboarding redesign.",
    },
  ];

  const handleManualLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    try {
      setLoading(true);
      setError(null);
      const res = await login(email, password);
      if (res.success) {
        router.push("/");
      } else {
        setError(res.error || "Authentication failed");
      }
    } catch (err: any) {
      setError(err.message || "Failed to sign in");
    } finally {
      setLoading(false);
    }
  };

  const handleQuickPersona = async (personaEmail: string) => {
    try {
      setLoading(true);
      setError(null);
      const ok = await quickLoginAsPersona(personaEmail);
      if (ok) {
        router.push("/");
      } else {
        setError("Could not login as this persona.");
      }
    } finally {
      setLoading(false);
    }
  };

  const languageOptions: { code: SupportedLocale; label: string; flag: string }[] = [
    { code: "en", label: "English", flag: "🇺🇸" },
    { code: "es", label: "Español", flag: "🇪🇸" },
    { code: "fr", label: "Français", flag: "🇫🇷" },
    { code: "de", label: "Deutsch", flag: "🇩🇪" },
    { code: "it", label: "Italiano", flag: "🇮🇹" },
  ];

  return (
    <ThemeScope className="min-h-screen bg-gradient-to-br from-gray-900 via-indigo-950 to-gray-900 text-gray-100 flex flex-col justify-between p-4 sm:p-8">
      {/* Top Bar with Language Selector */}
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between pb-6 border-b border-indigo-900/60">
        <div className="flex items-center gap-3">
          <BrandMark className="size-10" />
          <div>
            <span className="font-black text-xl text-white tracking-tight">{organizationName || t.appName}</span>
            <span className="ml-2 text-xs text-indigo-300 hidden sm:inline">&bull; {t.portalBadge}</span>
          </div>
        </div>

        {/* Language selector: only the languages the administrator made selectable (nothing to choose with just one) */}
        {enabledLanguages.length > 1 && (
        <div data-testid="login-language" className="flex items-center gap-2 bg-indigo-950/80 border border-indigo-800/80 px-3 py-1.5 rounded-xl text-xs font-semibold">
          <Globe className="w-3.5 h-3.5 text-indigo-400" />
          <select
            value={locale}
            onChange={(e) => setLocale(e.target.value as SupportedLocale)}
            className="bg-transparent text-indigo-100 focus:outline-hidden cursor-pointer"
          >
            {languageOptions.filter((opt) => enabledLanguages.includes(opt.code)).map((opt) => (
              <option key={opt.code} value={opt.code} className="bg-gray-900 text-white">
                {opt.flag} {opt.label}
              </option>
            ))}
          </select>
        </div>
        )}
      </div>

      {/* Main Login Content */}
      <div className="max-w-6xl w-full mx-auto my-auto py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Direct Credentials Sign In Form */}
          <div className="lg:col-span-5 bg-white dark:bg-gray-800 text-slate-900 p-6 sm:p-8 rounded-3xl shadow-2xl border border-indigo-100 dark:border-indigo-400/30 space-y-6">
            <div>
              <div className="mb-4 flex justify-center">
                <BrandLogo className="h-28" />
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 mb-3 border border-indigo-200/60 dark:border-indigo-400/30">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Enterprise Authentication</span>
              </div>
              <h1 className="text-2xl font-black tracking-tight text-slate-900">{t.loginTitle}</h1>
              <p className="text-xs text-slate-500 mt-1">{t.loginSubtitle}</p>
            </div>

            {error && (
              <div data-testid="login-error" className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-400/30 text-rose-700 dark:text-rose-300 text-xs rounded-xl font-medium">
                {error}
              </div>
            )}

            {sso?.ssoEnabled && (
              <a
                href="/api/auth/sso/login"
                data-testid="sso-login"
                className="w-full py-3 rounded-xl bg-gray-900 hover:bg-gray-800 dark:bg-white/10 dark:hover:bg-white/20 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <svg viewBox="0 0 21 21" className="w-4 h-4" aria-hidden="true">
                  <rect x="1" y="1" width="9" height="9" fill="#f25022" />
                  <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
                  <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
                  <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
                </svg>
                <span>{t.ssoSignInBtn}</span>
              </a>
            )}

            {sso?.ssoEnabled && !sso.passwordPrimary && !showPasswordForm && (
              <div className="text-center">
                <button
                  type="button"
                  data-testid="sso-local-admin"
                  onClick={() => setShowPasswordForm(true)}
                  className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                >
                  {t.ssoLocalAdminToggle}
                </button>
              </div>
            )}

            {sso && (!sso.ssoEnabled || sso.passwordPrimary || showPasswordForm) && (
            <>
            <form onSubmit={handleManualLogin} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">{t.corporateEmail}</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="email"
                    required
                    placeholder="name@company.internal"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden font-medium text-xs"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-semibold text-slate-700">{t.passwordLabel}</label>
                  {DEMO_MODE && demoPassword && (
                    <span className="text-[11px] text-indigo-600 dark:text-indigo-400">
                      {t.demoPasswordHint} {demoPassword}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    data-testid="login-password"
                    type="password"
                    required
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden font-medium text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-600/30 transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <span>{loading ? t.signingIn : t.signInBtn}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="text-center -mt-2">
              <a href="/forgot-password" data-testid="forgot-link" className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer">
                {t.forgotPasswordLink}
              </a>
            </div>
            </>
            )}

            <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>Security Level: Enterprise SSO</span>
              <button
                type="button"
                onClick={() => router.push("/")}
                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
              >
                Browse Portal as Guest ➔
              </button>
            </div>
          </div>

          {/* Right Column: One-Click Instant Persona Cards (demo mode only) */}
          {DEMO_MODE && (
          <div className="lg:col-span-7 space-y-4">
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-400" />
                {t.quickLoginHeading}
              </h2>
              <p className="text-xs text-indigo-200">{t.quickLoginDesc}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {demoPersonas.map((persona, idx) => {
                const IconComponent = persona.icon;
                return (
                  <div
                    key={idx}
                    onClick={() => handleQuickPersona(persona.email)}
                    className="bg-white/10 backdrop-blur-md border border-white/15 hover:border-indigo-400/80 rounded-2xl p-4 transition-all duration-200 cursor-pointer hover:bg-white/15 dark:hover:bg-white/10 hover:shadow-xl group flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${persona.badgeColor}`}>
                          {persona.roleName}
                        </span>
                        <span className="text-[10px] text-indigo-300 font-medium">1-Click Login</span>
                      </div>

                      <div className="flex items-center gap-3 mb-2.5">
                        <img
                          src={persona.avatar}
                          alt={persona.name}
                          className="w-11 h-11 rounded-full object-cover border-2 border-indigo-300/40 dark:border-indigo-400/30"
                        />
                        <div>
                          <h3 className="font-bold text-sm text-white group-hover:text-amber-300 transition-colors">
                            {persona.name}
                          </h3>
                          <p className="text-[11px] text-indigo-200 truncate">{persona.title}</p>
                          <span className="text-[10px] text-slate-400 block">{persona.department}</span>
                        </div>
                      </div>

                      <p className="text-[11px] text-gray-300 leading-relaxed mb-3 line-clamp-2">
                        {persona.description}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs text-indigo-300 font-semibold group-hover:text-white">
                      <span>Sign in as {persona.name.split(" ")[0]}</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quick feature callouts */}
            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-indigo-900/50 text-xs">
              <div className="p-3 bg-indigo-950/40 rounded-xl border border-indigo-800/40 text-center">
                <span className="font-bold text-indigo-300 block">70-20-10</span>
                <span className="text-[11px] text-slate-400">Integrated learning logic</span>
              </div>
              <div className="p-3 bg-indigo-950/40 rounded-xl border border-indigo-800/40 text-center">
                <span className="font-bold text-indigo-300 block">Multilingual</span>
                <span className="text-[11px] text-slate-400">EN &bull; ES &bull; FR &bull; DE &bull; IT</span>
              </div>
              <div className="p-3 bg-indigo-950/40 rounded-xl border border-indigo-800/40 text-center">
                <span className="font-bold text-indigo-300 block">Full IDP</span>
                <span className="text-[11px] text-slate-400">Reviews & Competencies</span>
              </div>
            </div>
          </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="max-w-6xl w-full mx-auto text-center pt-6 border-t border-indigo-900/60 text-xs text-slate-400">
        &copy; {new Date().getFullYear()} {organizationName || "TalentForge"} Human Resources Development System &bull; Secure Enterprise Portal
      </div>
    </ThemeScope>
  );
}
