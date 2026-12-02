"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { RoleType, SupportedLocale } from "@/types";
import {
  Compass,
  PlusCircle,
  BarChart3,
  Layers,
  BookOpen,
  Users,
  UserCheck,
  Globe,
  LogOut,
  LogIn,
  ChevronDown,
  Settings,
} from "lucide-react";

export type RoleView = RoleType;

interface NavbarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  onOpenCreatePlan: () => void;
  totalPlansCount?: number;
}

export function Navbar({
  currentTab,
  onSelectTab,
  onOpenCreatePlan,
  totalPlansCount = 0,
}: NavbarProps) {
  const router = useRouter();
  const { user, role, locale, t, logout, organizationName } = useApp();
  const isPrivileged = role === "administrator" || role === "hr_director";
  const [isUserMenuOpen, setIsUserMenuOpen] = useState<boolean>(false);

  const flagMap: Record<SupportedLocale, string> = {
    en: "🇺🇸",
    es: "🇪🇸",
    fr: "🇫🇷",
    de: "🇩🇪",
    it: "🇮🇹",
  };

  const handleLogout = () => {
    logout();
    setIsUserMenuOpen(false);
    router.push("/login");
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Brand */}
          <div className="flex items-center gap-3">
            <Link
              href="/"
              data-testid="nav-brand"
              onClick={() => onSelectTab("plans")}
              className="flex items-center gap-3 group"
            >
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-700 to-purple-600 flex items-center justify-center text-white shadow-md shadow-indigo-100 group-hover:scale-105 transition-transform">
                <Compass className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 text-lg tracking-tight group-hover:text-indigo-600 transition-colors">
                    {organizationName || t.appName}
                  </span>
                  <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/60">
                    {t.portalBadge}
                  </span>
                </div>
                <p className="text-xs text-slate-500 hidden md:block">{t.appSubtitle}</p>
              </div>
            </Link>
          </div>

          {/* Development Plans: visible to everyone, so it lives in the header row */}
          <div className="flex-1 flex justify-start ml-3 sm:ml-6">
            <button
              type="button"
              data-testid="nav-plans"
              onClick={() => onSelectTab("plans")}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg whitespace-nowrap text-sm font-medium transition-colors cursor-pointer ${
                currentTab === "plans"
                  ? "bg-indigo-50 text-indigo-700 font-bold"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <Compass className="w-4 h-4" />
              <span>{t.plansTab}</span>
              {totalPlansCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-xs bg-indigo-100 text-indigo-700 font-bold">
                  {totalPlansCount}
                </span>
              )}
            </button>
          </div>

          {/* Right Controls: user menu + CTA */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* User Session Dropdown */}
            {user ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                  className="flex items-center gap-2 p-1.5 sm:px-3 sm:py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition text-xs font-medium text-slate-800 cursor-pointer"
                >
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.name}
                      className="w-7 h-7 rounded-full object-cover border border-indigo-200"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center text-xs">
                      {user.name.charAt(0)}
                    </div>
                  )}
                  <div className="text-left hidden sm:block">
                    <span className="font-bold text-slate-900 block leading-tight truncate max-w-[110px]">
                      {user.name}
                    </span>
                    <span className="text-[10px] text-indigo-600 block leading-tight">
                      {role === "administrator"
                        ? t.administratorRole
                        : role === "hr_director"
                        ? t.hrDirectorRole
                        : role === "manager"
                        ? t.managerRole
                        : t.employeeRole}
                    </span>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {/* Dropdown Menu */}
                {isUserMenuOpen && (
                  <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 py-2 z-50 animate-in fade-in-50 duration-150 text-xs">
                    <div className="px-4 py-3 border-b border-slate-100">
                      <p className="text-[11px] text-slate-400">{t.loggedInAs}</p>
                      <p className="font-bold text-slate-900 text-sm truncate">{user.name}</p>
                      <p className="text-slate-500 truncate">{user.email}</p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700">
                          {user.title}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
                          {flagMap[locale]} {locale.toUpperCase()}
                        </span>
                      </div>
                    </div>

                    <div className="py-1">
                      {/* Direct Link to Profile & Language Selection */}
                      <Link
                        href="/profile"
                        onClick={() => setIsUserMenuOpen(false)}
                        className="flex items-center justify-between px-4 py-2.5 text-slate-700 hover:bg-slate-50 font-semibold transition"
                      >
                        <div className="flex items-center gap-2">
                          <Globe className="w-4 h-4 text-indigo-600" />
                          <span>{t.profileTitle}</span>
                        </div>
                        <span className="text-[10px] uppercase font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">
                          {locale}
                        </span>
                      </Link>

                      {(role === "administrator" || role === "hr_director") && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            onSelectTab("admin");
                          }}
                          className="w-full flex items-center gap-2 px-4 py-2.5 text-slate-700 hover:bg-slate-50 font-medium transition text-left cursor-pointer"
                        >
                          <Settings className="w-4 h-4 text-purple-600" />
                          <span>{t.adminTab}</span>
                        </button>
                      )}

                      <Link
                        href="/login"
                        onClick={() => setIsUserMenuOpen(false)}
                        className="flex items-center gap-2 px-4 py-2.5 text-slate-700 hover:bg-slate-50 font-medium transition"
                      >
                        <UserCheck className="w-4 h-4 text-indigo-600" />
                        <span>{t.switchAccount} / {t.quickLoginHeading}</span>
                      </Link>

                      <div className="border-t border-slate-100 my-1" />

                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2 px-4 py-2.5 text-rose-600 hover:bg-rose-50 font-semibold transition text-left cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>{t.signOut}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <Link
                href="/login"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition"
              >
                <LogIn className="w-3.5 h-3.5 text-indigo-600" />
                <span>{t.signInBtn}</span>
              </Link>
            )}

            {/* Create Plan CTA - Only visible to Administrator and HR Director */}
            {(role === "administrator" || role === "hr_director") && (
              <button
                type="button"
                onClick={onOpenCreatePlan}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs hover:shadow transition active:scale-95 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{t.newPlanBtn}</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs: only for administrators and HR, the roles that can use these sections */}
        {isPrivileged && (
        <div className="flex space-x-1 sm:space-x-4 overflow-x-auto border-t border-slate-100 py-2 no-scrollbar text-sm font-medium">
          <button
            type="button"
            data-testid="nav-tab-analytics"
            onClick={() => onSelectTab("analytics")}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
              currentTab === "analytics"
                ? "bg-indigo-50 text-indigo-700 font-bold"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>{t.analyticsTab}</span>
          </button>

          <button
            type="button"
            data-testid="nav-tab-competencies"
            onClick={() => onSelectTab("competencies")}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
              currentTab === "competencies"
                ? "bg-indigo-50 text-indigo-700 font-bold"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>{t.competenciesTab}</span>
          </button>

          <button
            type="button"
            data-testid="nav-tab-catalog"
            onClick={() => onSelectTab("catalog")}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
              currentTab === "catalog"
                ? "bg-indigo-50 text-indigo-700 font-bold"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>{t.catalogTab}</span>
          </button>

          <button
            type="button"
            data-testid="nav-tab-employees"
            onClick={() => onSelectTab("employees")}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
              currentTab === "employees"
                ? "bg-indigo-50 text-indigo-700 font-bold"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>{t.employeesTab}</span>
          </button>

          {isPrivileged && (
            <button
              type="button"
              data-testid="nav-tab-admin"
              onClick={() => onSelectTab("admin")}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                currentTab === "admin"
                  ? "bg-purple-50 text-purple-700 font-bold border border-purple-200/80"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <Settings className="w-4 h-4 text-purple-600" />
              <span>{t.adminTab}</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-purple-100 text-purple-700">
                {role === "administrator" ? "Admin" : "HR"}
              </span>
            </button>
          )}
        </div>
        )}
      </div>
    </header>
  );
}
