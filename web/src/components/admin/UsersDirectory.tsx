"use client";

import { useState } from "react";
import { Loader2, Search, Upload, UserPlus } from "lucide-react";

type UserRow = {
  id: string;
  email: string;
  username: string;
  fullName: string;
  role: string;
  studentRollNo: string | null;
  status: string;
};

export function UsersDirectory({ initialUsers }: { initialUsers: UserRow[] }) {
  const [users, setUsers] = useState<UserRow[]>(initialUsers);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [loading, setLoading] = useState(false);

  // Create user form
  const [showCreate, setShowCreate] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"student" | "faculty" | "staff" | "admin">("student");
  const [rollNo, setRollNo] = useState("");

  // CSV import
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState("email,full_name,role,roll_no\n");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function refreshUsers(search = q, rf = roleFilter) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("q", search);
      if (rf !== "all") params.set("role", rf);
      const res = await fetch(`/api/admin/users?${params.toString()}`);
      const data = await res.json();
      if (res.ok && data.users) setUsers(data.users);
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    const chosenPassword = password.trim() || "Welcome@123";
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        username: username || email.split("@")[0],
        fullName,
        role,
        studentRollNo: rollNo || null,
        password: chosenPassword,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setShowCreate(false);
      setFullName("");
      setEmail("");
      setUsername("");
      setPassword("");
      setRollNo("");
      setStatusMsg(
        `Created ${data.user.fullName} (${data.user.role}) · Login: ${data.user.email} / Password: ${chosenPassword}`,
      );
      refreshUsers();
    } else {
      setStatusMsg(data.error ?? "Failed to create user");
    }
  }

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    const res = await fetch("/api/admin/users/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csv: csvText }),
    });
    const data = await res.json();
    if (res.ok) {
      setShowImport(false);
      setStatusMsg(`Imported ${data.imported} user(s). ${data.errors?.length ?? 0} error(s).`);
      refreshUsers();
    } else {
      setStatusMsg(data.error ?? "Import failed");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                refreshUsers(e.target.value, roleFilter);
              }}
              placeholder="Search name, email, roll no..."
              className="rounded-lg border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              refreshUsers(q, e.target.value);
            }}
            className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
          >
            <option value="all">All Roles</option>
            <option value="student">Student</option>
            <option value="faculty">Faculty</option>
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
            <option value="super_admin">Super Admin</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImport(!showImport)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink hover:border-brand"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>CSV Import</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(!showCreate)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-on-brand hover:opacity-90"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add User</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-brand/30 bg-brand-soft px-3 py-2 text-xs text-brand-ink">
          {statusMsg}
        </div>
      )}

      {showCreate && (
        <form onSubmit={handleCreate} className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-6">
          <input
            required
            placeholder="Full Name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
          />
          <input
            required
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
          />
          <input
            placeholder="Roll No (optional)"
            value={rollNo}
            onChange={(e) => setRollNo(e.target.value)}
            className="rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
          />
          <input
            type="password"
            minLength={8}
            placeholder="Password (default: Welcome@123)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as "student" | "faculty" | "staff" | "admin")}
            className="rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink"
          >
            <option value="student">Student</option>
            <option value="faculty">Professor (Faculty)</option>
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>
          <button type="submit" className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-on-brand">
            Create
          </button>
        </form>
      )}

      {showImport && (
        <form onSubmit={handleImport} className="space-y-3 rounded-xl border border-line bg-surface p-4">
          <div className="text-xs font-medium text-muted">
            Paste CSV with header: <code>email,full_name,role,roll_no</code>
          </div>
          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-lg border border-line bg-tile p-3 font-mono text-xs text-ink"
          />
          <button type="submit" className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-on-brand">
            Run Bulk Import
          </button>
        </form>
      )}

      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-tile text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Roll No</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  No users found.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="hover:bg-tile/50">
                  <td className="px-4 py-3 font-medium text-ink">{u.fullName}</td>
                  <td className="px-4 py-3 text-muted">{u.email}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted">{u.studentRollNo ?? "—"}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-md bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-ink">
                      {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">{u.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
