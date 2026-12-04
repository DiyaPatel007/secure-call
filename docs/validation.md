# Validation report

Environment for the results below (26 Nov 2026): Windows 11, Docker Desktop, LiveKit
v1.13.11, livekit-client 2.25.0, Chromium 156, all participants as tabs on one machine using
the synthetic **test pattern** (640×360, 30 fps) because the test browser had no camera.
Re-run these with real webcams and microphones for the final report.

## 1. Stage-by-stage functional results

| Stage | Test | Result |
| --- | --- | --- |
| 1 | LiveKit via Docker, join from meet.livekit.io, twice incl. full restart | ✅ |
| 2 | Own app + token service, 2 tabs, leave | ✅ both see each other; leave updates the grid |
| 3 | 3 participants; a tab reloads mid-call; duplicate name | ✅ grid adapts; reload noticed in under 3 s; old tab gets "Someone joined with the same name" |
| 4 | Passthrough worker | ✅ 291 frames sent / 184 received through the worker, 0 dropped, video unchanged |
| 5 | AES-256-GCM, fixed test key | ✅ decrypts, 0 dropped, same safety code in both tabs |
| 5 | XChaCha20-Poly1305 (libsodium WASM) | ✅ decrypts, 0 dropped |
| 5 | Wrong key ("mallory") | ✅ different safety code; all 122 of mallory's received frames rejected with *"ciphertext cannot be decrypted using that key"*; tiles show "can't decrypt"; others unaffected |
| 6 | Invite link (fragment key) for a late joiner | ✅ same safety code; key removed from address bar; token requests contain only `room` and `identity` |
| 7/8 | 4 encrypted participants, one leaves, a new one joins (receiver reuse) | ✅ all decrypt; newcomer's 568 sent frames all encrypted (0 failures) |
| — | Production build (`next build` + `next start`) with XChaCha20 | ✅ worker and WASM load; dev debug hook absent |

## 2. Security: is the server really blind?

Evidence 1, **bytes on the wire** (Diagnostics panel, "bytes in / bytes out"). Sender, AES-GCM:

```
before encryption: b1 15 00 03 1c 24 0c 2c 2c 44 cc 24 40 09 20 00 37 12 29 7f ...
after  (to SFU):   b1 15 00 90 69 b8 10 f7 dc 9c 80 6f dc 55 03 bf a7 54 59 e7 ...
                   └ clear VP8 header (3 bytes) ┘ └──────── ciphertext ────────┘
```

Evidence 2, **eavesdropper demo**: a participant that joins without the key receives exactly
what the SFU forwards and hands it to the video decoder. The result is unrecognisable block noise
instead of the test pattern.

Evidence 3, **tampering / wrong key**: frames encrypted under another key fail the
authentication tag and are dropped (stage 5 row above).

### How to reproduce with Wireshark and chrome://webrtc-internals

1. `chrome://webrtc-internals`: open it before joining. Under the peer connection, the
   `outbound-rtp` codec is VP8 and the byte counters grow by about 30 bytes per frame more than
   in "Off" mode (the 16-byte tag + 12-byte nonce + 2-byte trailer).
2. Wireshark on the loopback adapter (install Npcap with loopback support), filter `udp.port >= 50000 && udp.port <= 50050`.
   Packets are SRTP (already encrypted by WebRTC). That proves hop encryption only. The E2EE proof is
   what the **server** can see after removing SRTP, which is what the eavesdropper demo shows:
   a LiveKit participant (like a recorder or the SFU itself) cannot decode the video.
3. Optional stronger proof: run LiveKit Egress to record the room; the recording is noise.

## 3. Performance

Average and worst crypto time per frame, measured inside the worker (Diagnostics panel):

| Cipher | Encrypt avg | Decrypt avg | Worst single frame |
| --- | --- | --- | --- |
| AES-256-GCM (WebCrypto, hardware AES) | 0.22 ms | 0.26 ms | 0.9 ms |
| XChaCha20-Poly1305 (libsodium WASM) | 0.46 ms | 0.20 ms | 4.1 ms |

