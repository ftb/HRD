/**
 * Recognitions (kudos) between colleagues. Pure functions (no database): the checks and who may see or delete one.
 *
 * - Anyone may recognise any colleague except themselves.
 * - The giver chooses: "public" (the company board, everyone sees it) or "restricted" (the recipient, their manager,
 *   HR and administrators, and the giver).
 * - Delete: the giver, HR and administrators.
 */
import { isPrivilegedRole } from "@/lib/roles";

/**
 * The company values a recognition can refer to (optional on a recognition).
 */
export const RECOGNITION_VALUES = ["teamwork", "innovation", "customer", "ownership", "learning", "leadership"] as const;
/**
 * One of RECOGNITION_VALUES.
 */
export type RecognitionValue = (typeof RECOGNITION_VALUES)[number];
/**
 * Who sees a recognition: `public` (the company board) or `restricted` (the people with a part in it, plus HR).
 */
export const VISIBILITIES = ["public", "restricted"] as const;
/**
 * One of VISIBILITIES.
 */
export type Visibility = (typeof VISIBILITIES)[number];

/**
 * Longest recognition message accepted, in characters.
 */
export const MAX_MESSAGE = 1000;
/** How many recognitions one person can give in 24 hours (against a flood on the board). */
export const DAILY_LIMIT = 20;

/**
 * What can be wrong with a new recognition (the `code` of a 400 answer).
 */
export type RecognitionProblem = "recipient_invalid" | "self_recognition" | "message_required" | "message_too_long" | "value_invalid" | "visibility_invalid";

/**
 * The message of each RecognitionProblem, as returned by the API.
 */
export const RECOGNITION_PROBLEM_MESSAGES: Record<RecognitionProblem, string> = {
  recipient_invalid: "Choose who you are recognising.",
  self_recognition: "You cannot recognise yourself.",
  message_required: "Write a message.",
  message_too_long: `The message can be at most ${MAX_MESSAGE} characters.`,
  value_invalid: `The value must be one of: ${RECOGNITION_VALUES.join(", ")}.`,
  visibility_invalid: "Choose who sees it: public or restricted.",
};

/**
 * A checked recognition, ready to store.
 */
export interface RecognitionValues {
  recipientId: number;
  message: string;
  value: RecognitionValue | null;
  visibility: Visibility;
}

/** Checks a new recognition. The visibility must be chosen explicitly: there is no default to fall into by mistake. */
export function checkRecognition(input: Record<string, unknown>, giverId: number): { problem: RecognitionProblem } | { values: RecognitionValues } {
  const recipientId = input.recipientId;
  if (typeof recipientId !== "number" || !Number.isInteger(recipientId) || recipientId < 1) return { problem: "recipient_invalid" };
  if (recipientId === giverId) return { problem: "self_recognition" };
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (!message) return { problem: "message_required" };
  if (message.length > MAX_MESSAGE) return { problem: "message_too_long" };
  let value: RecognitionValue | null = null;
  if (input.value !== undefined && input.value !== null && input.value !== "") {
    if (!(RECOGNITION_VALUES as readonly string[]).includes(input.value as string)) return { problem: "value_invalid" };
    value = input.value as RecognitionValue;
  }
  if (!(VISIBILITIES as readonly string[]).includes(input.visibility as string)) return { problem: "visibility_invalid" };
  return { values: { recipientId, message, value, visibility: input.visibility as Visibility } };
}

/** Whether the caller may see a recognition: a public one by anyone, a restricted one only by those with a part in it. */
export function canSeeRecognition(
  caller: { uid: number; role: string },
  recognition: { visibility: string; giverId: number | null; recipientId: number },
  recipient: { managerId: number | null }
): boolean {
  if (recognition.visibility === "public") return true;
  if (caller.uid === recognition.recipientId || caller.uid === recognition.giverId) return true;
  if (isPrivilegedRole(caller.role)) return true;
  return caller.role === "manager" && recipient.managerId !== null && recipient.managerId === caller.uid;
}

/**
 * Whether the caller may delete a recognition: its giver, or a privileged role (administrator, HR, HR Development).
 */
export function canDeleteRecognition(caller: { uid: number; role: string }, giverId: number | null): boolean {
  return isPrivilegedRole(caller.role) || (giverId !== null && giverId === caller.uid);
}
