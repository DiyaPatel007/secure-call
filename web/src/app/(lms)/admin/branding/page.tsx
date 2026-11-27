import { eq } from "drizzle-orm";
import { db } from "@/db";
import { instituteSettings } from "@/db/schema";
import { DEFAULT_PALETTES } from "@/lib/branding/color-extract";
import { BrandingStudio } from "@/components/admin/BrandingStudio";

export default async function AdminBrandingPage() {
  const [row] = await db
    .select()
    .from(instituteSettings)
    .where(eq(instituteSettings.id, 1))
    .limit(1);

  const initial = {
    name: row?.name ?? "Dhirubhai Ambani University",
    shortName: row?.shortName ?? "DAU",
    platformTitle: row?.platformTitle ?? "DAU LMS",
    tagline: row?.tagline ?? "formerly DA-IICT",
    primaryHex: row?.primaryHex ?? "#d97724",
    accentHex: row?.accentHex ?? "#2563eb",
    logoUrl: row?.logoUrl ?? null,
    extractedSwatches: row?.extractedSwatches ?? [],
    lightTokens: row?.lightTokens ?? DEFAULT_PALETTES.lightTokens,
    darkTokens: row?.darkTokens ?? DEFAULT_PALETTES.darkTokens,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">White-Label Branding</h1>
        <p className="mt-1 text-sm text-muted">
          Upload your institute logo to automatically extract OKLCH Light &amp; Dark palettes.
        </p>
      </div>
      <BrandingStudio initial={initial} />
    </div>
  );
}
