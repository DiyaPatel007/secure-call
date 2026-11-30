import crypto from "node:crypto";
import { eq } from "drizzle-orm";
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

  // The first super admin is created only once. After that, the password lives in the
  // database (changed by the admin), so later starts don't need SEED_ADMIN_PASSWORD.
  const [existingAdmin] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, "super_admin"))
    .limit(1);
  if (existingAdmin) {
    console.log("Seeded institute_settings, ICT department and 2026-AUTUMN term (super_admin already exists).");
    return;
  }

  const DEV_ADMIN_PASSWORD = "Admin@12345";
  const adminEmail = process.env.SEED_ADMIN_EMAIL || "admin@dau.ac.in";
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || DEV_ADMIN_PASSWORD;

  // On a server, never create an admin with the password written in this repository.
  const strict =
    process.env.NODE_ENV === "production" && process.env.ALLOW_DEV_SECRETS !== "true";
  if (strict && (adminPassword === DEV_ADMIN_PASSWORD || adminPassword.length < 12)) {
    throw new Error(
      "Set SEED_ADMIN_PASSWORD (at least 12 characters, not the dev default) to create the first super admin.",
    );
  }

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
      // On a server the password came from .env, so it must be replaced at first sign-in.
      mustChangePassword: strict,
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
