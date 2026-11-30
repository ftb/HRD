"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { Employee, SupportedLocale, RoleType } from "@/types";
import { translations, TranslationDictionary } from "@/lib/i18n";

interface AppContextType {
  user: Employee | null;
  role: RoleType;
  locale: SupportedLocale;
  systemDefaultLanguage: SupportedLocale;
  t: TranslationDictionary;
  setLocale: (locale: SupportedLocale) => void;
  setUser: (user: Employee | null) => void;
  setRole: (role: RoleType) => void;
  login: (email: string, password?: string) => Promise<{ success: boolean; error?: string; user?: Employee }>;
  logout: () => void;
  quickLoginAsPersona: (roleOrEmail: string) => Promise<boolean>;
  updateUserLanguage: (newLocale: SupportedLocale) => Promise<void>;
  updateUserProfile: (updates: Partial<Employee> & { password?: string }) => Promise<{ success: boolean; error?: string }>;
  refreshSystemSettings: () => Promise<void>;
  isLoadingAuth: boolean;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Employee | null>(null);
  const [role, setRole] = useState<RoleType>("hr_director");
  const [locale, setLocaleState] = useState<SupportedLocale>("en");
  const [systemDefaultLanguage, setSystemDefaultLanguage] = useState<SupportedLocale>("en");
  const [isLoadingAuth, setIsLoadingAuth] = useState<boolean>(true);

  // Fetch system default language from admin settings
  const refreshSystemSettings = async () => {
    try {
      const res = await fetch("/api/admin/settings");
      if (res.ok) {
        const data = await res.json();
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

        const storedUserJson = localStorage.getItem("talentforge_user");
        if (storedUserJson) {
          const parsedUser = JSON.parse(storedUserJson);
          setUser(parsedUser);
          if (parsedUser.role) {
            setRole(parsedUser.role);
          }
          if (parsedUser.preferredLanguage && ["en", "es", "fr", "de", "it"].includes(parsedUser.preferredLanguage)) {
            setLocaleState(parsedUser.preferredLanguage as SupportedLocale);
          }
        } else {
          // Default demo initial state: Sophia Thorne (Administrator)
          const defaultUser: Employee = {
            id: 10,
            name: "Sophia Thorne",
            email: "admin@company.internal",
            role: "administrator",
            preferredLanguage: "en",
            title: "Enterprise System Administrator",
            level: "Director",
            departmentId: 3,
            departmentName: "People & Talent (HR)",
            departmentCode: "HR",
            avatarUrl: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&h=256&q=80",
            status: "active",
          };
          setUser(defaultUser);
          setRole("administrator");
        }
      } catch (e) {
        console.error("Failed to load stored auth state:", e);
      } finally {
        setIsLoadingAuth(false);
      }
    };

    initAuth();
  }, []);

  const setLocale = (newLocale: SupportedLocale) => {
    setLocaleState(newLocale);
    try {
      localStorage.setItem("talentforge_locale", newLocale);
    } catch (e) {
      console.error("Failed to persist locale:", e);
    }
  };

  const updateUserLanguage = async (newLocale: SupportedLocale) => {
    setLocale(newLocale);
    if (user?.id) {
      try {
        const updatedUser = { ...user, preferredLanguage: newLocale };
        setUser(updatedUser);
        localStorage.setItem("talentforge_user", JSON.stringify(updatedUser));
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
      return { success: false, error: "No active user logged in" };
    }

    try {
      const res = await fetch(`/api/employees/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });

      if (!res.ok) {
        const data = await res.json();
        return { success: false, error: data.error || "Failed to update profile" };
      }

      const updatedSafeUser = await res.json();
      const mergedUser = { ...user, ...updatedSafeUser };
      setUser(mergedUser);
      localStorage.setItem("talentforge_user", JSON.stringify(mergedUser));

      if (updates.preferredLanguage && ["en", "es", "fr", "de", "it"].includes(updates.preferredLanguage)) {
        setLocale(updates.preferredLanguage as SupportedLocale);
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Network error" };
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
        return { success: false, error: data.error || "Login failed" };
      }

      const loggedUser = data.user;
      setUser(loggedUser);
      setRole((loggedUser.role as RoleType) || "employee");

      if (loggedUser.preferredLanguage && ["en", "es", "fr", "de", "it"].includes(loggedUser.preferredLanguage)) {
        setLocale(loggedUser.preferredLanguage as SupportedLocale);
      }

      localStorage.setItem("talentforge_user", JSON.stringify(loggedUser));
      return { success: true, user: loggedUser };
    } catch (err: any) {
      return { success: false, error: err.message || "Network error" };
    }
  };

  const logout = () => {
    setUser(null);
    setRole("employee");
    try {
      localStorage.removeItem("talentforge_user");
    } catch (e) {}
  };

  const quickLoginAsPersona = async (email: string) => {
    const res = await login(email, "password123");
    return res.success;
  };

  const t = translations[locale] || translations.en;

  return (
    <AppContext.Provider
      value={{
        user,
        role,
        locale,
        systemDefaultLanguage,
        t,
        setLocale,
        setUser,
        setRole,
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

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
}
