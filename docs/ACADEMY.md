# Sewsiness Academy

Free training that runs entirely on this platform: video courses, quizzes, certificates and live classes.
No Zoom, Meet, YouTube, Vimeo or course service is used. Files are stored and streamed by this app.

## What visitors get
- `/academy`: course catalogue, live classes, "continue where you left off" for returning learners.
- `/academy/<course>`: public course overview for visitors; signed-in studio members and Academy learners are redirected to the lesson player.
- `/academy/learn`: signed-in learning catalogue. `/academy/learn/<course>`: dedicated LMS lesson player.
- Video player: play/pause, seek, speed, captions, full screen, resume from where you stopped,
  keyboard shortcuts (Space or K, J and L for 10 seconds, M, C, F). Works with Range streaming, so seeking is instant.
- Quizzes are marked on the server. Correct answers are never sent to the browser before submitting.
- Finishing every lesson issues a certificate (PDF) with a number like `SEW-ABCD-EFGH`.
  Anyone can check it at `/academy/verify`.
- `/academy/me`: courses, progress, certificates, learning streak.
- Sign-in is an emailed 6-digit code (or one-tap link). No password.
- `/academy/live/<id>`: live class room with class chat, a Questions tab, countdown and calendar download.
- `/training` now redirects to `/academy#live`.

## Setup (once)
1. **Deploy.** The migration `db/migrations/036_academy.sql` runs by itself in the Railway pre-deploy step.
2. **Add a Volume** to the Railway service (for example mounted at `/data`) and set
   `MEDIA_DIR=/data/media`. Without a volume, uploaded videos are lost on every redeploy.
3. **Email must be configured** (Resend, SMTP or Apps Script; see `src/lib/mailer.ts`). Learners sign in with an
   emailed code, so no email provider means nobody can sign in.
4. Set `NEXT_PUBLIC_APP_URL` to your public address so the sign-in links in emails are correct.
5. Open `/admin/academy` (platform admin) and create the first course.

## Adding a course
`/admin/academy` > Courses > New course. Add lessons (video, reading or quiz), mark one lesson as a free preview
if you want visitors to try it, then **Publish**. Upload is in 4 MB pieces and resumes by itself if the connection drops.
You can reorder lessons, attach `.vtt` captions and upload a cover picture.

### Preparing a video (recommended for phone data)
```
ffmpeg -i input.mov -vf scale=-2:720 -c:v libx264 -crf 25 -preset slow \
       -c:a aac -b:a 96k -movflags +faststart lesson.mp4
```
`+faststart` lets playback begin before the whole file has downloaded. Accepted types: MP4, WebM (video, up to 2 GB), VTT (captions),
JPG/PNG/WebP (covers). The first bytes of every upload are checked, so a renamed file is rejected.

## Live classes: how they work, and what they are not
Create the session on `/admin/trainings` as before. On `/admin/academy` > **Live classroom**, set Delivery to
**On Sewsiness** and attach the session video.
- Before the start time: countdown. At the start time the class opens by itself for everyone.
- During the class everyone watches the same point in the video, can rewind but cannot skip ahead, and uses the chat.
  Learners can mark a message as a question. Open the room as the signed-in platform admin to pin, answer or hide messages and reply as host.
- Afterwards the same video is the replay.

**Honest limit:** this is a scheduled premiere with live chat, not a two-way camera call. A browser cannot broadcast live video
to many viewers without a media server, and a media server is a separate piece of infrastructure. If you later want a presenter on live camera,
the clean way is a self-hosted open-source media server (for example LiveKit) on your own host, plugged into the same room page.
Sessions can still use an outside link: set Delivery to "Outside link".

## Security notes
- Course videos need a signed-in learner (except lessons marked free preview). File ids alone are not enough; access is checked on every request.
- Sign-in codes: 15 minutes, 5 wrong tries, stored hashed; sessions are hashed in the database; cookies are HttpOnly.
- The sign-in request answers the same whether or not the email is known.
- Chat is rate limited. Admin routes require the platform admin session.
- Uploads: type decided by extension on the server, magic bytes checked, size limits per type, files stored under random names.

## Testing
`tests/academy-e2e.py` runs 58 checks against a running app and Postgres (uploads, ranges, sign-in, quizzes, certificates, live chat, permissions).

## Not included (good next steps)
- Adaptive streaming (HLS) and automatic video compression: needs ffmpeg on the server.
- Paid courses or per-course access rules (everything is free today).
- Certificate QR code.

## Academy staff accounts

Sign in as the main platform administrator and open `/admin/academy/staff` (Academy → Academy staff). Create an account with the person's name, email and a fixed role. Share the generated temporary password privately, and ask the person to change it after sign-in.

- **Academy Administrator**: `/admin`; official curriculum, courses, materials, assessments and existing certification tools. Academy administrators retain the ability to moderate grades and host live classes.
- **Academy Coordinator**: `/admin`; public training sessions, applications, participant allocations and attendance. Cannot author official curriculum or moderate grades.
- **Academy Assessor**: `/admin`; pending moderation and practical evidence, approve or return grades. Cannot author assessments or curriculum, issue certificates or manage training sessions.
- **Studio Trainer**: `/studio`; choose an active Academy-enabled studio with an eligible plan and available membership capacity when creating a new account. The existing studio Trainer role grades assigned apprentices and recommends curriculum changes. No platform administrator identity is created. The studio owner manages existing-account invitations, trainee assignments and ongoing membership access through Team.

