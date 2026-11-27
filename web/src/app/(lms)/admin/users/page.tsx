import { desc } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { UsersDirectory } from "@/components/admin/UsersDirectory";

export default async function AdminUsersPage() {
  const initialUsers = await db
    .select({
      id: users.id,
      email: users.email,
      username: users.username,
      fullName: users.fullName,
      role: users.role,
      studentRollNo: users.studentRollNo,
      status: users.status,
    })
    .from(users)
    .orderBy(desc(users.createdAt))
    .limit(100);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">Student &amp; Staff Directory</h1>
        <p className="mt-1 text-sm text-muted">
          Search, create, or bulk-import students and faculty via CSV.
        </p>
      </div>
      <UsersDirectory initialUsers={initialUsers} />
    </div>
  );
}
