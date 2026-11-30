import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { db } from "@/db";
import { instituteSettings } from "@/db/schema";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import {
  extractPaletteFromLogo,
  generateThemePalettes,
} from "@/lib/branding/color-extract";
import { logAudit } from "@/lib/audit";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("logo");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing logo file" }, { status: 400 });
  }

  if (file.size > 5 * 1024 * 1024) {
    return NextResponse.json({ error: "Logo must be under 5MB" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const { swatches, primaryHex, accentHex } = await extractPaletteFromLogo(buffer);
  const { lightTokens, darkTokens } = generateThemePalettes(primaryHex, accentHex);

  const uploadDir = process.env.UPLOAD_DIR ?? "/app/data/uploads";
  const brandingDir = path.join(uploadDir, "branding");
  await fs.mkdir(brandingDir, { recursive: true });

  const ext = file.type.includes("svg")
    ? "svg"
    : file.type.includes("webp")
      ? "webp"
      : "png";
  const filename = `logo-${Date.now()}.${ext}`;
  await fs.writeFile(path.join(brandingDir, filename), buffer);

  const logoUrl = `/api/files/branding/${filename}`;

  const [updated] = await db
    .insert(instituteSettings)
    .values({
      id: 1,
      logoUrl,
      extractedSwatches: swatches,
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
        logoUrl,
        extractedSwatches: swatches,
        primaryHex,
        accentHex,
        lightTokens,
        darkTokens,
        updatedAt: new Date(),
        updatedBy: user.id,
      },
    })
    .returning();

  await logAudit({ actorId: user.id, action: "branding.logo_upload", targetType: "branding", req });
  return NextResponse.json({ settings: updated, swatches, primaryHex, accentHex });
}