The main administrator controls account creation, password resets and activation for delegated platform staff. Mixed/custom platform permissions remain managed in Admin team. Existing Academy administrator permissions are preserved; no additional database migration is needed.

## Official curriculum: scope and publication

Open Academy → Official curriculum as an Academy administrator.

- Choose **New programme**. Academy-wide is the default: one shared programme for eligible Academy-enabled studios, including those that join later. Select Specific studio if the programme is intended for a single studio.
- Enter a name such as START, RUN, GROW or Staff Work Tools, and save a draft. Return to Drafts to edit level, duration, description and competency units (learning outcomes and assessment criteria).
- Review the saved draft. Publication requires a level, duration and at least one named competency unit. Choose Publish programme and confirm. Drafts are not accessible through studio curriculum, materials, enrolments or assessments.
- Published curricula retain their current training and assessment workflows. Studio participants may browse suggested curriculum templates only. New apprenticeship assignments are limited to the studio’s own programmes; legacy global assignments remain accessible solely to enrolled trainees and their own studio managers. No existing records are deleted.
- Existing studio programmes retain their original scope. No curricula are automatically duplicated, published or moved. This workflow does not create a public course or change existing Academy access requirements.

Deployment requires the additive migration `20270131_academy_wide_curriculum.sql` before the matching application version. The migration preserves existing published records and places drafts in a restricted private table. Academy-wide published programmes and competency units use a null shop ID; trainee assignments, records and trainer feedback retain their actual studio IDs. The four programme names are examples, not preloaded curriculum content.

Regression checks:
- `node --experimental-strip-types --test tests/*.test.mjs`
- Embedded PostgreSQL integration (fresh test database, no production URL): install the pinned test-only PGlite into a temporary directory, then run with its absolute path:
  ```sh
  test_dir="$(mktemp -d)"
  npm install --prefix "$test_dir" --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.3.15
  PGLITE_MODULE="$test_dir/node_modules/@electric-sql/pglite" node tests/academy-curriculum-db.cjs
  ```

### Separate Academy and studio learning

Official online courses remain in the public Academy marketing catalogue, with existing intentional free previews. The signed-in Academy course library and My learning show courses explicitly enrolled by the authenticated learner only. A verified email or studio login is identity, not course admission: enrol in the specific course before viewing protected lessons, saving progress, submitting quizzes or retrieving lesson video/captions. Explicit self-enrolment in published free courses is the current application pathway; manual approval would be a separate admission policy. Existing enrolments are preserved. Studio curriculum and webinar pages do not list Academy courses; their old catalogue endpoint returns an empty list to cached clients. Studio owners and trainers may create tenant-scoped apprenticeships or copy approved suggested templates. Trainee selection cannot assign official Academy-wide programmes. Existing legacy shared programme assignments, assessments and certificates remain intact and are not available to other studios. Programme changes are restricted once a curriculum is in use.

### Learning workspace and account boundaries

The Curriculum and Webinars & training course links now point directly to `/academy/learn/<course>`, not the public course overview. The LMS has its own responsive Sewsiness Academy header, course catalogue, My learning and Back to studio navigation. Existing learner sessions resume their first incomplete lesson; the course page, learner sign-in and My learning stay in the LMS. An authenticated studio owner, staff member, trainer or trainee enters the LMS directly using their existing studio session. No second account registration or email code is required. The server creates or resumes a learner identity tied to the immutable studio user ID, never to the supplied email address.

Public visitors retain the existing public catalogue, overview, free previews and email-code sign-in. The LMS honours the existing studio role/platform catalogue controls and lists the learner’s own published enrolled courses only. Free individual course enrolment, lesson progress, quizzes, learner profile and live chat remain available without a paid studio subscription; the narrowly scoped proxy exception does not apply to studio apprenticeship operations, allocations, materials, trainers' grading or other paid tools.

Migration `20270201_studio_academy_identity.sql` must run before the updated app serves requests. It adds a distinct, unique studio-user link and authentication kind to learner records, retaining every existing email-based learner and its progress. An existing verified public learner record with the same email is intentionally not silently merged or claimed by a studio account; access remains available via its original verified public session. A studio identity never receives an independent email-code session, and its access ends when its studio session or active membership is revoked. Public approved training allocations remain restricted to verified public email sessions; studio credentials alone cannot claim email-address-based admissions or trainer-only materials.

### Course completion and certificate evidence (prospective)

Existing certificate numbers, award dates and historical documents remain valid. New online course awards distinguish a **course participation certificate** (no quizzes) from **assessed course completion** (all published course quizzes have server-observed passing attempts). Neither represents an independently assessed practical trade competency or accredited qualification. Reading completion is the learner’s acknowledgement. New video completion requires ready video media, known lesson duration and server-bounded forward viewing progress; a client completion flag or seek is not sufficient. The observed progress supports participation only, not proof of attention, comprehension or identity. Videos without stored duration must have their duration and ready media corrected by the Academy administrator before they can be newly completed. Historical completion markers are retained and previous certificates are not reclassified. The public certificate verifier and downloadable PDF show the new award kind, while legacy wording remains unchanged.
