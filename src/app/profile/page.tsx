"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { SessionsPanel } from "@/components/SessionsPanel";
import { Navbar } from "@/components/Navbar";
import PageHeader from "@/components/PageHeader";
import ThemeScope from "@/components/ThemeScope";
import { usesThemedShell } from "@/lib/theme";
import {
  SupportedLocale,
  WorkExperienceItem,
  EducationItem,
  CertificationItem,
  SpokenLanguageItem,
} from "@/types";
import {
  Compass,
  ArrowLeft,
  User,
  Globe,
  Lock,
  Mail,
  Building,
  Briefcase,
  Award,
  CheckCircle2,
  Sparkles,
  Save,
  ShieldCheck,
  ChevronRight,
  ExternalLink,
  Plus,
  Trash2,
  Edit2,
  Phone,
  MapPin,
  Printer,
  GraduationCap,
  Languages,
  FileText,
  Calendar,
  BadgeCheck,
  X,
} from "lucide-react";

export default function UserProfilePage() {
  const router = useRouter();
  const {
    user,
    role,
    organizationName,
    locale,
    systemDefaultLanguage,
    t,
    updateUserLanguage,
    updateUserProfile,
  } = useApp();

  const [activeTab, setActiveTab] = useState<"cv" | "personal" | "language" | "security">("cv");
  const [viewCvDocumentMode, setViewCvDocumentMode] = useState<boolean>(false);

  // Profile basic info
  const [name, setName] = useState<string>(user?.name || "");
  const [title, setTitle] = useState<string>(user?.title || "");
  const [bio, setBio] = useState<string>(user?.bio || "");
  const [avatarUrl, setAvatarUrl] = useState<string>(user?.avatarUrl || "");
  const [phone, setPhone] = useState<string>(user?.phone || "");
  const [location, setLocation] = useState<string>(user?.location || "");
  const [linkedinUrl, setLinkedinUrl] = useState<string>(user?.linkedinUrl || "");
  const [githubUrl, setGithubUrl] = useState<string>(user?.githubUrl || "");
  const [portfolioUrl, setPortfolioUrl] = useState<string>(user?.portfolioUrl || "");

  // CV structured sections
  const [workExperience, setWorkExperience] = useState<WorkExperienceItem[]>([]);
  const [education, setEducation] = useState<EducationItem[]>([]);
  const [certifications, setCertifications] = useState<CertificationItem[]>([]);
  const [skills, setSkills] = useState<string[]>([]);
  const [spokenLanguages, setSpokenLanguages] = useState<SpokenLanguageItem[]>([]);

  // Password fields
  const [newPassword, setNewPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");

  // Modals & sub-forms
  const [isExpModalOpen, setIsExpModalOpen] = useState<boolean>(false);
  const [editingExpIndex, setEditingExpIndex] = useState<number | null>(null);
  const [expForm, setExpForm] = useState<WorkExperienceItem>({
    id: "",
    title: "",
    company: "",
    location: "",
    period: "",
    current: false,
    description: "",
    achievements: [],
  });
  const [expAchievementInput, setExpAchievementInput] = useState<string>("");

  const [isEduModalOpen, setIsEduModalOpen] = useState<boolean>(false);
  const [editingEduIndex, setEditingEduIndex] = useState<number | null>(null);
  const [eduForm, setEduForm] = useState<EducationItem>({
    id: "",
    degree: "",
    institution: "",
    year: "",
    gradeHonors: "",
  });

  const [isCertModalOpen, setIsCertModalOpen] = useState<boolean>(false);
  const [editingCertIndex, setEditingCertIndex] = useState<number | null>(null);
  const [certForm, setCertForm] = useState<CertificationItem>({
    id: "",
    name: "",
    issuer: "",
    issueDate: "",
    credentialId: "",
    credentialUrl: "",
  });

  const [isLangModalOpen, setIsLangModalOpen] = useState<boolean>(false);
  const [editingLangIndex, setEditingLangIndex] = useState<number | null>(null);
  const [langForm, setLangForm] = useState<SpokenLanguageItem>({
    id: "",
    language: "",
    proficiency: "Professional",
  });

  const [newSkillInput, setNewSkillInput] = useState<string>("");

  const [saving, setSaving] = useState<boolean>(false);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  // Parse CV fields helper
  const parseJsonSafe = (raw: any, fallback: any) => {
    if (!raw) return fallback;
    if (typeof raw === "object") return raw;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  };

  // Load fresh employee record from API
  useEffect(() => {
    if (user?.id) {
      fetch(`/api/employees/${user.id}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data) {
            setName(data.name || "");
            setTitle(data.title || "");
            setBio(data.bio || "");
            setAvatarUrl(data.avatarUrl || "");
            setPhone(data.phone || "");
            setLocation(data.location || "");
            setLinkedinUrl(data.linkedinUrl || "");
            setGithubUrl(data.githubUrl || "");
            setPortfolioUrl(data.portfolioUrl || "");

            setWorkExperience(parseJsonSafe(data.workExperience, []));
            setEducation(parseJsonSafe(data.education, []));
            setCertifications(parseJsonSafe(data.certifications, []));
            setSkills(parseJsonSafe(data.skills, []));
            setSpokenLanguages(parseJsonSafe(data.spokenLanguages, []));
          }
        })
        .catch((e) => console.error("Failed to load full profile:", e));
    }
  }, [user?.id]);

  const languageCards: {
    code: SupportedLocale;
    label: string;
    nativeName: string;
    flag: string;
    region: string;
  }[] = [
    { code: "en", label: "English", nativeName: "English (US)", flag: "🇺🇸", region: "International / US" },
    { code: "es", label: "Spanish", nativeName: "Español", flag: "🇪🇸", region: "España / Latinoamérica" },
    { code: "fr", label: "French", nativeName: "Français", flag: "🇫🇷", region: "France / Francophonie" },
    { code: "de", label: "German", nativeName: "Deutsch", flag: "🇩🇪", region: "Deutschland / DACH" },
    { code: "it", label: "Italian", nativeName: "Italiano", flag: "🇮🇹", region: "Italia" },
  ];

  const handleSelectLanguage = async (newLocale: SupportedLocale) => {
    try {
      await updateUserLanguage(newLocale);
      setToast({
        message: `${t.profileSavedSuccessfully} (${newLocale.toUpperCase()})`,
        type: "success",
      });
      setTimeout(() => setToast(null), 3500);
    } catch {
      setToast({ message: "Failed to update language", type: "error" });
    }
  };

  // Save complete profile including CV fields
  const handleSaveAllProfile = async (customPayload?: any) => {
    try {
      setSaving(true);
      const payload = customPayload || {
        name,
        title,
        bio,
        avatarUrl,
        phone,
        location,
        linkedinUrl,
        githubUrl,
        portfolioUrl,
        workExperience: JSON.stringify(workExperience),
        education: JSON.stringify(education),
        certifications: JSON.stringify(certifications),
        skills: JSON.stringify(skills),
        spokenLanguages: JSON.stringify(spokenLanguages),
      };

      const res = await updateUserProfile(payload);

      if (res.success) {
        setToast({ message: t.profileSavedSuccessfully, type: "success" });
        setTimeout(() => setToast(null), 3500);
      } else {
        setToast({ message: res.error || "Failed to update profile", type: "error" });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword) return;
    if (newPassword !== confirmPassword) {
      setToast({ message: "Passwords do not match", type: "error" });
      return;
    }

    try {
      setSaving(true);
      const res = await updateUserProfile({ password: newPassword });
      if (res.success) {
        setNewPassword("");
        setConfirmPassword("");
        setToast({ message: "Password updated successfully!", type: "success" });
        setTimeout(() => setToast(null), 3500);
      } else {
        setToast({ message: res.error || "Failed to update password", type: "error" });
      }
    } finally {
      setSaving(false);
    }
  };

  // --- Work Experience handlers ---
  const handleOpenAddExp = () => {
    setEditingExpIndex(null);
    setExpForm({
      id: "exp-" + Date.now(),
      title: "",
      company: "",
      location: "",
      period: "",
      current: false,
      description: "",
      achievements: [],
    });
    setExpAchievementInput("");
    setIsExpModalOpen(true);
  };

  const handleOpenEditExp = (index: number) => {
    setEditingExpIndex(index);
    const item = workExperience[index];
    setExpForm({ ...item, achievements: item.achievements ? [...item.achievements] : [] });
    setExpAchievementInput("");
    setIsExpModalOpen(true);
  };

  const handleSaveExp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expForm.title || !expForm.company) return;

    let updatedList: WorkExperienceItem[];
    if (editingExpIndex !== null) {
      updatedList = [...workExperience];
      updatedList[editingExpIndex] = expForm;
    } else {
      updatedList = [expForm, ...workExperience];
    }

    setWorkExperience(updatedList);
    setIsExpModalOpen(false);
    await handleSaveAllProfile({ workExperience: JSON.stringify(updatedList) });
  };

  const handleDeleteExp = async (index: number) => {
    if (!confirm(t.confirmDeleteMsg)) return;
    const updatedList = workExperience.filter((_, i) => i !== index);
    setWorkExperience(updatedList);
    await handleSaveAllProfile({ workExperience: JSON.stringify(updatedList) });
  };

  // --- Education handlers ---
  const handleOpenAddEdu = () => {
    setEditingEduIndex(null);
    setEduForm({
      id: "edu-" + Date.now(),
      degree: "",
      institution: "",
      year: "",
      gradeHonors: "",
    });
    setIsEduModalOpen(true);
  };

  const handleOpenEditEdu = (index: number) => {
    setEditingEduIndex(index);
    setEduForm({ ...education[index] });
    setIsEduModalOpen(true);
  };

  const handleSaveEdu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eduForm.degree || !eduForm.institution) return;

    let updatedList: EducationItem[];
    if (editingEduIndex !== null) {
      updatedList = [...education];
      updatedList[editingEduIndex] = eduForm;
    } else {
      updatedList = [...education, eduForm];
    }

    setEducation(updatedList);
    setIsEduModalOpen(false);
    await handleSaveAllProfile({ education: JSON.stringify(updatedList) });
  };

  const handleDeleteEdu = async (index: number) => {
    if (!confirm(t.confirmDeleteMsg)) return;
    const updatedList = education.filter((_, i) => i !== index);
    setEducation(updatedList);
    await handleSaveAllProfile({ education: JSON.stringify(updatedList) });
  };

  // --- Certification handlers ---
  const handleOpenAddCert = () => {
    setEditingCertIndex(null);
    setCertForm({
      id: "cert-" + Date.now(),
      name: "",
      issuer: "",
      issueDate: "",
      credentialId: "",
      credentialUrl: "",
    });
    setIsCertModalOpen(true);
  };

  const handleOpenEditCert = (index: number) => {
    setEditingCertIndex(index);
    setCertForm({ ...certifications[index] });
    setIsCertModalOpen(true);
  };

  const handleSaveCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certForm.name || !certForm.issuer) return;

    let updatedList: CertificationItem[];
    if (editingCertIndex !== null) {
      updatedList = [...certifications];
      updatedList[editingCertIndex] = certForm;
    } else {
      updatedList = [...certifications, certForm];
    }

    setCertifications(updatedList);
    setIsCertModalOpen(false);
    await handleSaveAllProfile({ certifications: JSON.stringify(updatedList) });
  };

  const handleDeleteCert = async (index: number) => {
    if (!confirm(t.confirmDeleteMsg)) return;
    const updatedList = certifications.filter((_, i) => i !== index);
    setCertifications(updatedList);
    await handleSaveAllProfile({ certifications: JSON.stringify(updatedList) });
  };

  // --- Spoken Language handlers ---
  const handleOpenAddLang = () => {
    setEditingLangIndex(null);
    setLangForm({
      id: "lang-" + Date.now(),
      language: "",
      proficiency: "Professional",
    });
    setIsLangModalOpen(true);
  };

  const handleOpenEditLang = (index: number) => {
    setEditingLangIndex(index);
    setLangForm({ ...spokenLanguages[index] });
    setIsLangModalOpen(true);
  };

  const handleSaveLang = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!langForm.language) return;

    let updatedList: SpokenLanguageItem[];
    if (editingLangIndex !== null) {
      updatedList = [...spokenLanguages];
      updatedList[editingLangIndex] = langForm;
    } else {
      updatedList = [...spokenLanguages, langForm];
    }

    setSpokenLanguages(updatedList);
    setIsLangModalOpen(false);
    await handleSaveAllProfile({ spokenLanguages: JSON.stringify(updatedList) });
  };

  const handleDeleteLang = async (index: number) => {
    if (!confirm(t.confirmDeleteMsg)) return;
    const updatedList = spokenLanguages.filter((_, i) => i !== index);
    setSpokenLanguages(updatedList);
    await handleSaveAllProfile({ spokenLanguages: JSON.stringify(updatedList) });
  };

  // --- Skills handlers ---
  const handleAddSkill = async (e: React.KeyboardEvent | React.MouseEvent) => {
    if ("key" in e && e.key !== "Enter") return;
    e.preventDefault();
    const trimmed = newSkillInput.trim();
    if (!trimmed || skills.includes(trimmed)) return;

    const updated = [...skills, trimmed];
    setSkills(updated);
    setNewSkillInput("");
    await handleSaveAllProfile({ skills: JSON.stringify(updated) });
  };

  const handleRemoveSkill = async (skillToRemove: string) => {
    const updated = skills.filter((s) => s !== skillToRemove);
    setSkills(updated);
    await handleSaveAllProfile({ skills: JSON.stringify(updated) });
  };

  const handlePrintCv = () => {
    window.print();
  };

  const themedShell = usesThemedShell(user?.role);
  const cvActions = (
    <>
      <button
        type="button"
        onClick={handlePrintCv}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
      >
        <Printer className="w-4 h-4" />
        <span className="hidden sm:inline">{t.downloadCvBtn}</span>
      </button>

      <button
        type="button"
        onClick={() => setViewCvDocumentMode(!viewCvDocumentMode)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
          viewCvDocumentMode
            ? "bg-indigo-600 text-white shadow-xs"
            : "bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-400/30"
        }`}
      >
        <FileText className="w-4 h-4" />
        <span>{viewCvDocumentMode ? "Edit Mode" : t.previewCvBtn}</span>
      </button>

    </>
  );

  return (
    <ThemeScope className="min-h-screen bg-canvas text-slate-900 flex flex-col font-sans">
      {/* Employees and managers: shared shell (navigation bar + header bar). HR and administrators keep their own header. */}
      {themedShell ? (
        <>
          <Navbar currentTab="profile" />
          <PageHeader title={t.profileTitle} actions={cvActions} />
        </>
      ) : (
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-gray-800/95 backdrop-blur-md border-b border-slate-200 shadow-xs print:hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-indigo-600 dark:hover:text-indigo-400 bg-slate-100 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 px-3 py-1.5 rounded-xl transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t.backToDashboard}</span>
            </Link>

            <div className="h-4 w-px bg-slate-200 hidden sm:block" />

            <Link href="/" data-testid="profile-brand" className="flex items-center gap-2 group">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white group-hover:bg-indigo-700 transition-colors">
                <Compass className="w-5 h-5" />
              </div>
              <span className="font-bold text-slate-900 text-sm hidden sm:inline group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                {organizationName || t.appName}
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handlePrintCv}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">{t.downloadCvBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setViewCvDocumentMode(!viewCvDocumentMode)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                viewCvDocumentMode
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-400/30"
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>{viewCvDocumentMode ? "Edit Mode" : t.previewCvBtn}</span>
            </button>
          </div>
        </div>
      </header>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 p-4 rounded-2xl border text-xs font-semibold flex items-center gap-3 shadow-xl animate-in slide-in-from-bottom-5 print:hidden ${
            toast.type === "success"
              ? "bg-gray-900 text-white border-gray-700"
              : "bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-400/30"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} className="text-slate-400 hover:text-white ml-2">
            ✕
          </button>
        </div>
      )}

      {/* Main Profile Workspace */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 grow w-full space-y-6">
        {/* --- FULL CV DOCUMENT PREVIEW MODE (PRINTABLE VIEW) --- */}
        {viewCvDocumentMode ? (
          <div data-theme="light" className="bg-white rounded-3xl border border-slate-200 shadow-xl p-8 sm:p-12 space-y-8 animate-in fade-in duration-200 print:shadow-none print:border-none print:p-0">
            {/* CV Document Header */}
            <div className="border-b-2 border-gray-900 pb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div className="space-y-1">
                <h1 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">{name || user?.name}</h1>
                <p className="text-lg font-bold text-indigo-700 dark:text-indigo-300">{title || user?.title}</p>
                <p className="text-xs text-slate-500 font-medium">{user?.departmentName || "Engineering & Tech"}</p>
              </div>

              {avatarUrl && (
                <img
                  src={avatarUrl}
                  alt={name}
                  className="w-24 h-24 rounded-2xl object-cover border-2 border-slate-200 shrink-0"
                />
              )}
            </div>

            {/* CV Contact Strip */}
            <div className="flex flex-wrap items-center gap-y-2 gap-x-6 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-500" />
                <span>{user?.email}</span>
              </div>
              {phone && (
                <div className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-500" />
                  <span>{phone}</span>
                </div>
              )}
              {location && (
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-500" />
                  <span>{location}</span>
                </div>
              )}
              {linkedinUrl && (
                <a
                  href={linkedinUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <LinkedinIcon className="w-3.5 h-3.5" />
                  <span>LinkedIn</span>
                </a>
              )}
              {githubUrl && (
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <GithubIcon className="w-3.5 h-3.5" />
                  <span>GitHub</span>
                </a>
              )}
              {portfolioUrl && (
                <a
                  href={portfolioUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Portfolio</span>
                </a>
              )}
            </div>

            {/* Executive Summary */}
            {bio && (
              <div className="space-y-2">
                <h2 className="text-xs font-black uppercase tracking-widest text-slate-900 border-b border-slate-200 pb-1">
                  Professional Executive Summary
                </h2>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-normal">{bio}</p>
              </div>
            )}

            {/* Work Experience */}
            <div className="space-y-4">
              <h2 className="text-xs font-black uppercase tracking-widest text-slate-900 border-b border-slate-200 pb-1">
                {t.workExperienceTitle}
              </h2>
              {workExperience.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No work experience listed.</p>
              ) : (
                <div className="space-y-5">
                  {workExperience.map((exp) => (
                    <div key={exp.id} className="space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-slate-900 text-sm">{exp.title}</h3>
                          <span className="text-slate-400">&bull;</span>
                          <span className="font-semibold text-indigo-700 dark:text-indigo-300">{exp.company}</span>
                        </div>
                        <span className="text-slate-500 font-medium">
                          {exp.period} {exp.location && `| ${exp.location}`}
                        </span>
                      </div>
                      <p className="text-slate-700 leading-relaxed">{exp.description}</p>
                      {exp.achievements && exp.achievements.length > 0 && (
                        <ul className="list-disc list-inside space-y-0.5 text-slate-600 pl-1 pt-1">
                          {exp.achievements.map((ach, i) => (
                            <li key={i}>{ach}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Education & Qualifications */}
            <div className="space-y-4">
              <h2 className="text-xs font-black uppercase tracking-widest text-slate-900 border-b border-slate-200 pb-1">
                {t.educationTitle}
              </h2>
              {education.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No education credentials listed.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {education.map((edu) => (
                    <div key={edu.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <h3 className="font-bold text-slate-900">{edu.degree}</h3>
                      <p className="text-slate-700 font-medium">{edu.institution}</p>
                      <div className="text-slate-500 text-[11px] mt-1 flex justify-between">
                        <span>{edu.year}</span>
                        {edu.gradeHonors && <span className="font-semibold text-indigo-700 dark:text-indigo-300">{edu.gradeHonors}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Certifications & Licenses */}
            {certifications.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-xs font-black uppercase tracking-widest text-slate-900 border-b border-slate-200 pb-1">
                  {t.certificationsTitle}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {certifications.map((cert) => (
                    <div key={cert.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <BadgeCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>{cert.name}</span>
                      </div>
                      <p className="text-slate-600">Issuer: {cert.issuer} &bull; {cert.issueDate}</p>
                      {cert.credentialId && (
                        <p className="text-slate-400 text-[10px]">Credential ID: {cert.credentialId}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Core Skills Matrix */}
            {skills.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-xs font-black uppercase tracking-widest text-slate-900 border-b border-slate-200 pb-1">
                  {t.skillsTitle}
                </h2>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {skills.map((skill, i) => (
                    <span
                      key={i}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 text-indigo-800 dark:text-indigo-300 text-xs font-semibold border border-indigo-200 dark:border-indigo-400/30"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Spoken Languages */}
            {spokenLanguages.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-xs font-black uppercase tracking-widest text-slate-900 border-b border-slate-200 pb-1">
                  {t.languagesTitle}
                </h2>
                <div className="flex flex-wrap gap-3 text-xs pt-1">
                  {spokenLanguages.map((lang) => (
                    <div key={lang.id} className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 min-w-[140px]">
                      <span className="font-bold text-slate-900 block">{lang.language}</span>
                      <span className="text-indigo-700 dark:text-indigo-300 font-medium text-[11px]">{lang.proficiency}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Return to Edit Mode button */}
            <div className="pt-6 border-t border-slate-200 flex justify-end print:hidden">
              <button
                type="button"
                onClick={() => setViewCvDocumentMode(false)}
                className="px-5 py-2.5 bg-indigo-600 text-white font-bold text-xs rounded-xl shadow-md hover:bg-indigo-700 transition"
              >
                Return to Profile Edit Mode
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* User Profile Hero Card */}
            <div className="bg-gradient-to-r from-gray-900 via-indigo-950 to-gray-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl border border-indigo-900/60 flex flex-col sm:flex-row items-center sm:items-start gap-6">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={name || user?.name}
                  className="w-20 h-20 rounded-2xl object-cover border-2 border-indigo-400/50 shadow-md shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl bg-indigo-700 text-white font-black text-2xl flex items-center justify-center border border-indigo-400/40 shrink-0">
                  {name?.charAt(0) || user?.name?.charAt(0) || "U"}
                </div>
              )}

              <div className="space-y-1.5 text-center sm:text-left grow">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/30">
                    {user?.role === "administrator"
                      ? t.administratorRole
                      : user?.role === "hr_director"
                      ? t.hrDirectorRole
                      : user?.role === "manager"
                      ? t.managerRole
                      : t.employeeRole}
                  </span>
                  <span className="text-xs text-slate-400">
                    {user?.departmentName || "Enterprise Team"}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                  {name || user?.name || "Corporate User"}
                </h1>

                <p className="text-xs text-indigo-200">
                  {title || user?.title || "Team Member"} &bull; {user?.email}
                </p>

                {/* Quick Contact Chips */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-2 text-[11px] text-gray-300">
                  {phone && (
                    <span className="flex items-center gap-1 bg-white/10 px-2 py-0.5 rounded-lg border border-white/15">
                      <Phone className="w-3 h-3 text-indigo-300" /> {phone}
                    </span>
                  )}
                  {location && (
                    <span className="flex items-center gap-1 bg-white/10 px-2 py-0.5 rounded-lg border border-white/15">
                      <MapPin className="w-3 h-3 text-indigo-300" /> {location}
                    </span>
                  )}
                  <span className="flex items-center gap-1 bg-white/10 px-2 py-0.5 rounded-lg border border-white/15">
                    <Globe className="w-3 h-3 text-indigo-300" /> {locale.toUpperCase()}
                  </span>
                </div>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex items-center gap-2 bg-slate-200/80 p-1 rounded-2xl max-w-xl text-xs font-semibold overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveTab("cv")}
                className={`py-2 px-3.5 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeTab === "cv"
                    ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Briefcase className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>{t.cvTab}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("personal")}
                className={`py-2 px-3.5 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeTab === "personal"
                    ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <User className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>{t.personalInfoTab}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("language")}
                className={`py-2 px-3.5 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeTab === "language"
                    ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Globe className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>{t.preferencesTab}</span>
              </button>

              <button
                type="button"
                data-testid="profile-tab-security"
                onClick={() => setActiveTab("security")}
                className={`py-2 px-3.5 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeTab === "security"
                    ? "bg-white dark:bg-gray-800 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Security</span>
              </button>
            </div>

            {/* TAB 1: CURRICULUM VITAE (CV) INFORMATION & CAREER HISTORY */}
            {activeTab === "cv" && (
              <div className="space-y-6 animate-in fade-in duration-150">
                {/* CV Overview Card */}
                <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{t.cvSectionTitle}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">{t.cvSectionDesc}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewCvDocumentMode(true)}
                      className="px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-bold text-xs border border-indigo-200 dark:border-indigo-400/30 transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" />
                      <span>{t.previewCvBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintCv}
                      className="px-3.5 py-2 rounded-xl bg-gray-900 hover:bg-gray-800 dark:bg-white/10 dark:hover:bg-white/20 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      <span>{t.downloadCvBtn}</span>
                    </button>
                  </div>
                </div>

                {/* 1. Work Experience Section */}
                <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                        <Briefcase className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm">{t.workExperienceTitle}</h3>
                        <span className="text-[11px] text-slate-400">{workExperience.length} positions recorded</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenAddExp}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.addExperienceBtn}</span>
                    </button>
                  </div>

                  {workExperience.length === 0 ? (
                    <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-400 text-xs">
                      No work experience added yet. Click &ldquo;{t.addExperienceBtn}&rdquo; to add your previous positions.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {workExperience.map((exp, idx) => (
                        <div
                          key={exp.id || idx}
                          className="p-4 bg-slate-50/70 hover:bg-slate-50 rounded-2xl border border-slate-200/80 transition flex flex-col justify-between gap-3 text-xs"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="font-bold text-slate-900 text-sm">{exp.title}</h4>
                                {exp.current && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                                    {t.presentLabel}
                                  </span>
                                )}
                              </div>
                              <p className="text-indigo-700 dark:text-indigo-300 font-semibold">{exp.company}</p>
                              <div className="flex items-center gap-3 text-slate-400 text-[11px]">
                                <span className="flex items-center gap-1">
                                  <Calendar className="w-3 h-3" /> {exp.period}
                                </span>
                                {exp.location && (
                                  <span className="flex items-center gap-1">
                                    <MapPin className="w-3 h-3" /> {exp.location}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleOpenEditExp(idx)}
                                className="p-1.5 text-slate-600 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-white dark:hover:bg-white/10 rounded-lg transition"
                                title={t.editRecord}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteExp(idx)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-white dark:hover:bg-white/10 rounded-lg transition"
                                title={t.deleteRecord}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {exp.description && (
                            <p className="text-slate-600 leading-relaxed bg-white dark:bg-gray-800 p-3 rounded-xl border border-slate-100">
                              {exp.description}
                            </p>
                          )}

                          {exp.achievements && exp.achievements.length > 0 && (
                            <div className="space-y-1 bg-white dark:bg-gray-800 p-3 rounded-xl border border-slate-100">
                              <span className="font-semibold text-slate-700 text-[11px]">
                                {t.achievementsLabel}:
                              </span>
                              <ul className="list-disc list-inside space-y-0.5 text-slate-600 text-[11px]">
                                {exp.achievements.map((ach, i) => (
                                  <li key={i}>{ach}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Education & Qualifications Section */}
                <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                        <GraduationCap className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm">{t.educationTitle}</h3>
                        <span className="text-[11px] text-slate-400">{education.length} degrees recorded</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenAddEdu}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.addEducationBtn}</span>
                    </button>
                  </div>

                  {education.length === 0 ? (
                    <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-400 text-xs">
                      No academic credentials added yet. Click &ldquo;{t.addEducationBtn}&rdquo; to add your university or degrees.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {education.map((edu, idx) => (
                        <div
                          key={edu.id || idx}
                          className="p-4 bg-slate-50/70 hover:bg-slate-50 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="font-bold text-slate-900 text-sm leading-snug">{edu.degree}</h4>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditEdu(idx)}
                                  className="p-1 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEdu(idx)}
                                  className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <p className="text-slate-700 font-medium">{edu.institution}</p>
                          </div>

                          <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-500">
                            <span>{edu.year}</span>
                            {edu.gradeHonors && (
                              <span className="font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 px-2 py-0.5 rounded">
                                {edu.gradeHonors}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. Certifications & Credentials Section */}
                <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                        <BadgeCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm">{t.certificationsTitle}</h3>
                        <span className="text-[11px] text-slate-400">{certifications.length} verified credentials</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenAddCert}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.addCertificationBtn}</span>
                    </button>
                  </div>

                  {certifications.length === 0 ? (
                    <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-400 text-xs">
                      No certifications listed. Click &ldquo;{t.addCertificationBtn}&rdquo; to add your professional licenses.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {certifications.map((cert, idx) => (
                        <div
                          key={cert.id || idx}
                          className="p-4 bg-slate-50/70 hover:bg-slate-50 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="font-bold text-slate-900 text-sm leading-snug flex items-center gap-1.5">
                                <BadgeCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span>{cert.name}</span>
                              </h4>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditCert(idx)}
                                  className="p-1 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCert(idx)}
                                  className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <p className="text-slate-600">Issuer: <strong className="text-slate-800">{cert.issuer}</strong></p>
                          </div>

                          <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-500">
                            <span>{cert.issueDate}</span>
                            {cert.credentialUrl && (
                              <a
                                href={cert.credentialUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                              >
                                Verify <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Skills & Core Competencies Section */}
                <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 space-y-4">
                  <div className="border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                        <Award className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm">{t.skillsTitle}</h3>
                        <span className="text-[11px] text-slate-400">Technical proficiencies, frameworks, and domain expertise</span>
                      </div>
                    </div>
                  </div>

                  {/* Add skill input bar */}
                  <div className="flex gap-2 text-xs">
                    <input
                      type="text"
                      placeholder="Type a skill (e.g. Next.js, Kubernetes, People Leadership) and press Enter..."
                      value={newSkillInput}
                      onChange={(e) => setNewSkillInput(e.target.value)}
                      onKeyDown={handleAddSkill}
                      className="grow px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white dark:focus:bg-white/10 focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddSkill}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition cursor-pointer"
                    >
                      {t.addSkillBtn}
                    </button>
                  </div>

                  {/* Skill Tag Cloud */}
                  <div className="flex flex-wrap gap-2 pt-2">
                    {skills.map((skill, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-800 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-400/30 text-xs font-semibold group"
                      >
                        <span>{skill}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveSkill(skill)}
                          className="text-indigo-400 hover:text-rose-600 dark:hover:text-rose-400 transition"
                          title="Remove skill"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                {/* 5. Spoken Languages Section */}
                <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                        <Languages className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm">{t.languagesTitle}</h3>
                        <span className="text-[11px] text-slate-400">{spokenLanguages.length} languages spoken</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenAddLang}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.addLanguageBtn}</span>
                    </button>
                  </div>

                  {spokenLanguages.length === 0 ? (
                    <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-400 text-xs">
                      No spoken languages added yet. Click &ldquo;{t.addLanguageBtn}&rdquo; to record your language capabilities.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      {spokenLanguages.map((lang, idx) => (
                        <div
                          key={lang.id || idx}
                          className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between"
                        >
                          <div>
                            <span className="font-bold text-slate-900 block">{lang.language}</span>
                            <span className="text-indigo-600 dark:text-indigo-400 text-[11px] font-semibold">{lang.proficiency}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEditLang(idx)}
                              className="p-1 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLang(idx)}
                              className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: PERSONAL PROFILE & CONTACT DETAILS */}
            {activeTab === "personal" && (
              <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6 animate-in fade-in duration-150">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{t.personalInfoTab}</h2>
                  <p className="text-xs text-slate-500">{t.contactInfoTitle}</p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveAllProfile();
                  }}
                  className="space-y-4 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Corporate Email</label>
                      <input
                        type="email"
                        disabled
                        value={user?.email || ""}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed font-medium"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">{t.jobTitleLabel}</label>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Avatar Image URL</label>
                      <input
                        type="url"
                        placeholder="https://..."
                        value={avatarUrl}
                        onChange={(e) => setAvatarUrl(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">{t.phoneLabel}</label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="tel"
                          placeholder="+1 (555) 000-0000"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">{t.locationLabel}</label>
                      <div className="relative">
                        <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="text"
                          placeholder="City, Country (e.g. San Francisco, CA)"
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">{t.linkedinLabel}</label>
                      <div className="relative">
                        <LinkedinIcon className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="url"
                          placeholder="https://linkedin.com/in/username"
                          value={linkedinUrl}
                          onChange={(e) => setLinkedinUrl(e.target.value)}
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">{t.githubLabel}</label>
                      <div className="relative">
                        <GithubIcon className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="url"
                          placeholder="https://github.com/username"
                          value={githubUrl}
                          onChange={(e) => setGithubUrl(e.target.value)}
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">{t.portfolioLabel}</label>
                      <div className="relative">
                        <ExternalLink className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="url"
                          placeholder="https://mywebsite.com"
                          value={portfolioUrl}
                          onChange={(e) => setPortfolioUrl(e.target.value)}
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">
                        Executive Bio & Professional Summary
                      </label>
                      <textarea
                        rows={3}
                        placeholder="Write a comprehensive executive summary of your career focus, technical leadership, and background..."
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      <span>{saving ? "Saving..." : t.saveChangesBtn}</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* TAB 3: LANGUAGE & REGIONAL SETTINGS */}
            {activeTab === "language" && (
              <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6 animate-in fade-in duration-150">
                <div>
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                      <Globe className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">{t.languagePreferenceHeading}</h2>
                      <p className="text-xs text-slate-500 mt-0.5">{t.languagePreferenceSubheading}</p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {languageCards.map((lang) => {
                    const isSelected = locale === lang.code;
                    const isDefault = systemDefaultLanguage === lang.code;

                    return (
                      <div
                        key={lang.code}
                        onClick={() => handleSelectLanguage(lang.code)}
                        className={`p-5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between group ${
                          isSelected
                            ? "border-indigo-600 bg-indigo-50/60 dark:bg-indigo-500/10 shadow-md ring-2 ring-indigo-500/20"
                            : "border-slate-200 hover:border-indigo-300 dark:hover:border-indigo-400/30 bg-white dark:bg-gray-800 hover:bg-slate-50/80"
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between mb-3">
                            <span className="text-3xl">{lang.flag}</span>
                            <div className="flex flex-col items-end gap-1">
                              {isSelected && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-600 text-white">
                                  <CheckCircle2 className="w-3 h-3" /> {t.currentLanguageBadge}
                                </span>
                              )}
                              {isDefault && (
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                                  Org Default
                                </span>
                              )}
                            </div>
                          </div>

                          <h3 className="font-bold text-base text-slate-900 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                            {lang.label}
                          </h3>
                          <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300 mb-1">{lang.nativeName}</p>
                          <p className="text-[11px] text-slate-500">{lang.region}</p>
                        </div>

                        <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                          <span>{isSelected ? "Active Preference" : "Switch to " + lang.label}</span>
                          <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 4: SECURITY & PASSWORD */}
            {activeTab === "security" && (
              <div className="bg-white dark:bg-gray-800 rounded-3xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6 animate-in fade-in duration-150">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{t.changePasswordLabel}</h2>
                  <p className="text-xs text-slate-500">Update your portal authentication credentials.</p>
                </div>

                <form onSubmit={handleSavePassword} className="space-y-4 max-w-md text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">New Password</label>
                    <input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Confirm New Password</label>
                    <input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
                    />
                  </div>

                  <div className="pt-2 flex justify-start">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Lock className="w-4 h-4" />
                      <span>{saving ? "Saving..." : "Update Password"}</span>
                    </button>
                  </div>
                </form>

                <div className="pt-6 border-t border-slate-100 space-y-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{t.sessionsTitle}</h2>
                    <p className="text-xs text-slate-500">{t.sessionsIntro}</p>
                  </div>
                  <SessionsPanel />
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* --- MODAL: ADD / EDIT WORK EXPERIENCE --- */}
      {isExpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-2xl border border-slate-200 w-full max-w-xl my-auto p-6 space-y-4 animate-in fade-in-50 duration-150 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 text-base">
                {editingExpIndex !== null ? "Edit Position" : t.addExperienceBtn}
              </h3>
              <button
                type="button"
                onClick={() => setIsExpModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExp} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">{t.jobTitleLabel} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Senior Fullstack Engineer"
                    value={expForm.title}
                    onChange={(e) => setExpForm({ ...expForm, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.companyLabel} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. TalentForge Inc."
                    value={expForm.company}
                    onChange={(e) => setExpForm({ ...expForm, company: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.locationLabel}</label>
                  <input
                    type="text"
                    placeholder="e.g. San Francisco, CA"
                    value={expForm.location || ""}
                    onChange={(e) => setExpForm({ ...expForm, location: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.yearPeriodLabel} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Mar 2023 - Present"
                    value={expForm.period}
                    onChange={(e) => setExpForm({ ...expForm, period: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div className="flex items-center gap-2 pt-6">
                  <input
                    type="checkbox"
                    id="currentExpRole"
                    checked={expForm.current || false}
                    onChange={(e) => setExpForm({ ...expForm, current: e.target.checked })}
                    className="w-4 h-4 text-indigo-600 dark:text-indigo-400 rounded cursor-pointer"
                  />
                  <label htmlFor="currentExpRole" className="font-semibold text-slate-700 cursor-pointer">
                    Current Active Role
                  </label>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Role Description & Core Responsibilities
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Summary of responsibilities, technologies used, and team scope..."
                    value={expForm.description}
                    onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              {/* Bullet Achievements */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.achievementsLabel} (Bullet points)
                </label>
                <div className="flex gap-2 mb-2">
                  <input
                    type="text"
                    placeholder="Add an achievement bullet..."
                    value={expAchievementInput}
                    onChange={(e) => setExpAchievementInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (expAchievementInput.trim()) {
                          setExpForm({
                            ...expForm,
                            achievements: [...(expForm.achievements || []), expAchievementInput.trim()],
                          });
                          setExpAchievementInput("");
                        }
                      }
                    }}
                    className="grow px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (expAchievementInput.trim()) {
                        setExpForm({
                          ...expForm,
                          achievements: [...(expForm.achievements || []), expAchievementInput.trim()],
                        });
                        setExpAchievementInput("");
                      }
                    }}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl"
                  >
                    Add
                  </button>
                </div>

                {expForm.achievements && expForm.achievements.length > 0 && (
                  <ul className="space-y-1 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    {expForm.achievements.map((ach, i) => (
                      <li key={i} className="flex items-center justify-between text-[11px] text-slate-700">
                        <span>&bull; {ach}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = expForm.achievements?.filter((_, idx) => idx !== i);
                            setExpForm({ ...expForm, achievements: updated });
                          }}
                          className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsExpModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 font-semibold"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs"
                >
                  {t.saveChangesBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL: ADD / EDIT EDUCATION --- */}
      {isEduModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md my-auto p-6 space-y-4 animate-in fade-in-50 duration-150 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 text-base">
                {editingEduIndex !== null ? "Edit Education" : t.addEducationBtn}
              </h3>
              <button
                type="button"
                onClick={() => setIsEduModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdu} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.degreeLabel} *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. B.S. in Computer Science"
                  value={eduForm.degree}
                  onChange={(e) => setEduForm({ ...eduForm, degree: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.institutionLabel} *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. UC Berkeley, Stanford"
                  value={eduForm.institution}
                  onChange={(e) => setEduForm({ ...eduForm, institution: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t.yearPeriodLabel}</label>
                  <input
                    type="text"
                    placeholder="e.g. 2018 - 2022"
                    value={eduForm.year}
                    onChange={(e) => setEduForm({ ...eduForm, year: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Honors / GPA / Awards</label>
                  <input
                    type="text"
                    placeholder="e.g. Magna Cum Laude"
                    value={eduForm.gradeHonors || ""}
                    onChange={(e) => setEduForm({ ...eduForm, gradeHonors: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEduModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 font-semibold"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs"
                >
                  {t.saveChangesBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL: ADD / EDIT CERTIFICATION --- */}
      {isCertModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md my-auto p-6 space-y-4 animate-in fade-in-50 duration-150 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 text-base">
                {editingCertIndex !== null ? "Edit Certification" : t.addCertificationBtn}
              </h3>
              <button
                type="button"
                onClick={() => setIsCertModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCert} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Certification Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. AWS Certified Solutions Architect Professional"
                  value={certForm.name}
                  onChange={(e) => setCertForm({ ...certForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Issuing Authority / Organization *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Amazon Web Services, SHRM, Harvard"
                  value={certForm.issuer}
                  onChange={(e) => setCertForm({ ...certForm, issuer: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Issue Date / Year</label>
                  <input
                    type="text"
                    placeholder="e.g. Mar 2026"
                    value={certForm.issueDate}
                    onChange={(e) => setCertForm({ ...certForm, issueDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Credential ID (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. AWS-908124"
                    value={certForm.credentialId || ""}
                    onChange={(e) => setCertForm({ ...certForm, credentialId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Verification URL (Optional)</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={certForm.credentialUrl || ""}
                  onChange={(e) => setCertForm({ ...certForm, credentialUrl: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCertModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 font-semibold"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs"
                >
                  {t.saveChangesBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL: ADD / EDIT SPOKEN LANGUAGE --- */}
      {isLangModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-gray-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-2xl border border-slate-200 w-full max-w-sm my-auto p-6 space-y-4 animate-in fade-in-50 duration-150 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 text-base">
                {editingLangIndex !== null ? "Edit Language" : t.addLanguageBtn}
              </h3>
              <button
                type="button"
                onClick={() => setIsLangModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLang} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Language *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. English, French, Spanish"
                  value={langForm.language}
                  onChange={(e) => setLangForm({ ...langForm, language: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t.proficiencyLabel}</label>
                <select
                  value={langForm.proficiency}
                  onChange={(e) => setLangForm({ ...langForm, proficiency: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  <option value="Native">Native / Bilingual</option>
                  <option value="Fluent">Fluent</option>
                  <option value="Professional">Professional Working</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Elementary">Elementary / Basic</option>
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsLangModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 font-semibold"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs"
                >
                  {t.saveChangesBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </ThemeScope>
  );
}

function LinkedinIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 10.9h2.8v8.37h-2.8V10.9M7.86 6.5a1.63 1.63 0 0 0-1.63 1.63c0 .9.73 1.63 1.63 1.63.9 0 1.63-.73 1.63-1.63A1.63 1.63 0 0 0 7.86 6.5Z" />
    </svg>
  );
}

function GithubIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}