At 30 fps a frame arrives every 33 ms, so crypto uses under 1.5% of that budget.

**Main-thread blocking**: long tasks (>50 ms) on the main thread during encrypted calls: **0**
(PerformanceObserver "longtask", shown in Diagnostics). The only long task seen was a single
55 ms task during page start-up, before joining.

## 4. Network

With the test pattern (low-detail content, so low bitrates):

| Participants | Mode | Upload | Download |
| --- | --- | --- | --- |
| 2 | passthrough | 84 kbps | 92 kbps |
| 2 | AES-GCM | 113 kbps | 125 kbps |
| 2 | XChaCha20 | 121 kbps | 131 kbps |

The SFU model means **upload stays constant** as people join (one stream up), while **download
grows linearly** (one stream per other participant). E2EE overhead is 30 bytes per frame
(≈ 7 kbps at 30 fps per stream) and does not change with participant count.
To fill in for the report: repeat with 2, 3, 4, 6 participants using real cameras and use
**Export log (JSON)**, which records upload/download per second.

## 5. Classroom version (Secure Class), functional tests

Same environment, test-pattern cameras, all with AES-256-GCM E2EE.

| Feature | Test | Result |
| --- | --- | --- |
| API | Create class; host token; student token; unknown class; empty name; bad code; fake host key | ✅ 200 / host / waiting; 404; 400; 400; **403** |
| Waiting room | 2 students join; professor sees "2 people want to join"; **Admit all** | ✅ students see "Asking to join…", then enter the class |
| Defaults | Students join with camera and mic off; professor with both on | ✅ |
| E2EE | Students see the professor's camera and screen share decrypted | ✅ |
| Raise hand | Student raises hand; professor sees it on the tile and in "Raised hands"; professor lowers it | ✅ |
| Chat | Student message arrives decrypted at professor; unread badge | ✅ |
| Screen share | Presenter layout (screen large + tile strip) for professor and students | ✅ |
| Remove | Two-step "Remove?" → student sees "You were removed from the class" | ✅ |
| Production stack | Caddy + LiveKit + app container (`docker-compose.prod.yml`), class through `http://localhost` | ✅ encrypted call works; dev debug hook absent |

## 6. Load test: 300 participants (server side)

Tool: LiveKit's official load tester (`lk load-test`, livekit-cli v2.20.1) against the **production
stack**, simulating a lecture: 2 video publishers (camera + screen, VP8 simulcast, "high"),
2 audio publishers, N subscribers in "speaker" layout, ramp 10–15 joins/s.

The simulated clients don't run our E2EE, but that doesn't change the server's work: the SFU
forwards the same packets either way (+30 bytes per frame).

| Participants | Subscriptions OK | Server CPU (LiveKit) | Server RAM | Delivered | Packet loss |
| --- | --- | --- | --- | --- | --- |
| 104 | 400 / 400 | ≈ 1.5 cores | ≈ 0.3 GB | 239 Mbps (2.4 Mbps per student) | **0 %** |
| 304 | 1200 / 1200 | ≈ 2.3 cores | ≈ 0.9 GB | 143 Mbps (0.48 Mbps per student) | 16.3 % |

**Interpretation (honest):** at 304 participants every subscription succeeded with 0 errors, and LiveKit
itself used only ~2.3 of 16 cores. But the *same laptop* also ran all 300 simulated clients and the
browsers, and the machine as a whole was at **82 % CPU**. The loss and lower bitrate are most likely
the load generator being starved, not the server. A conclusive test needs the load generator on a
**second machine** (or run it from a few student laptops). On the college server, plan for:

- **CPU/RAM:** 8 vCPU / 8 GB is comfortable for one 300–350 person class.
- **Bandwidth:** ≈ 1.5–2.5 Mbps per student for camera + screen → **450–750 Mbps** for 300 students.
  This is the real limit; ask the college for a ≥ 1 Gbps uplink.

Reproduce (on the server, after `docker compose -f docker-compose.prod.yml up -d`):

