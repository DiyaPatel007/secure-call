// POST /api/meetings  { title?, kind?: "lecture" | "meeting", waitingRoom? }  ->  { room, hostKey, title, kind }
// Creates a meeting (a LiveKit room) and returns the host key for the organiser.
import { config, defaultsFor, hostKeyFor, json, newRoomCode, rooms, type MeetingKind } from "@/server/livekit";

export async function POST(req: Request) {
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
  return json({ room, hostKey: hostKeyFor(room), title, kind });
}
