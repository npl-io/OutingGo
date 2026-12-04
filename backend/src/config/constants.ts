/** Hard business limits shared by the meetup services. */
export const MAX_PARTICIPANTS = 5;

/** Invite codes are CHAR(8) in the schema, matching docs/PLAN.md section 5. */
export const INVITE_CODE_LENGTH = 8;

/** How many times a colliding invite code is regenerated before giving up. */
export const INVITE_CODE_MAX_ATTEMPTS = 5;

/** Candidates returned by POST /meetups/:id/recommend when topN is omitted. */
export const RECOMMEND_DEFAULT_TOP_N = 10;

/** Upper bound for the topN request field. */
export const RECOMMEND_MAX_TOP_N = 20;

/** Pinned members needed before a recommendation can run. */
export const RECOMMEND_MIN_MEMBERS = 2;
