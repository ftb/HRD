"use client";
import React from "react";
import { DevelopmentPlan } from "@/types";
import {
  X,
  Calendar,
  Plus,
  MessageSquare,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { ratingLabel } from "@/components/rating-labels";

export interface ReviewFormState {
  reviewerName: string;
  reviewerRole: string;
  reviewDate: string;
  overallRating: string;
  keyAchievements: string;
  feedback: string;
  employeeReflections: string;
  nextMilestones: string;
}

interface ReviewsTabProps {
  plan: DevelopmentPlan;
  planId: number;
  canAddReview: boolean;
  reviewForm: ReviewFormState;
  setReviewForm: React.Dispatch<React.SetStateAction<ReviewFormState>>;
  isAddingReview: boolean;
  setIsAddingReview: (open: boolean) => void;
  isSubmitting: boolean;
  setIsSubmitting: (busy: boolean) => void;
  /** Reloads the plan and tells the lists behind the dialog. */
  refresh: () => Promise<void>;
}

/** The check-in reviews of a plan: the list and the form to log a new one. */
export function ReviewsTab({ plan, planId, canAddReview, reviewForm, setReviewForm, isAddingReview, setIsAddingReview, isSubmitting, setIsSubmitting, refresh }: ReviewsTabProps) {
  const { t } = useApp();

  // Submit new review
  const handleCreateReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewForm.reviewerName.trim() || !reviewForm.feedback.trim()) return;
    try {
      setIsSubmitting(true);
      const res = await fetch(`/api/plans/${planId}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reviewForm),
      });
      if (res.ok) {
        setIsAddingReview(false);
        setReviewForm({
          reviewerName: plan?.mentorName || "",
          reviewerRole: "Manager",
          reviewDate: new Date().toISOString().split("T")[0],
          overallRating: "On Track",
          keyAchievements: "",
          feedback: "",
          employeeReflections: "",
          nextMilestones: "",
        });
        await refresh();
      }
    } catch (err) {
      console.error("Failed to add review:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="font-bold text-slate-900 text-sm">{t.pdReviewsTitle}</h4>
              <p className="text-xs text-slate-500">
                {t.pdReviewsIntro}
              </p>
            </div>

            {canAddReview && <button
              type="button"
              onClick={() => setIsAddingReview(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition"
            >
              <Plus className="w-4 h-4" /> {t.logNewReview}
            </button>}
          </div>

          {/* Add Review Inline Form */}
          {canAddReview && isAddingReview && (
            <form
              onSubmit={handleCreateReview}
              className="p-5 bg-slate-50 rounded-xl border border-indigo-200 dark:border-indigo-400/30 space-y-4 animate-in fade-in duration-150"
            >
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900 text-sm">{t.pdLogReview}</h4>
                <button aria-label={t.excelClose}
                  type="button"
                  onClick={() => setIsAddingReview(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.pdReviewerName}</label>
                  <input
                    type="text"
                    required
                    placeholder={t.pdReviewerNamePh}
                    value={reviewForm.reviewerName}
                    onChange={(e) => setReviewForm({ ...reviewForm, reviewerName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.pdReviewerRole}</label>
                  <select
                    value={reviewForm.reviewerRole}
                    onChange={(e) => setReviewForm({ ...reviewForm, reviewerRole: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  >
                    <option value="Manager">{t.directManagerLabel}</option>
                    <option value="VP / Director">{t.pdRoleExecutive}</option>
                    <option value="HR Business Partner">{t.pdRoleHrbp}</option>
                    <option value="Mentor">{t.pdRoleMentor}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.pdOverallAssessment}</label>
                  <select
                    value={reviewForm.overallRating}
                    onChange={(e) => setReviewForm({ ...reviewForm, overallRating: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  >
                    <option value="Exceeding Expectations">{t.ratingExceeding}</option>
                    <option value="On Track">{t.ratingOnTrack}</option>
                    <option value="Needs Attention">{t.ratingNeedsAttention}</option>
                    <option value="Blocked">{t.ratingBlocked}</option>
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">{t.pdKeyAchievements}</label>
                  <textarea
                    rows={2}
                    placeholder={t.pdKeyAchievementsPh}
                    value={reviewForm.keyAchievements}
                    onChange={(e) => setReviewForm({ ...reviewForm, keyAchievements: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">{t.pdManagerFeedback}</label>
                  <textarea
                    rows={3}
                    required
                    placeholder={t.pdManagerFeedbackPh}
                    value={reviewForm.feedback}
                    onChange={(e) => setReviewForm({ ...reviewForm, feedback: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">{t.pdEmployeeReflections}</label>
                  <textarea
                    rows={2}
                    placeholder={t.pdEmployeeReflectionsPh}
                    value={reviewForm.employeeReflections}
                    onChange={(e) => setReviewForm({ ...reviewForm, employeeReflections: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-gray-800 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddingReview(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isSubmitting ? "Saving..." : t.pdSaveReview}
                </button>
              </div>
            </form>
          )}

          {/* Reviews Timeline */}
          {(!plan.reviews || plan.reviews.length === 0) ? (
            <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              <MessageSquare className="w-8 h-8 mx-auto text-slate-400 mb-2" />
              <p className="font-semibold text-sm">{t.pdNoReviews}</p>
              <p className="text-xs text-slate-500 mt-1">
                {t.pdNoReviewsHint}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {plan.reviews.map((rev) => (
                <div key={rev.id} className="p-5 bg-white dark:bg-gray-800 rounded-xl border border-slate-200 shadow-xs space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 text-sm">{rev.reviewerName}</span>
                        <span className="text-xs text-slate-500 font-medium">({rev.reviewerRole})</span>
                      </div>
                      <div className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                        <Calendar className="w-3 h-3" />
                        <span>{rev.reviewDate}</span>
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        rev.overallRating === "Exceeding Expectations"
                          ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-400/30"
                          : rev.overallRating === "Needs Attention"
                          ? "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/30"
                          : "bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-400/30"
                      }`}
                    >
                      {ratingLabel(t, rev.overallRating)}
                    </span>
                  </div>

                  {rev.keyAchievements && (
                    <div className="text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      <strong className="text-slate-800">{t.pdKeyAchievementsLabel}</strong>{" "}
                      <span className="text-slate-700">{rev.keyAchievements}</span>
                    </div>
                  )}

                  <div className="text-xs space-y-1">
                    <span className="font-bold text-slate-800">{t.pdManagerFeedbackLabel}</span>
                    <p className="text-slate-700 leading-relaxed bg-indigo-50/40 dark:bg-indigo-500/10 p-3 rounded-lg border border-indigo-100/70 dark:border-indigo-400/30">
                      {rev.feedback}
                    </p>
                  </div>

                  {rev.employeeReflections && (
                    <div className="text-xs space-y-1">
                      <span className="font-bold text-slate-800">{t.pdEmployeeReflectionsLabel}</span>
                      <p className="text-slate-600 italic bg-amber-50/30 dark:bg-amber-500/10 p-2.5 rounded-lg border border-amber-100 dark:border-amber-400/30">
                        &ldquo;{rev.employeeReflections}&rdquo;
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
    </>
  );
}
