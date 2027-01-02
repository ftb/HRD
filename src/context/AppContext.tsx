"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Employee, SupportedLocale, RoleType } from "@/types";
import { translations, TranslationDictionary } from "@/lib/i18n";
import { DEMO_MODE } from "@/lib/demo";
import { Theme, parseTheme, themeCookie } from "@/lib/theme";
import { LANGUAGE_CODES, effectiveLanguage, parseEnabledLanguages } from "@/lib/languages";
import type { Modules } from "@/lib/modules";
import { CurrencyCode, DEFAULT_CURRENCY, currencySymbol, formatMoney as formatAmount, parseCurrency, withCurrency } from "@/lib/money";

/**
 * What every screen gets from `useApp()`: who is signed in, language and theme, the optional modules, and the actions that
 * change them. The role always comes from the signed-in user; the server checks it again on every request.
 */
interface AppContextType {
  /** The signed-in person, or null (not signed in, or still loading: see `isLoadingAuth`). */
  user: Employee | null;
  /** Role of the signed-in person; "employee" while nobody is signed in. */
  role: RoleType;
  /**
   * Language on screen: the person's choice while the administrator still allows it, otherwise the site default.
   */
  locale: SupportedLocale;
  /** Default language of the site, set by an administrator. */
  systemDefaultLanguage: SupportedLocale;
  /** Languages the administrator made selectable (always includes the default language). */
  enabledLanguages: SupportedLocale[];
  /** Company name set by administrators (Administration > Settings); empty until loaded. */
  organizationName: string;
  /** Currency of costs and budgets, set by administrators (USD until loaded). */
  currency: CurrencyCode;
  /** An amount in the currency of the organization, written as the language on screen does ("$1,500", "1.500 €"). */
  formatMoney: (amount: number) => string;
  /** Fills the {currency} placeholder of a field label with the symbol of the currency: "Cost ({currency})" becomes "Cost (€)". */
  currencyLabel: (label: string) => string;
  /** The texts of the interface in `locale`. */
  t: TranslationDictionary;
  /** Color theme chosen by the user (cookie); the same for every role. */
  theme: Theme;
  setTheme: (theme: Theme) => void;
  setLocale: (locale: SupportedLocale) => void;
  setUser: (user: Employee | null) => void;
  /**
   * Signs in through /api/auth/login (password sign-in). Resolves with the person on success, or the error message.
   */
  login: (email: string, password?: string) => Promise<{ success: boolean; error?: string; user?: Employee }>;
  /**
   * Signs out. With single sign-on and sign-out at the identity provider, the browser is then sent to the provider.
   */
  logout: () => void;
  /**
   * Demo mode only: signs in as one of the seeded accounts without typing the password. False outside demo mode.
   */
  quickLoginAsPersona: (roleOrEmail: string) => Promise<boolean>;
  /** Sets the language on screen and saves it as the person's preferred language. */
  updateUserLanguage: (newLocale: SupportedLocale) => Promise<void>;
  /**
   * Saves changes to the signed-in person's own profile (PATCH /api/employees/:id) and merges the answer into `user`.
   */
  updateUserProfile: (updates: Partial<Employee> & { password?: string }) => Promise<{ success: boolean; error?: string }>;
  /**
   * Reads the organization name, the default language and the enabled languages again (after an administrator changes them).
   */
  refreshSystemSettings: () => Promise<void>;
  /** Optional modules (1:1 meetings, recognitions) an administrator switched on; both off until loaded. */
  modules: Modules;
  /** True once the modules are known for the signed-in person (before that a module page must not say "not enabled"). */
  modulesLoaded: boolean;
  refreshModules: () => Promise<void>;
  /** True until the first check of the server session has finished; pages wait for it before redirecting. */
  isLoadingAuth: boolean;
}

/** The React context behind `useApp`; undefined outside an AppProvider. */
const AppContext = createContext<AppContextType | undefined>(undefined);

/**
 * Provides the app state to every page (see AppContextType). On mount it reads the site settings and the server session
 * (/api/auth/me, the only source of identity and role). It also sends people with a temporary password to /change-password,
 * and while someone is signed in it checks the session once a minute (and when the tab becomes visible) so that a revoked
 * session redirects to /login. `initialTheme` is the theme read from the cookie on the server, to render the right one first.
 */
