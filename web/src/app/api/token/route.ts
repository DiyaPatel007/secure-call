// POST /api/token  { room, name, hostKey? }  ->  { token, url, identity, role, title, kind, waiting }
// Note: the E2EE meeting key is never sent here. It stays in the browser (URL fragment).
import { getCurrentUser } from "@/lib/auth/session";
import { getCourseAccess } from "@/lib/auth/course-access";
import { liveClassForRoom, memberIdentity } from "@/lib/live-attendance";
import {
  ROOM_PATTERN,
  cleanName,
  config,
  defaultsFor,
  isHost,
  json,
  makeToken,
  newIdentity,
  parseMeta,
  publicWsUrl,
  rooms,
} from "@/server/livekit";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const room = String(body.room ?? "");
  const name = cleanName(body.name);
  if (!ROOM_PATTERN.test(room)) return json({ error: "That meeting link isn't valid." }, 400);
  if (!name) return json({ error: "Please enter your name." }, 400);

  const host = isHost(room, body.hostKey);
  let lkRoom;
  try {
    [lkRoom] = await rooms().listRooms([room]);
    // A meeting that ended (or timed out) can only be reopened by its host.
    if (!lkRoom) {
      if (!host) return json({ error: "This meeting hasn't started yet, or it has ended." }, 404);
      lkRoom = await rooms().createRoom({
        name: room,
        maxParticipants: config.maxParticipants(),
        departureTimeout: 5 * 60,
        metadata: JSON.stringify(defaultsFor("meeting", "Meeting")),
      });
    }
  } catch (e) {
    console.error("room lookup failed", e);
    return json({ error: "Could not reach the video server." }, 502);
  }

  const meta = parseMeta(lkRoom.metadata);
  if (lkRoom.maxParticipants && lkRoom.numParticipants >= lkRoom.maxParticipants) {
    return json({ error: "This meeting is full." }, 409);
  }

  const role = host ? "host" : "participant";
  const waiting = !host && meta.waitingRoom;
  const identity = (!host && (await courseMemberIdentity(room))) || newIdentity(host ? "host" : "p");
  const token = await makeToken({ room, identity, name, role, waiting, meta });

  return json({ token, url: publicWsUrl(req), identity, role, title: meta.title, kind: meta.kind, waiting });
}

// A signed-in member of the course joining its live class is identified by their user id, so that
// LiveKit's join/leave reports can be turned into attendance. Everyone else gets a random identity.
async function courseMemberIdentity(room: string): Promise<string | null> {
  try {
    const user = await getCurrentUser();
    if (!user) return null;
    const live = await liveClassForRoom(room);
    if (!live || live.live.status !== "live") return null;
    const access = await getCourseAccess(live.live.courseId, user);
    return access?.canAccess ? memberIdentity(user.id) : null;
  } catch {
    return null;
  }
}
