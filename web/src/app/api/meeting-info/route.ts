// POST /api/meeting-info  { room }  ->  { exists, title?, kind? }
// Lets the join screen show the meeting's name and type before joining.
// Reveals nothing secret: no participants, no keys.
import { ROOM_PATTERN, json, parseMeta, rooms } from "@/server/livekit";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const room = String(body.room ?? "");
  if (!ROOM_PATTERN.test(room)) return json({ exists: false });
  try {
    const [r] = await rooms().listRooms([room]);
    if (!r) return json({ exists: false });
    const meta = parseMeta(r.metadata);
    return json({ exists: true, title: meta.title, kind: meta.kind });
  } catch {
    return json({ error: "Could not reach the video server." }, 502);
  }
}
