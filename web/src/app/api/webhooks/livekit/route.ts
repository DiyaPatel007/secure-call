// POST /api/webhooks/livekit
// LiveKit calls this when people join or leave a room and when a room closes (configured in
// infra/livekit.yaml -> webhook). Every request is signed with the LiveKit API secret; unsigned or
// tampered requests are refused. Used for automatic attendance in live classes (lib/live-attendance.ts).
import { NextResponse } from "next/server";
import { WebhookReceiver } from "livekit-server-sdk";
import { markJoined, markLeft, markRoomFinished } from "@/lib/live-attendance";

export async function POST(req: Request) {
  const apiKey = process.env.LIVEKIT_API_KEY ?? "devkey";
  const apiSecret = process.env.LIVEKIT_API_SECRET ?? "dev-only-secret-change-me-before-deploying-0001";

  const receiver = new WebhookReceiver(apiKey, apiSecret);
  const body = await req.text();
  const authHeader = req.headers.get("authorization") ?? undefined;

  let event;
  try {
    event = await receiver.receive(body, authHeader);
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  const roomName = event.room?.name;
  if (!roomName) return NextResponse.json({ ok: true });
  const at = event.createdAt ? new Date(Number(event.createdAt) * 1000) : new Date();
  const participant = event.participant;

  try {
    if (event.event === "participant_joined" && participant) {
      // Someone in the waiting room is not in the class yet; the host's "admit" counts them.
      if (participant.attributes?.status !== "waiting") await markJoined(roomName, participant.identity, at);
    } else if (event.event === "participant_left" && participant) {
      await markLeft(roomName, participant.identity, at);
    } else if (event.event === "room_finished") {
      await markRoomFinished(roomName, at);
    }
  } catch (e) {
    console.error("livekit webhook failed", e);
    return NextResponse.json({ error: "Could not record attendance" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
