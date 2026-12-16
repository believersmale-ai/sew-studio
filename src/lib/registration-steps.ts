/** Check only the steps already visited. On final submit this checks all
 * steps in reading order and returns the earliest error for navigation.
 */
export function firstInvalidRegistrationStep(current:number, validate:(step:number)=>string|null):{step:number;message:string}|null {
  for(let step=0;step<=current;step++){
    const message=validate(step);
    if(message)return {step,message};
  }
  return null;
}
