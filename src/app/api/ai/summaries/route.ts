import { NextRequest, NextResponse } from "next/server";
import { and, count, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { aiSummaries, employees } from "@/db/schema";
import { requireSession } from "@/lib/auth-check";
import { recordAudit } from "@/lib/audit";
import { AiError, generateText } from "@/lib/ai-client";
import { aiConfigFromEnv } from "@/lib/ai-config";
import { loadMeeting, loadPath, loadPlan } from "@/lib/ai-data";
import { isAiEnabled } from "@/lib/ai-enabled";
import { moduleOff, readModules } from "@/lib/modules-db";
import { buildPrompt, inputHash, isSummaryKind } from "@/lib/ai-prompts";
import { isLanguageCode } from "@/lib/languages";
import { logger } from "@/lib/logger";

/** How many summaries one person can have written in an hour (cached ones do not count: they cost nothing). */
export const HOURLY_LIMIT = 30;

/**
 * Writes (or returns the saved) summary: { kind: "plan" | "meeting" | "path", subjectId }, where the subject is the
 * plan, the meeting or the person. Needs the feature to be on (administrator) and the provider to be configured; the
 * caller must be allowed to read the subject, and only what they can read is sent.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;
    if (!(await isAiEnabled())) return NextResponse.json({ error: "AI summaries are not enabled.", code: "ai_disabled" }, { status: 403 });
    const config = aiConfigFromEnv();
    if (!config.configured) return NextResponse.json({ error: "The AI provider is not configured.", code: "ai_not_configured" }, { status: 503 });

    const body = await req.json().catch(() => ({}));
    if (!isSummaryKind(body.kind)) return NextResponse.json({ error: "kind must be plan, meeting or path", code: "kind_invalid" }, { status: 400 });
    const subjectId = typeof body.subjectId === "number" ? body.subjectId : NaN;
    const modules = await readModules();
    if (body.kind === "meeting" && !modules.oneToOne) return moduleOff();
    const loaded = body.kind === "plan" ? await loadPlan(session, subjectId) : body.kind === "meeting" ? await loadMeeting(session, subjectId) : await loadPath(session, subjectId, modules);
    if ("response" in loaded) return loaded.response;

    const [caller] = await db.select({ language: employees.preferredLanguage }).from(employees).where(eq(employees.id, session.uid));
    const language = caller && isLanguageCode(caller.language) ? caller.language : "en";
    const prompt = buildPrompt(body.kind, language, loaded.data);
    const hash = inputHash(prompt);

    const key = and(eq(aiSummaries.kind, body.kind), eq(aiSummaries.subjectId, loaded.subjectId), eq(aiSummaries.language, language), eq(aiSummaries.inputHash, hash));
    const [saved] = await db.select().from(aiSummaries).where(key);
    if (saved) {
      await recordAudit(session, "ai.summary", body.kind, loaded.subjectId, { cached: true });
      return NextResponse.json({ text: saved.text, cached: true, provider: saved.provider, model: saved.model, createdAt: saved.createdAt });
    }

    const [{ recent }] = await db.select({ recent: count() }).from(aiSummaries).where(and(eq(aiSummaries.createdBy, session.uid), gte(aiSummaries.createdAt, new Date(Date.now() - 60 * 60 * 1000))));
    if (recent >= HOURLY_LIMIT) return NextResponse.json({ error: `At most ${HOURLY_LIMIT} summaries an hour.`, code: "hourly_limit" }, { status: 429 });

    let text: string;
    try {
      text = await generateText(config, prompt);
    } catch (err) {
      if (err instanceof AiError) {
        logger.error("AI summary failed", err, { kind: body.kind, provider: config.provider, status: err.status });
        const status = err.code === "timeout" ? 504 : 502;
        return NextResponse.json({ error: err.message, code: `ai_${err.code}` }, { status });
      }
      throw err;
    }

    await db.insert(aiSummaries).ignore().values({ kind: body.kind, subjectId: loaded.subjectId, language, inputHash: hash, text, provider: config.provider, model: config.model, createdBy: session.uid });
    // The audit log says who asked for what, never the text sent or received.
    await recordAudit(session, "ai.summary", body.kind, loaded.subjectId, { cached: false, provider: config.provider });
    return NextResponse.json({ text, cached: false, provider: config.provider, model: config.model, createdAt: new Date() });
  } catch (error) {
    logger.error("Error writing an AI summary", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