export function AppProvider({ children, initialTheme = "system" }: { children: React.ReactNode; initialTheme?: Theme }) {
  const [theme, setThemeState] = useState<Theme>(parseTheme(initialTheme));
  const [user, setUser] = useState<Employee | null>(null);
  const [chosenLocale, setLocaleState] = useState<SupportedLocale>("en");
  const [systemDefaultLanguage, setSystemDefaultLanguage] = useState<SupportedLocale>("en");
  const [enabledLanguages, setEnabledLanguages] = useState<SupportedLocale[]>([...LANGUAGE_CODES]);
  // What the person sees: their choice while it is selectable, otherwise the default language of the site.
  const locale = effectiveLanguage(chosenLocale, enabledLanguages, systemDefaultLanguage);
  // The role always comes from the signed-in user (the server re-checks it on every request).
  const role: RoleType = (user?.role as RoleType) || "employee";
  const [organizationName, setOrganizationName] = useState<string>("");
  const [currency, setCurrency] = useState<CurrencyCode>(DEFAULT_CURRENCY);
  const [isLoadingAuth, setIsLoadingAuth] = useState<boolean>(true);
  // Which modules are on, kept with the person they were read for: another (or no) person starts from "off, not loaded".
  const [moduleState, setModuleState] = useState<{ userId: number; modules: Modules } | null>(null);
  const signedInId = user?.id ?? null;
  const modulesLoaded = signedInId !== null && moduleState?.userId === signedInId;
  const modules: Modules = modulesLoaded ? moduleState!.modules : { oneToOne: false, recognitions: false };

  const readModules = async (): Promise<Modules | null> => {
    try {
      const res = await fetch("/api/modules", { cache: "no-store" });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };
  // Known even when the request failed: a page must not wait for ever, and "off" is the safe answer.
  const keepModules = (userId: number, read: Modules | null) =>
    setModuleState((old) => ({ userId, modules: read ?? (old?.userId === userId ? old.modules : { oneToOne: false, recognitions: false }) }));
  const refreshModules = async () => {
    if (signedInId !== null) keepModules(signedInId, await readModules());
  };
  useEffect(() => {
    if (signedInId === null) return;
    let current = true;
    readModules().then((read) => current && keepModules(signedInId, read));
    return () => {
      current = false;
    };
  }, [signedInId]);

  // Fetch system default language from admin settings
  const refreshSystemSettings = async () => {
    try {
      const res = await fetch("/api/admin/settings");
      if (res.ok) {
        const data = await res.json();
        setOrganizationName((data.settingsMap?.organization_name || "").trim());
        setCurrency(parseCurrency(data.settingsMap?.currency));
        setEnabledLanguages(parseEnabledLanguages(Array.isArray(data.enabledLanguages) ? data.enabledLanguages.join(",") : undefined));
        if (data.defaultLanguage && ["en", "es", "fr", "de", "it"].includes(data.defaultLanguage)) {
          setSystemDefaultLanguage(data.defaultLanguage as SupportedLocale);
          // If no personal preference is stored yet, fall back to system default language
          const storedLocale = localStorage.getItem("talentforge_locale");
          if (!storedLocale) {
            setLocaleState(data.defaultLanguage as SupportedLocale);
          }
        }
      }
    } catch (e) {
      console.error("Failed to load system settings:", e);
    }
  };

  // Load persisted user & locale from localStorage on mount
  useEffect(() => {
    const initAuth = async () => {
      try {
        await refreshSystemSettings();

        const storedLocale = localStorage.getItem("talentforge_locale") as SupportedLocale;
        if (storedLocale && ["en", "es", "fr", "de", "it"].includes(storedLocale)) {
          setLocaleState(storedLocale);
        }

        // The signed server session is the only source of identity and role.
        const meRes = await fetch("/api/auth/me");
        if (meRes.ok) {
          const { user: sessionUser } = await meRes.json();
          setUser(sessionUser);
          if (sessionUser.preferredLanguage && ["en", "es", "fr", "de", "it"].includes(sessionUser.preferredLanguage)) {
            setLocaleState(sessionUser.preferredLanguage as SupportedLocale);
          }
        } else {
          setUser(null);
        }
        try {
          localStorage.removeItem("talentforge_user"); // legacy, no longer trusted
        } catch {}
      } catch (e) {
        console.error("Failed to load stored auth state:", e);
      } finally {
        setIsLoadingAuth(false);
      }
    };

    initAuth();
  }, []);

  const setLocale = (newLocale: SupportedLocale) => {
    if (!enabledLanguages.includes(newLocale)) return; // a language the administrator switched off cannot be chosen
    setLocaleState(newLocale);
    try {
      localStorage.setItem("talentforge_locale", newLocale);
    } catch (e) {
      console.error("Failed to persist locale:", e);
    }
  };

  const setTheme = (next: Theme) => {
    setThemeState(next);
    try {
      document.cookie = themeCookie(next, window.location.protocol === "https:");
    } catch (e) {
      console.error("Failed to persist theme:", e);
    }
  };

  const updateUserLanguage = async (newLocale: SupportedLocale) => {
    setLocale(newLocale);
    if (user?.id) {
      try {
        const updatedUser = { ...user, preferredLanguage: newLocale };
        setUser(updatedUser);
        await fetch(`/api/employees/${user.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ preferredLanguage: newLocale }),
        });
      } catch (e) {
        console.error("Failed to sync preferred language to server:", e);
      }
    }
  };

  const updateUserProfile = async (updates: Partial<Employee> & { password?: string }) => {
    if (!user?.id) {
      return { success: false, error: t.errNoActiveUser };
    }

    try {
      const res = await fetch(`/api/employees/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });

      if (!res.ok) {
        const data = await res.json();
        return { success: false, error: data.error || t.errUpdateProfile };
      }

      const updatedSafeUser = await res.json();
      const mergedUser = { ...user, ...updatedSafeUser };
      setUser(mergedUser);

      if (updates.preferredLanguage && ["en", "es", "fr", "de", "it"].includes(updates.preferredLanguage)) {
        setLocale(updates.preferredLanguage as SupportedLocale);
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || t.errNetwork };
    }
  };

  const login = async (email: string, password?: string) => {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || t.errLoginFailed };
      }

      const loggedUser = data.user;
      setUser(loggedUser);

      if (loggedUser.preferredLanguage && ["en", "es", "fr", "de", "it"].includes(loggedUser.preferredLanguage)) {
        setLocale(loggedUser.preferredLanguage as SupportedLocale);
      }

      return { success: true, user: loggedUser };
    } catch (err: any) {
      return { success: false, error: err.message || t.errNetwork };
    }
  };

  const logout = () => {
    setUser(null);
    fetch("/api/auth/logout", { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      // Single sign-on with sign-out at the identity provider: the server gives the address to go to.
      .then((d) => {
        if (d?.redirect && typeof d.redirect === "string") window.location.assign(d.redirect);
      })
      .catch(() => {});
  };

  const quickLoginAsPersona = async (email: string) => {
    if (!DEMO_MODE) return false;
    const demo = await fetch("/api/demo")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!demo?.password) return false;
    const res = await login(email, demo.password);
    return res.success;
  };

  // Someone who signed in with a temporary password can do nothing else until they choose their own.
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (isLoadingAuth) return;
    if (user?.mustChangePassword && pathname !== "/change-password") router.replace("/change-password");
    else if (!user?.mustChangePassword && pathname === "/change-password") router.replace(user ? "/" : "/login");
  }, [isLoadingAuth, user, pathname, router]);

  // A session ended from elsewhere (revoked, password changed) is refused by the server at once. This check
  // makes the open page notice it too: once a minute while the tab is visible, and when it comes back into view.
  // (With thousands of people signed in, a shorter period is real load on the database; the server itself refuses
  // a revoked session on every request, so this only decides how soon an idle page redirects.)
  const signedIn = !!user;
  useEffect(() => {
    if (!signedIn) return;
    const check = async () => {
      try {
        const res = await fetch("/api/auth/me");
        if (res.status === 401) {
          setUser(null);
          router.replace("/login");
        }
      } catch {
        /* offline: try again later */
      }
    };
    const timer = window.setInterval(() => document.visibilityState === "visible" && check(), 60_000);
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [signedIn, router]);

  const t = translations[locale] || translations.en;
  const formatMoney = (amount: number) => formatAmount(amount, currency, locale);
  const currencyLabel = (label: string) => withCurrency(label, currencySymbol(currency, locale));

  return (
    <AppContext.Provider
      value={{
        user,
        role,
        locale,
        systemDefaultLanguage,
        enabledLanguages,
        organizationName,
        currency,
        formatMoney,
        currencyLabel,
        modules,
        modulesLoaded,
        refreshModules,
        t,
        theme,
        setTheme,
        setLocale,
        setUser,
        login,
        logout,
        quickLoginAsPersona,
        updateUserLanguage,
        updateUserProfile,
        refreshSystemSettings,
        isLoadingAuth,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

/** The app state: `const { user, t, role } = useApp()`. Throws when used outside an AppProvider. */
export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
}
