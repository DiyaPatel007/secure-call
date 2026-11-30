// POST /api/meetings  { title?, kind?: "lecture" | "meeting", waitingRoom? }  ->  { room, hostKey, title, kind }
// Creates a meeting (a LiveKit room) and returns the host key for the organiser.
// Only signed-in faculty, staff and admins may create meetings; anyone with an invite
// link can still join one (joining goes through /api/token, which needs no account).
import { config, defaultsFor, hostKeyFor, json, newRoomCode, rooms, type MeetingKind } from "@/server/livekit";
import { getCurrentUser } from "@/lib/auth/session";
import { logAudit } from "@/lib/audit";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return json({ error: "Sign in to create a meeting." }, 401);
  if (user.role === "student") return json({ error: "Only faculty and staff can create meetings." }, 403);
  if (user.mustChangePassword) return json({ error: "Change your password first (open the LMS dashboard)." }, 403);

  const body = await req.json().catch(() => ({}));
  const kind: MeetingKind = body.kind === "meeting" ? "meeting" : "lecture";
  const title = typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 80) : kind === "lecture" ? "Lecture" : "Meeting";
  const meta = defaultsFor(kind, title);
  if (typeof body.waitingRoom === "boolean") meta.waitingRoom = body.waitingRoom;
  const room = newRoomCode();

  try {
    await rooms().createRoom({
      name: room,
      maxParticipants: config.maxParticipants(),
      emptyTimeout: 60 * 60, //   keep an unused meeting for 1 h after creating it
      departureTimeout: 5 * 60, // keep it 5 min after the last person leaves (rejoin grace)
      metadata: JSON.stringify(meta),
    });
  } catch (e) {
    console.error("createRoom failed", e);
    return json({ error: "Could not reach the video server." }, 502);
  }
  await logAudit({ actorId: user.id, action: "meeting.create", targetType: "meeting", targetId: room, metadata: { kind, title }, req });
  return json({ room, hostKey: hostKeyFor(room), title, kind });
}