```bash
docker run --rm --network container:infra-livekit-1 livekit/livekit-cli:v2.20.1 load-test \
  --url ws://127.0.0.1:7880 --api-key $LIVEKIT_API_KEY --api-secret $LIVEKIT_API_SECRET \
  --room <a class code created via the app> --video-publishers 2 --audio-publishers 2 \
  --subscribers 300 --video-codec vp8 --num-per-second 15 --layout speaker --duration 100s
```

## 6b. Meeting types (general meetings + lectures)

After the app was generalised from "classes" to all institutional meetings (§5 used the earlier
"Secure Class" naming; routes are now `/m/<code>` and `/api/meetings`):

| Test | Result |
| --- | --- |
| Create **Meeting**; `/api/meeting-info` returns title + type | ✅ `{"exists":true,"title":"CSE faculty meeting","kind":"meeting"}` |
| Participant join screen shows title/type, camera **on**, mic **off** | ✅ |
| Participant joins a Meeting directly (no waiting room) and sees a **Present** button | ✅ |
| Participant presents; host sees the encrypted screen share | ✅ |
| Host turns off **Everyone can share screen** | ✅ presentation stops, button disappears, permissions become camera + microphone |
| Create **Lecture**: participant token | ✅ waiting = true, `canSubscribe` = false until admitted; host not waiting |
| Meeting participant token | ✅ sources = camera, microphone, screen_share, screen_share_audio |

## 6c. Encryption bypass check (Chrome late attach)

Frames counted through the E2EE worker in 3 seconds, with the transform attached when the
sender/receiver is created ("early") versus after the connection was negotiated ("late"):

| Direction | Early | Late |
| --- | --- | --- |
| Sending | 134 frames | **0** |
| Receiving | 156 frames | **0** |

A late attach raises no error, yet Chrome never calls the worker, so plain video would leave while
the interface says "encrypted". The app therefore attaches the transform at creation, exactly once
per stream, and the Diagnostics panel shows per-stream frame counts so any bypass is visible.

## 6d. LMS and access control

Scripted API tests (real HTTP requests with separate admin, two faculty and several student
sessions) plus browser walkthroughs, Dec 2026:

| Test | Result |
| --- | --- |
| Full course flow: create course, enrol (single, bulk, cohort), announcement, comment, material, assignment, submission, grading, attendance | ✅ |
| Faculty A opens, edits or grades Faculty B's course | ✅ refused (403/404) |
| Student opens a course they are not enrolled in, or another student's submission | ✅ refused |
| Student creates a meeting (`POST /api/meetings`) or starts a recording | ✅ refused (403) |
| Score above an assignment's maximum | ✅ rejected (was accepted before the fix) |
| CSV import: each user gets a different one-time password; duplicates skipped and counted correctly | ✅ (all imported users shared one default password before the fix) |
| First sign-in with a one-time password forces `/change-password`; weak passwords and passwords containing the name are refused | ✅ |
| Admin password reset signs the user out everywhere | ✅ |
| Login `?next=https://evil.example` | ✅ stays on the site (open redirect fixed) |
| Post a meeting invite link (`#key=…`) in the stream, a comment, an assignment, a material or a submission | ✅ refused with an explanation |
| After running live classes and recordings, search a full database dump for meeting keys | ✅ none found |
| Sign-ins, failed sign-ins and admin actions appear in `/admin/security` | ✅ |

## 6e. Recording and storage

| Test | Result |
| --- | --- |
| Host records a 2-person call with screen share; stop; open the player | ✅ file ready a few seconds after stopping; `ffprobe` shows duration and index; seeking works |
| Participants see the **Recording** label (including someone joining later) | ✅ |
| Host ends the meeting while recording | ✅ recording finalised and saved |
| Tab closed mid-recording / no stop request | ✅ `sendBeacon` finish; otherwise finalised automatically after 10 minutes |
| Recorder produced no data at first (audio paused because it was not started by a click) | Fixed: audio starts on the click; the host is warned if no data arrives |
| Course recording visible to enrolled students, hidden from others; delete by recorder/teacher/admin only | ✅ |
| Same flow with `STORAGE_DRIVER=s3` against an S3-compatible server (SeaweedFS in Docker) | ✅ upload, playback with seeking, delete |

