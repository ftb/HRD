import type { TranslationDictionary } from "@/lib/i18n";

/**
 * Labels for values that are stored in English (course and competency categories, seniority levels).
 * The stored value never changes; only what the person reads does. An unknown value is shown as it is.
 */
export function courseCategoryLabel(t: TranslationDictionary, value: string): string {
  switch (value) {
    case "Leadership": return t.recognitionsValueLeadership;
    case "Tech & Engineering": return t.courseCatTech;
    case "Product & Strategy": return t.courseCatProduct;
    case "Communication": return t.catCommunication;
    case "Data & AI": return t.courseCatData;
    default: return value;
  }
}

export function competencyCategoryLabel(t: TranslationDictionary, value: string): string {
  switch (value) {
    case "Technical": return t.catTechnical;
    case "Leadership": return t.recognitionsValueLeadership;
    case "Communication": return t.catCommunication;
    case "Strategic": return t.catStrategic;
    case "Execution": return t.catExecution;
    default: return value;
  }
}

export function seniorityLabel(t: TranslationDictionary, value: string): string {
  switch (value) {
    case "Junior": return t.lvlJunior;
    case "Mid-Level": return t.lvlMid;
    case "Senior": return t.lvlSenior;
    case "Lead": return t.lvlLead;
    case "Manager": return t.managerRole;
    case "Director": return t.lvlDirector;
    default: return value;
  }
}
