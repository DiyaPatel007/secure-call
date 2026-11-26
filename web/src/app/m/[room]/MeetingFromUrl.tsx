"use client";

import { useParams } from "next/navigation";
import { MeetingRoom } from "@/components/meeting/MeetingRoom";

export function MeetingFromUrl() {
  const { room } = useParams<{ room: string }>();
  return <MeetingRoom key={room} roomCode={room} />;
}
