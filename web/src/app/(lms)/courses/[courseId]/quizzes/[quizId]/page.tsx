import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { QuizView } from "@/components/quizzes/QuizView";

export const instant = false;

export default async function QuizPage({ params }: { params: Promise<{ courseId: string; quizId: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { courseId, quizId } = await params;
  const access = await getCourseAccess(courseId, user);
  if (!access || !access.canAccess) redirect("/dashboard");
  return <QuizView quizId={quizId} />;
}
