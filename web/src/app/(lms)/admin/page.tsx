import { redirect } from "next/navigation";

// "Admin" in the main menu opens the first admin section.
export default function AdminIndexPage() {
  redirect("/admin/courses");
}
