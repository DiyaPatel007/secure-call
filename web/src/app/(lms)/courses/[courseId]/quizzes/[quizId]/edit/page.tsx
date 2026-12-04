import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { QuizEditor } from "@/components/quizzes/QuizEditor";

export const instant = false;

export default async function EditQuizPage({ params }: { params: Promise<{ courseId: string; quizId: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { courseId, quizId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access?.canManage) redirect(`/courses/${courseId}/quizzes/${quizId}`);
  return <QuizEditor courseId={courseId} quizId={quizId} />;
}
