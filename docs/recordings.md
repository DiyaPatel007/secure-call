# Recording meetings and lectures

## Why the host's browser records (not the server)

Meetings are end-to-end encrypted: the LiveKit server only forwards ciphertext, so a server-side
recorder (LiveKit Egress) would save unreadable bytes. The only places where the meeting exists
decrypted are the participants' browsers. So the **host's browser records**.

| Step | Where | What happens |
| --- | --- | --- |
| 1 | host browser | Host clicks **Record** (host only, signed in as faculty/staff/admin). |
| 2 | server | `POST /api/recordings` checks the host key, creates the row, sets `recording: true` in the room metadata. |
| 3 | every browser | A red **REC** badge (and a banner for non-hosts) appears, also for people who join later. |
| 4 | host browser | Draws the meeting on a 1280×720 canvas at 15 fps (screen share + speaker, or a camera grid), mixes all audio with the Web Audio API, encodes WebM (VP8 + Opus, ~1.5 Mbps) with `MediaRecorder`. |
| 5 | host → server | Every 10 s: `PUT /api/recordings/:id/chunks/:n`. Retries with back-off; a crash loses at most ~10 s. |
| 6 | host → server | Stop / leave / end meeting: `POST /api/recordings/:id/finish`. Closing the tab sends it with `sendBeacon`; if even that fails, the server finishes recordings silent for 10 minutes. |
| 7 | server | Joins the pieces, remuxes with `ffmpeg -c copy` (adds duration + index so players can seek; no re-encoding), stores `recordings/<id>/recording.webm`, deletes the pieces, notifies course members. |
| 8 | anyone allowed | **Recordings** page / course **Recordings** tab, player with seeking (HTTP Range), download. |

Implementation: `web/src/hooks/useRecorder.ts` (browser), `web/src/app/api/recordings/**` (API),
`web/src/lib/recordings/*` (access rules, processing), `web/src/lib/storage/*` (storage layer).

## Privacy and security

- The **live** meeting stays end-to-end encrypted. A **saved recording is not**: it is stored as
  normal video, readable by the server/storage and protected by LMS logins, like recordings in
  Google Classroom or Moodle. Everyone sees that the meeting is being recorded.
- Who can watch: course live class → everyone enrolled in the course (and admins); quick
  meeting → only the person who recorded it (and admins).
- Who can delete: the recorder, the course's teachers, admins. Students can't record.
- Recording start/stop/delete is written to the audit log.

## Storage: local disk now, cloud later

All files go through one interface (`web/src/lib/storage/index.ts`). Switching is configuration only:

| Setting | Meaning |
| --- | --- |
| `STORAGE_DRIVER=local` (default) | Files under `STORAGE_DIR` (`/app/data/storage`, the `lms_storage` Docker volume). Back the volume up. |
| `STORAGE_DRIVER=s3` | Any S3-compatible service: AWS S3, MinIO/SeaweedFS on campus, Cloudflare R2, Wasabi, Google Cloud Storage (interoperability). Set `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT` (non-AWS), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE=true` (MinIO/SeaweedFS). |
| `RECORDING_MAX_MB` | Size limit per recording (default 4096 MB; about 0.7 GB per hour). |

Moving existing recordings to the cloud: copy the `recordings/` folder from the volume into the
bucket with the same paths (e.g. `aws s3 sync`), then switch `STORAGE_DRIVER`. The database stores
only the key (`recordings/<id>/recording.webm`), not the location.

Tested: local disk, and S3 mode against a SeaweedFS S3 server (upload of pieces, final file in the
bucket, nothing on local disk, range reads, delete).

## Limits and notes for future work

- The host's laptop does the work: about 1.5 Mbps upload and some CPU while recording. Keep the
  meeting tab open (it may be in the background or behind other windows, but not closed).
- Recording is limited to 3 hours per recording; start a new one for longer sessions.
- WebM plays in Chrome, Edge and Firefox. For iPhone/Safari playback, a later step can convert to
  MP4 (`ffmpeg -c:v libx264`) in `lib/recordings/process.ts`.
- **Scaling (the 5,000-user project):** processing runs inside the web container after the response
  (`after()`); with many simultaneous recordings, move `finalizeRecording()` to a separate worker
  container fed by a queue (e.g. a `recordings` status poll or Redis), and use `STORAGE_DRIVER=s3`
  so several web containers share the same files.
