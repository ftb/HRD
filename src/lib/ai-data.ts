/**
 * What goes to the AI provider for each kind of summary. Only what the caller could read on screen: plans they can
 * see, the shared notes of 1:1 meetings (never the private ones), recognitions visible to them. No contact details,
 * no talent ratings, no flight risk. Texts are cut to a fixed length.
 */
import { NextResponse } from "next/server";
import { isPrivilegedRole } from "@/lib/roles";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  departments,
  developmentPlans,
  employees,
  oneToOneMeetings,
  planGoals,
  planKeyResults,
  planObjectives,
  planReviews,
  recognitions,
} from "@/db/schema";
import { clip } from "@/lib/ai-prompts";
import { getEmployeeRef, isManagerOf } from "@/lib/employee-fields";
import { keyResultProgress, objectiveProgress } from "@/lib/okr";
import { meetingRole } from "@/lib/one-to-one";
import { planPermissions } from "@/lib/plan-permissions";
import { canSeeRecognition } from "@/lib/recognitions";
import type { Modules } from "@/lib/modules";
import type { SessionData } from "@/lib/session";

type Loaded = { data: unknown; subjectId: number } | { response: NextResponse };
const deny = (status: number, error: string): { response: NextResponse } => ({ response: NextResponse.json({ error }, { status }) });

async function planBlock(planId: number) {
  const [plan] = await db.select().from(developmentPlans).where(eq(developmentPlans.id, planId));
  const goals = await db.select().from(planGoals).where(eq(planGoals.planId, planId)).orderBy(asc(planGoals.id)).limit(60);
  const objectives = await db.select().from(planObjectives).where(eq(planObjectives.planId, planId)).orderBy(asc(planObjectives.id)).limit(20);
  const krs = objectives.length ? await db.select().from(planKeyResults).where(inArray(planKeyResults.objectiveId, objectives.map((o) => o.id))).orderBy(asc(planKeyResults.id)) : [];
  const reviews = await db.select().from(planReviews).where(eq(planReviews.planId, planId)).orderBy(desc(planReviews.reviewDate), desc(planReviews.id)).limit(5);
  return {
    title: clip(plan.title, 200),
    period: plan.period,
    targetRole: clip(plan.targetRole, 200),
    status: plan.status,
    startDate: plan.startDate,
    targetCompletionDate: plan.targetCompletionDate,
    completionPercentage: plan.completionPercentage,
    careerVision: clip(plan.careerVision, 600),
    strengths: clip(plan.strengths, 600),
    areasForGrowth: clip(plan.areasForGrowth, 600),
    goals: goals.map((g) => ({ title: clip(g.title, 200), category: g.frameworkCategory, status: g.status, targetDate: g.targetDate, successCriteria: clip(g.successCriteria, 300) })),
    okr: objectives.map((o) => {
      const own = krs.filter((k) => k.objectiveId === o.id);
      return {
        objective: clip(o.title, 200),
        progress: objectiveProgress(own),
        keyResults: own.map((k) => ({ title: clip(k.title, 200), unit: k.unit, start: k.startValue, current: k.currentValue, target: k.targetValue, progress: keyResultProgress(k.startValue, k.targetValue, k.currentValue) })),
      };
    }),
    checkIns: reviews.map((r) => ({ date: r.reviewDate, by: r.reviewerRole, rating: r.overallRating, achievements: clip(r.keyAchievements, 500), feedback: clip(r.feedback, 700), reflections: clip(r.employeeReflections, 500), nextMilestones: clip(r.nextMilestones, 400) })),
  };
}

export async function loadPlan(session: SessionData, planId: number): Promise<Loaded> {
  if (!Number.isInteger(planId) || planId < 1) return deny(400, "Invalid subject");
  const [plan] = await db.select({ employeeId: developmentPlans.employeeId, status: developmentPlans.status }).from(developmentPlans).where(eq(developmentPlans.id, planId));
  if (!plan) return deny(404, "Plan not found");
  const owner = await getEmployeeRef(plan.employeeId);
  if (!owner || !planPermissions(session, owner, plan.status).canView) return deny(403, "Forbidden");
  const [person] = await db.select({ name: employees.name }).from(employees).where(eq(employees.id, plan.employeeId));
  return { subjectId: planId, data: { person: person?.name, plan: await planBlock(planId) } };
}

export async function loadMeeting(session: SessionData, meetingId: number): Promise<Loaded> {
  if (!Number.isInteger(meetingId) || meetingId < 1) return deny(400, "Invalid subject");
  const [meeting] = await db.select().from(oneToOneMeetings).where(eq(oneToOneMeetings.id, meetingId));
  if (!meeting) return deny(404, "Meeting not found");
  const person = await getEmployeeRef(meeting.employeeId);
  if (!person || !meetingRole(session, person)) return deny(403, "Forbidden");
  const [row] = await db.select({ name: employees.name }).from(employees).where(eq(employees.id, meeting.employeeId));
  // The shared notes only: a private note is read by nobody but its author, and never leaves the server.
  return { subjectId: meetingId, data: { person: row?.name, date: meeting.heldOn, topic: clip(meeting.topic, 200), notes: clip(meeting.notes, 6000), nextSteps: clip(meeting.nextSteps, 2000) } };
}

export async function loadPath(session: SessionData, employeeId: number, modules: Modules): Promise<Loaded> {
  if (!Number.isInteger(employeeId) || employeeId < 1) return deny(400, "Invalid subject");
  const person = await getEmployeeRef(employeeId);
  if (!person) return deny(404, "Employee not found");
  const privileged = isPrivilegedRole(session.role);
  if (!privileged && session.uid !== employeeId && !isManagerOf(session, person)) return deny(403, "Forbidden");

  const [info] = await db
    .select({ name: employees.name, title: employees.title, level: employees.level, department: departments.name })
    .from(employees)
    .leftJoin(departments, eq(employees.departmentId, departments.id))
    .where(eq(employees.id, employeeId));

  const plans = await db.select({ id: developmentPlans.id, status: developmentPlans.status }).from(developmentPlans).where(eq(developmentPlans.employeeId, employeeId)).orderBy(desc(developmentPlans.id)).limit(5);
  const visible = plans.filter((p) => planPermissions(session, person, p.status).canView);
  const planBlocks = [];
  for (const p of visible) planBlocks.push(await planBlock(p.id));

  // A module that is switched off adds nothing to the path.
  const role = modules.oneToOne ? meetingRole(session, person) : null;
  const meetings = role
    ? await db.select().from(oneToOneMeetings).where(eq(oneToOneMeetings.employeeId, employeeId)).orderBy(desc(oneToOneMeetings.heldOn), desc(oneToOneMeetings.id)).limit(5)
    : [];

  const received = modules.recognitions ? await db.select().from(recognitions).where(eq(recognitions.recipientId, employeeId)).orderBy(desc(recognitions.id)).limit(20) : [];
  const seen = received.filter((r) => canSeeRecognition(session, r, person)).slice(0, 10);

  return {
    subjectId: employeeId,
    data: {
      person: { name: info?.name, title: info?.title, level: info?.level, department: info?.department },
      plans: planBlocks,
      oneToOne: meetings.map((m) => ({ date: m.heldOn, topic: clip(m.topic, 200), notes: clip(m.notes, 800), nextSteps: clip(m.nextSteps, 400) })),
      recognitions: seen.map((r) => ({ value: r.value, message: clip(r.message, 300) })),
    },
  };
}
