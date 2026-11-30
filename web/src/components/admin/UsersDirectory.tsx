"use client";

import { useState } from "react";
import { Download, KeyRound, Loader2, Search, Upload, UserPlus, X } from "lucide-react";

type Issued = { fullName: string; email: string; username: string; password: string };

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
  // One-time passwords just issued (create, import or reset). Shown once, never stored in the page.
  const [issued, setIssued] = useState<Issued[]>([]);
  const [importErrors, setImportErrors] = useState<Array<{ line: number; error: string }>>([]);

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
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        username: username || email.split("@")[0],
        fullName,
        role,
        studentRollNo: rollNo || null,
        password: password.trim() || undefined,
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
      setStatusMsg(`Created ${data.user.fullName} (${data.user.role}).`);
      setIssued([{ fullName: data.user.fullName, email: data.user.email, username: data.user.username, password: data.initialPassword }]);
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
      setStatusMsg(`Imported ${data.imported} user(s). ${data.errors?.length ?? 0} row(s) skipped.`);
      setIssued(data.credentials ?? []);
      setImportErrors(data.errors ?? []);
      refreshUsers();
    } else {
      setStatusMsg(data.error ?? "Import failed");
    }
  }

  async function resetPassword(u: UserRow) {
    if (!window.confirm(`Reset the password of ${u.fullName}? They will be signed out everywhere and must choose a new password with the one-time password you give them.`)) return;
    setStatusMsg(null);
    const res = await fetch(`/api/admin/users/${u.id}/reset-password`, { method: "POST" });
    const data = await res.json();
    if (res.ok) {
      setStatusMsg(`Password reset for ${u.fullName}.`);
      setIssued([{ fullName: u.fullName, email: u.email, username: u.username, password: data.password }]);
      setImportErrors([]);
    } else {
      setStatusMsg(data.error ?? "Reset failed");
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

      {issued.length > 0 && <IssuedPasswords issued={issued} onClose={() => setIssued([])} />}

      {importErrors.length > 0 && (
        <ul className="space-y-0.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-muted">
          {importErrors.map((e) => (
            <li key={e.line}>Line {e.line}: {e.error}</li>
          ))}
        </ul>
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
            minLength={10}
            placeholder="Password (leave empty: random)"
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
              <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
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
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => resetPassword(u)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted hover:bg-tile hover:text-ink"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Reset password
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Lists freshly issued one-time passwords so the admin can hand them out (or download them).
// Each user must replace theirs at first sign-in.
function IssuedPasswords({ issued, onClose }: { issued: Issued[]; onClose: () => void }) {
  function download() {
    // A leading = + - @ would make Excel run the cell as a formula: prefix it with '.
    const quote = (s: string) => `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
    const rows = [["full_name", "email", "username", "one_time_password"], ...issued.map((i) => [i.fullName, i.email, i.username, i.password])];
    const blob = new Blob([rows.map((r) => r.map(quote).join(",")).join("\r\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `one-time-passwords-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-3 rounded-xl border border-amber-700/60 light:border-amber-300 bg-amber-950/40 light:bg-amber-50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-amber-200 light:text-amber-900">
            One-time password{issued.length > 1 ? "s" : ""}: shown only now
          </p>
          <p className="text-xs text-amber-200/80 light:text-amber-900/80">
            Give each person their own password privately. They must choose a new one when they first sign in.
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-muted hover:text-ink">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="max-h-64 overflow-auto rounded-lg border border-line bg-surface">
        <table className="w-full text-left text-xs">
          <tbody className="divide-y divide-line">
            {issued.map((i) => (
              <tr key={i.email}>
                <td className="px-3 py-1.5 text-ink">{i.fullName}</td>
                <td className="px-3 py-1.5 text-muted">{i.email}</td>
                <td className="px-3 py-1.5 font-mono text-ink">{i.password}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        onClick={download}
        className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-on-brand hover:opacity-90"
      >
        <Download className="h-3.5 w-3.5" />
        Download as CSV
      </button>
    </div>
  );
}
