import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { QuizList } from "@/components/quizzes/QuizList";

export const instant = false;

export default async function CourseQuizzesPage({ params }: { params: Promise<{ courseId: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { courseId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access || !access.canAccess) redirect("/dashboard");
  return <QuizList courseId={courseId} canManage={access.canManage} />;
}
