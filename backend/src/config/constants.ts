/** Hard business limits shared by the meetup services. */
export const MAX_PARTICIPANTS = 5;

/** Invite codes are CHAR(8) in the schema, matching docs/PLAN.md section 5. */
export const INVITE_CODE_LENGTH = 8;

/** How many times a colliding invite code is regenerated before giving up. */
export const INVITE_CODE_MAX_ATTEMPTS = 5;
