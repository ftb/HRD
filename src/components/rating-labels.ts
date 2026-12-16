import type { TranslationDictionary } from "@/lib/i18n";

/**
 * Check-in ratings are stored as English words (plan_reviews.overall_rating); this is the text shown for them.
 * A value that is not one of the four (older or imported data) is shown as it is.
 */
export function ratingLabel(t: TranslationDictionary, rating: string): string {
  switch (rating) {
    case "Exceeding Expectations":
      return t.ratingExceeding;
    case "On Track":
      return t.ratingOnTrack;
    case "Needs Attention":
      return t.ratingNeedsAttention;
    case "Blocked":
      return t.ratingBlocked;
    default:
      return rating;
  }
}
