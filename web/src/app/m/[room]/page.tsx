import { Suspense } from "react";
import { MeetingFromUrl } from "./MeetingFromUrl";

// The meeting code comes from the URL, which is only known at request time, so the
// client part streams in inside a Suspense boundary (required by Next.js 16).
export default function MeetingPage() {
  return (
    <Suspense fallback={null}>
      <MeetingFromUrl />
    </Suspense>
  );
}
