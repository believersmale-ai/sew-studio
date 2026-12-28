/** Browser positions are untrusted. Bound the recorded participation to elapsed
 * server time (including the player's supported maximum 2x speed) and forward
 * position movement. This is participation evidence, not proof of attention. */
export function videoObservation(input: {
  duration: number; position: number; priorPosition: number|null;
  priorObservedAt: Date|null; now: Date; priorSeconds: number; requestedCompletion: boolean;
  mediaReady: boolean;
}) {
  const duration=Math.max(0, Math.floor(input.duration||0));
  const position=Math.min(duration||86400,Math.max(0,Math.round(input.position||0)));
  const elapsed=input.priorObservedAt? Math.max(0,(input.now.getTime()-input.priorObservedAt.getTime())/1000):0;
  const forward=input.priorPosition===null?0:Math.max(0,position-input.priorPosition);
  // A long gap never credits a large skipped segment or an idle session.
  const credit=duration&&input.mediaReady&&elapsed<=30 ? Math.min(forward, Math.floor(elapsed*2)) : 0;
  const participationSeconds=Math.min(duration||86400,Math.max(0,input.priorSeconds)+credit);
  const threshold=Math.ceil(duration*0.9);
  const complete=!!(input.requestedCompletion&&input.mediaReady&&duration>0&&position>=threshold&&participationSeconds>=threshold);
  return {position,participationSeconds,complete};
}
