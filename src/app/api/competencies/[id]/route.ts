import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { competencies } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthorizedAdminOrHr } from "@/lib/auth-check";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const compId = parseInt(id, 10);
    const body = await req.json();

    if (!isAuthorizedAdminOrHr(req, body.userRole)) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can modify competencies." },
        { status: 403 }
      );
    }

    const allowed = ["name", "category", "description", "benchmarks"];
    const updateData: Record<string, any> = { updatedAt: new Date() };

    for (const key of allowed) {
      if (body[key] !== undefined) {
        updateData[key] = body[key];
      }
    }

    const [updated] = await db
      .update(competencies)
      .set(updateData)
      .where(eq(competencies.id, compId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Competency not found" }, { status: 404 });
    }

    return NextResponse.json(updated);
  } catch (error: unknown) {
    console.error("Error updating competency:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const compId = parseInt(id, 10);
    const roleHeader = req.headers.get("x-user-role");

    if (!isAuthorizedAdminOrHr(req, roleHeader || undefined)) {
      return NextResponse.json(
        { error: "Forbidden: Only Administrator and HR Director can delete competencies." },
        { status: 403 }
      );
    }

    await db.delete(competencies).where(eq(competencies.id, compId));

    return NextResponse.json({ success: true, message: "Competency deleted" });
  } catch (error: unknown) {
    console.error("Error deleting competency:", error);
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
