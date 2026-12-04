// POST /api/moderate  { room, hostKey, action, identity?, enabled? }
// Host-only actions. The host key is checked on every request.
import { TrackSource } from "livekit-server-sdk";
import { isHost, json, parseMeta, participantPermission, rooms } from "@/server/livekit";
import { markJoined } from "@/lib/live-attendance";

type Action =
  | "admit"
  | "admitAll"
  | "deny"
  | "remove"
  | "mute"
  | "muteAll"
  | "lowerHand"
  | "lowerAllHands"
  | "setWaitingRoom"
  | "setEveryoneCanShare"
  | "end";

const NEEDS_LIST: Action[] = ["admitAll", "muteAll", "lowerAllHands", "setEveryoneCanShare"];

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const room = String(body.room ?? "");
  const action = body.action as Action;
  const identity = typeof body.identity === "string" ? body.identity : "";
  if (!isHost(room, body.hostKey)) return json({ error: "Only the host can do that." }, 403);

  const svc = rooms();
  try {
    const [lkRoom] = await svc.listRooms([room]);
    if (!lkRoom) return json({ error: "This meeting has ended." }, 404);
    const meta = parseMeta(lkRoom.metadata);
    const participants = NEEDS_LIST.includes(action) ? await svc.listParticipants(room) : [];
    const others = participants.filter((p) => p.attributes?.role !== "host");
    // Being let in from the waiting room is when a student joins the class (automatic attendance).
    const admit = async (id: string) => {
      await svc.updateParticipant(room, id, { attributes: { status: "admitted" }, permission: participantPermission(meta) });
      await markJoined(room, id).catch((e) => console.error("attendance on admit failed", e));
    };

    switch (action) {
      case "admit":
        await admit(identity);
        break;
      case "admitAll":
        await Promise.all(others.filter((p) => p.attributes?.status === "waiting").map((p) => admit(p.identity)));
        break;
      case "deny":
      case "remove":
        await svc.removeParticipant(room, identity);
        break;
      case "mute": {
        const p = await svc.getParticipant(room, identity);
        await Promise.all(
          p.tracks
            .filter((t) => t.source === TrackSource.MICROPHONE && !t.muted)
            .map((t) => svc.mutePublishedTrack(room, identity, t.sid, true)),
        );
        break;
      }
      case "muteAll":
        await Promise.all(
          others.flatMap((p) =>
            p.tracks
              .filter((t) => t.source === TrackSource.MICROPHONE && !t.muted)
              .map((t) => svc.mutePublishedTrack(room, p.identity, t.sid, true)),
          ),
        );
        break;
      case "lowerHand":
        await svc.updateParticipant(room, identity, { attributes: { hand: "" } });
        break;
      case "lowerAllHands":
        await Promise.all(
          others.filter((p) => p.attributes?.hand).map((p) => svc.updateParticipant(room, p.identity, { attributes: { hand: "" } })),
        );
        break;
      case "setWaitingRoom":
        await svc.updateRoomMetadata(room, JSON.stringify({ ...meta, waitingRoom: !!body.enabled }));
        break;
      case "setEveryoneCanShare": {
        const next = { ...meta, everyoneCanShare: !!body.enabled };
        await svc.updateRoomMetadata(room, JSON.stringify(next));
        // Apply to everyone already admitted. Turning it off also stops any screen they share.
        await Promise.all(
          others
            .filter((p) => p.attributes?.status !== "waiting")
            .map((p) => svc.updateParticipant(room, p.identity, { permission: participantPermission(next) })),
        );
        break;
      }
      case "end":
        await svc.deleteRoom(room);
        break;
      default:
        return json({ error: "Unknown action." }, 400);
    }
  } catch (e) {
    console.error(`moderate ${action} failed`, e);
    return json({ error: "The video server rejected that action." }, 502);
  }
  return json({ ok: true });
}
