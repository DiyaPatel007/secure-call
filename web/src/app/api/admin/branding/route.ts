import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { instituteSettings } from "@/db/schema";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { DEFAULT_PALETTES, generateThemePalettes } from "@/lib/branding/color-extract";
import { logAudit } from "@/lib/audit";

const updateBrandingSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  shortName: z.string().trim().min(1).max(24).optional(),
  platformTitle: z.string().trim().min(1).max(80).optional(),
  tagline: z.string().trim().max(160).optional(),
  loginWelcome: z.string().trim().max(300).optional(),
  supportEmail: z.string().trim().email().optional(),
  footerText: z.string().trim().max(200).optional(),
  primaryHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  accentHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  defaultTheme: z.enum(["light", "dark", "system"]).optional(),
});

export async function GET() {
  const [settings] = await db.select().from(instituteSettings).where(eq(instituteSettings.id, 1)).limit(1);
  return NextResponse.json({
    settings: settings ?? {
      id: 1,
      name: "Dhirubhai Ambani University",
      shortName: "DAU",
      platformTitle: "DAU LMS",
      tagline: "formerly DA-IICT",
      primaryHex: "#d97724",
      accentHex: "#2563eb",
      lightTokens: DEFAULT_PALETTES.lightTokens,
      darkTokens: DEFAULT_PALETTES.darkTokens,
      extractedSwatches: [],
      defaultTheme: "system",
    },
  });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = updateBrandingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
      { status: 400 },
    );
  }

  const [existing] = await db
    .select()
    .from(instituteSettings)
    .where(eq(instituteSettings.id, 1))
    .limit(1);

  const primaryHex = parsed.data.primaryHex ?? existing?.primaryHex ?? "#d97724";
  const accentHex = parsed.data.accentHex ?? existing?.accentHex ?? "#2563eb";
  const { lightTokens, darkTokens } = generateThemePalettes(primaryHex, accentHex);

  const [updated] = await db
    .insert(instituteSettings)
    .values({
      id: 1,
      ...parsed.data,
      primaryHex,
      accentHex,
      lightTokens,
      darkTokens,
      updatedAt: new Date(),
      updatedBy: user.id,
    })
    .onConflictDoUpdate({
      target: instituteSettings.id,
      set: {
        ...parsed.data,
        primaryHex,
        accentHex,
        lightTokens,
        darkTokens,
        updatedAt: new Date(),
        updatedBy: user.id,
      },
    })
    .returning();

  await logAudit({ actorId: user.id, action: "branding.update", targetType: "branding", req });
  return NextResponse.json({ settings: updated });
}
