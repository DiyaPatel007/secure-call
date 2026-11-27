import crypto from "node:crypto";
import { db } from "./index";
import { academicTerms, departments, instituteSettings, programs, users } from "./schema";
import { DEFAULT_PALETTES } from "@/lib/branding/color-extract";

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export async function seedDatabase() {
  await db
    .insert(instituteSettings)
    .values({
      id: 1,
      name: "Dhirubhai Ambani University",
      shortName: "DAU",
      platformTitle: "DAU LMS",
      tagline: "formerly DA-IICT",
      primaryHex: "#d97724",
      accentHex: "#2563eb",
      lightTokens: DEFAULT_PALETTES.lightTokens,
      darkTokens: DEFAULT_PALETTES.darkTokens,
      defaultTheme: "system",
    })
    .onConflictDoNothing();

  const [dept] = await db
    .insert(departments)
    .values({ code: "ICT", name: "Information and Communication Technology" })
    .onConflictDoNothing()
    .returning();

  if (dept) {
    await db
      .insert(programs)
      .values({
        departmentId: dept.id,
        code: "BTECH-ICT",
        name: "B.Tech. in Information and Communication Technology",
        degreeLevel: "UG",
      })
      .onConflictDoNothing();
  }

  await db
    .insert(academicTerms)
    .values({
      code: "2026-AUTUMN",
      name: "Autumn 2026",
      startDate: new Date("2026-08-01T00:00:00Z"),
      endDate: new Date("2026-12-15T23:59:59Z"),
      isCurrent: true,
    })
    .onConflictDoNothing();

  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@dau.ac.in";
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "Admin@12345";

  await db
    .insert(users)
    .values({
      email: adminEmail,
      username: "admin",
      employeeId: "EMP-0001",
      fullName: "System Administrator",
      role: "super_admin",
      passwordHash: hashPassword(adminPassword),
      authProvider: "local",
      status: "active",
    })
    .onConflictDoNothing();

  console.log("Seeded institute_settings, ICT department, 2026-AUTUMN term, and super_admin.");
}

if (require.main === module) {
  seedDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
