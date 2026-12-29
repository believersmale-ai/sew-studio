/** Password-reset policy is separate from ordinary team editing permissions. */
export type TeamResetTarget = {
  id: string;
  role: string;
  manual?: boolean;
};

export function canOfferTeamPasswordReset(isOwner: boolean, ownerId: string | undefined, member: TeamResetTarget): boolean {
  return isOwner && !!ownerId && member.id !== ownerId && !member.manual &&
    ["staff", "trainer", "trainee"].includes(member.role);
}

/** Server-side checks additionally require an active, exclusive studio identity. */
export function canResetTeamCredential(target: {
  active: boolean;
  sameStudio: boolean;
  role: string;
  membershipRole: string;
  shared: boolean;
  hasCredential: boolean;
  protectedIdentity: boolean;
}): boolean {
  return target.active && target.sameStudio && target.role === target.membershipRole &&
    ["staff", "trainer", "trainee"].includes(target.role) &&
    !target.shared && !target.protectedIdentity && target.hasCredential;
}
