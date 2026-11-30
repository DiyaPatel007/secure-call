import { NextResponse } from "next/server";

// A meeting invite link carries the end-to-end encryption key after "#key=". Anything saved in
// the LMS (posts, comments, assignments, materials, submissions) is stored on the server, so a
// key posted there would let the server decrypt that class. These routes refuse such content.

const KEY_IN_LINK = /[#&]key=[A-Za-z0-9_-]{16,}/;

export function containsMeetingKey(body: unknown): boolean {
  try {
    return KEY_IN_LINK.test(typeof body === "string" ? body : JSON.stringify(body ?? ""));
  } catch {
    return false;
  }
}

export function meetingKeyRejected() {
  return NextResponse.json(
    {
      error:
        "This text contains a meeting invite link with its secret key. Share meeting links outside the LMS " +
        "(class WhatsApp group or college email): anything posted here is stored on the server, which would break the encryption.",
    },
    { status: 400 },
  );
}
