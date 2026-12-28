import { getLearner } from "@/lib/academy/auth";
import { afterLessonComplete } from "@/lib/academy/data";
import { videoObservation } from "@/lib/academy/completion-policy";
import { UUID, json } from "@/lib/academy/http";
import { getPool } from "@/lib/db/pool";

// Reading is self-attested participation; videos record bounded forward progress.
// Only the quiz route can mark a quiz complete.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const learner = await getLearner();
  if (!learner) return json({ error: "Please sign in." }, 401);
  if (req.headers.get("sec-fetch-site")==="cross-site") return json({error:"Invalid request."},400);
  const { id } = await params;
  if (!UUID.test(id)) return json({ error: "Lesson not found." }, 404);
  const b = await req.json().catch(() => ({}));
  const position = Math.max(0, Math.min(86400, Math.round(Number(b.position) || 0)));
  const client=await getPool().connect();
  let lessonCourseId:string|undefined;
  let complete=false;
  let alreadyCompleted=false;
  try {
    await client.query("begin");
    const {rows:[lesson]}=await client.query(
      `select l.course_id,l.kind,l.duration_seconds,length(trim(coalesce(l.body,'')))>0 as has_reading,
              coalesce(m.status='ready' and m.kind='video' and m.size_bytes>0,false) as media_ready
      from public.academy_lessons l join public.academy_courses c on c.id=l.course_id
      join public.academy_enrollments e on e.course_id=c.id and e.learner_id=$2
      left join public.academy_media m on m.id=l.media_id
      where l.id=$1 and c.published for share of e,l,c`,[id,learner.id]);
    if(!lesson){await client.query("rollback");return json({error:"Lesson not found."},404);}
    lessonCourseId=lesson.course_id;
    await client.query("insert into public.academy_progress(learner_id,lesson_id) values($1,$2) on conflict do nothing",[learner.id,id]);
    const {rows:[previous]}=await client.query("select *,clock_timestamp() as now from public.academy_progress where learner_id=$1 and lesson_id=$2 for update",[learner.id,id]);
    alreadyCompleted=!!previous.completed_at;
    let evidence:string|null=null;
    if(lesson.kind==="video"){
      const observed=videoObservation({duration:lesson.duration_seconds,position,priorPosition:previous.video_last_position_seconds,priorObservedAt:previous.video_last_observed_at,now:previous.now,priorSeconds:previous.video_participation_seconds,requestedCompletion:b.completed===true,mediaReady:lesson.media_ready});
      complete=observed.complete;
      evidence=complete?"video_participation":null;
      await client.query(`update public.academy_progress set position_seconds=$3,video_last_position_seconds=$3,video_last_observed_at=$4,
        video_participation_seconds=$5,completed_at=coalesce(completed_at,case when $6 then $4::timestamptz end),
        completion_evidence=coalesce(completion_evidence,$7),updated_at=$4 where learner_id=$1 and lesson_id=$2`,
        [learner.id,id,observed.position,previous.now,observed.participationSeconds,complete,evidence]);
    }else{
      complete=lesson.kind==="reading"&&lesson.has_reading&&b.completed===true;
      evidence=complete?"reading_acknowledgement":null;
      await client.query(`update public.academy_progress set position_seconds=$3,
        completed_at=coalesce(completed_at,case when $4 then now() end),
        completion_evidence=coalesce(completion_evidence,$5),updated_at=now() where learner_id=$1 and lesson_id=$2`,
        [learner.id,id,position,complete,evidence]);
    }
    await client.query("commit");
  }catch{await client.query("rollback");return json({error:"Could not save learning progress."},500);}
  finally{client.release();}
  const result=(complete||alreadyCompleted)&&lessonCourseId?await afterLessonComplete(learner.id,lessonCourseId):null;
  return json({ok:true,lessonCompleted:complete||alreadyCompleted,...(result??{})});
  const pool = getPool();
  const { rows } = await pool.query(
    `select l.course_id, l.kind from public.academy_lessons l join public.academy_courses c on c.id = l.course_id where l.id = $1 and c.published and exists(select 1 from public.academy_enrollments e where e.course_id=c.id and e.learner_id=$2)`, [id,learner.id]);
  const lesson = rows[0];
  if (!lesson) return json({ error: "Lesson not found." }, 404);
  const position = Math.max(0, Math.min(86400, Math.round(Number(b.position) || 0)));
  const complete = b.completed === true && lesson.kind !== "quiz"; // a quiz is finished only by passing it
  await pool.query(
    `insert into public.academy_progress (learner_id, lesson_id, position_seconds, completed_at) values ($1, $2, $3, case when $4 then now() end)
       on conflict (learner_id, lesson_id) do update set position_seconds = excluded.position_seconds, updated_at = now(),
         completed_at = coalesce(public.academy_progress.completed_at, excluded.completed_at)`, [learner.id, id, position, complete]);
  const result = complete ? await afterLessonComplete(learner.id, lesson.course_id) : null;
  return json({ ok: true, ...(result ?? {}) });
}