## 6f. Code checks

After every change: TypeScript type check (`tsc --noEmit`), ESLint, and a full production Docker build
of the web image, all clean. Browser checks of every page in light and dark mode.

## 6g. Uploads, quizzes, notes and progress

A scripted end-to-end test (`63` checks, real HTTP requests with a teacher and two student sessions on a
fresh test course, Dec 2026), plus browser walkthroughs:

| Test | Result |
| --- | --- |
| Teacher attaches files to a material and an assignment; student downloads them byte-for-byte | ✅ |
| Upload an `.html` file | ✅ refused (415) |
| Download headers: `nosniff`, `Content-Security-Policy: sandbox`, non-PDF/image files as attachments | ✅ |
| Student B lists, downloads or deletes student A's submission file; a student adds material files; an outsider opens course files | ✅ refused |
| Quiz with an invalid answer index, or created by a student | ✅ refused |
| Draft quiz hidden from students; publishing notifies them | ✅ |
| Quiz attempt: questions arrive without answers, answers autosave, submit marks 3/4 correctly | ✅ |
| Extra attempt beyond the limit; resubmitting a finished attempt; another student submitting it | ✅ refused |
| Correct answers hidden while attempts remain, shown once none are left | ✅ |
| Teacher changes questions after an attempt | ✅ questions kept, settings saved |
| Another student reads or edits someone's note, or links a note to a course they are not in | ✅ refused |
| Note containing a meeting key (`#key=…`) | ✅ refused |
| Progress page: points match the rules (on-time work + quiz score), rank, badge; leaderboard shows "First L." only (browser) | ✅ |
| Deleting the course removes all its stored files | ✅ |
| All new pages load for teacher and student (classwork, quizzes, quiz editor, notes, progress) | ✅ |

## 6h. Automatic attendance and teacher analytics

A scripted test (`31` checks, real HTTP requests and webhooks signed with the LiveKit key, Dec 2026) and one
run with the real LiveKit server and browsers:

| Test | Result |
| --- | --- |
| Webhook without a signature, or signed with the wrong secret | ✅ refused (401) |
| Token for a signed-in student of the course while its class is live | ✅ identity `u_<userId>` |
| Token for a signed-out guest or a signed-in student of another course | ✅ random identity, never counted |
| Student joins within 10 minutes / after 10 minutes | ✅ present / late |
| Student still in the waiting room | ✅ not counted until admitted |
| Repeated join report; leave and rejoin | ✅ one record, status kept, time in class adds up |
| Teacher (host) joins, non-member joins | ✅ ignored |
| Earlier manual "absent", then the student joins late | ✅ changed to late |
| Room finished | ✅ open records closed with their time, session `ended_at` set; later joins ignored |
| Student reads the register | ✅ sees only their own record |
| Teacher opens analytics; student or outsider opens the analytics address | ✅ shown / student redirected to Progress / outsider refused |
| Analytics content: student with 2 missing assignments flagged, 80 % average shown, live class with time in class, CSV download | ✅ |
| **Real run:** signed-in student opens the class link → waits → host admits → present; leaves after 29 s (real LiveKit webhook) → duration 29 s; host ends → session ended | ✅ |

The 63-check regression test of section 6g still passes, and `tsc` and `eslint` are clean.

## 7. Known gaps to test with real devices

- Microphone audio (Opus, 1-byte clear header) was not exercised: the test browser blocks
  microphones. Test with two laptops or two Chrome profiles.
- Real camera and real screen sharing (`getDisplayMedia`) under E2EE; the test browser blocks both,
  so the test pattern stood in for them.
- Professor "Mute" / "Mute all" (needs real microphones to have something to mute).
- Firefox and Safari (both support `RTCRtpScriptTransform`).
- Many *real* encrypted browsers at once (e.g. a 20–30 student rehearsal) and a real NAT/firewall
  path through TURN, on the college server.
