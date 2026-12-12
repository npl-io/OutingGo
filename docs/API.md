# OutingGo API Reference

Base URL: `/api/v1`

## Conventions

### Authentication
Protected routes require a JWT in the `Authorization` header:
```http
Authorization: Bearer <token>
```

### Success Envelope
- Single resource: `{ "data": { "<resource>": { ... } } }` or `{ "data": { ... } }`
- Paginated list: `{ "data": [...], "meta": { "page": 1, "pageSize": 20, "total": 42 } }`
- Allowed `pageSize` values: `10`, `20`, `50`, `100` (default `20`).
- Delete actions with no payload return `204 No Content`.

### Error Envelope
All error responses follow one format (stack traces are omitted in production):
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input",
    "details": [
      { "field": "body.email", "message": "Invalid email address" }
    ]
  }
}
```

### Roles
- Account level: `ADMIN`, `MODERATOR`, `USER`
- Meetup level: `LEADER`, `MEMBER` (non-participants receive `404 MEETUP_NOT_FOUND` on meetup-scoped routes so private meetups are not leaked).

---

## Infrastructure

### `GET /api/v1/health`
Public health check verifying API and PostgreSQL connectivity.

- **200 OK**: `{ "data": { "status": "ok", "db": "up" } }`
- **503 Service Unavailable**: `{ "error": { "code": "DB_UNAVAILABLE", "message": "Database is down", "details": { "db": "down" } } }`

---

## Authentication

### `POST /api/v1/auth/register`
Public. Rate limited (`10` requests / 15 minutes per IP).

- **Body**:
  ```json
  {
    "email": "user@example.com",
    "password": "Password123",
    "fullName": "Nguyen Van A",
    "phone": "+84901234567"
  }
  ```
  `password`: min 8 chars, at least one letter and one digit. `phone` is optional (`8–20` digits, optional leading `+`).
- **201 Created**: `{ "data": { "user": { "id": 1, "email": "...", "fullName": "...", "phone": null, "avatarUrl": null, "role": "USER", "isActive": true, "createdAt": "..." } } }`
- **Errors**: `409 EMAIL_TAKEN`, `422 VALIDATION_ERROR`, `429 TOO_MANY_REQUESTS`

### `POST /api/v1/auth/login`
Public. Rate limited (`10` requests / 15 minutes per IP).

- **Body**: `{ "email": "user@example.com", "password": "Password123" }`
- **200 OK**: `{ "data": { "token": "<jwt>", "user": { ... } } }`
- A deactivated account gets the same `401 INVALID_CREDENTIALS` as a wrong password.
- **Errors**: `401 INVALID_CREDENTIALS`, `422 VALIDATION_ERROR`, `429 TOO_MANY_REQUESTS`

### `GET /api/v1/auth/me`
Requires `authenticate`.

- **200 OK**: `{ "data": { "user": { ... } } }`
- **Errors**: `401 UNAUTHENTICATED` (also for a token of a deactivated user), `401 INVALID_TOKEN`
---

## Categories & Venues

All endpoints in this section require `authenticate`.

### `GET /api/v1/categories`
Lists active categories sorted by name.

- **200 OK**: `{ "data": [{ "id": 1, "name": "Cafe", "slug": "cafe" }] }`

### `GET /api/v1/venues/districts`
Lists distinct sorted districts across active venues.

- **200 OK**: `{ "data": ["Bình Thạnh", "Quận 1", "Quận 3"] }`

### `GET /api/v1/venues`
Searches, filters, sorts, and paginates active venues (in active categories).

- **Query Parameters**:
  - `q`: case-insensitive match on venue name or address (max 100 chars; `%` and `_` escaped)
  - `categoryId`: positive integer
  - `district`: exact district label
  - `priceLevel`: comma-separated unique levels `1..4` (e.g. `1,2`)
  - `openAt`: 24h `HH:MM` (supports overnight hours where `closing_time < opening_time`)
  - `sort`: comma-separated `field:dir` (`name`, `district`, `priceLevel`, `createdAt`; `asc`/`desc`; max 3, no duplicates; default `name:asc`)
  - `page` (default `1`), `pageSize` (`10|20|50|100`, default `20`)
- **200 OK**: `{ "data": [Venue], "meta": { "page": 1, "pageSize": 20, "total": 156 } }`
- **Errors**: `401 UNAUTHENTICATED`, `422 VALIDATION_ERROR`

### `GET /api/v1/venues/:id`
Returns one active venue by ID.

- **200 OK**:
  ```json
  {
    "data": {
      "venue": {
        "id": 12,
        "name": "Highlands Coffee",
        "address": "10 Le Loi",
        "district": "Quận 1",
        "lat": 10.7769,
        "lng": 106.7009,
        "category": { "id": 1, "name": "Cafe", "slug": "cafe" },
        "priceLevel": 2,
        "openingTime": "07:00",
        "closingTime": "22:00",
        "phone": null,
        "description": null
      }
    }
  }
  ```
- **Errors**: `401 UNAUTHENTICATED`, `404 VENUE_NOT_FOUND`, `422 VALIDATION_ERROR`

---

## Meetups

All endpoints require `authenticate`. Meetup-scoped endpoints return `404 MEETUP_NOT_FOUND` to non-participants.

### `POST /api/v1/meetups`
Creates a meetup with the caller as `LEADER` and generates an 8-character invite code.

- **Body**: `{ "title": "Friday Dinner", "meetingTime": "2026-12-20T19:00:00+07:00", "categoryId": 1, "objective": "MIN_TOTAL" }` (`objective` optional: `MIN_TOTAL` | `MIN_SPREAD`)
- **201 Created**: `{ "data": { "meetup": MeetupDetails } }`
- **Errors**: `401 UNAUTHENTICATED`, `422 VALIDATION_ERROR`

### `GET /api/v1/meetups`
Lists meetups the authenticated user participates in, ordered by `meeting_time ASC`.

- **Query**: `status` (`OPEN|CONFIRMED|COMPLETED|CANCELLED`), `q` (title search, max 100 chars), `page`, `pageSize`
- **200 OK**: `{ "data": [MeetupSummary], "meta": { "page": 1, "pageSize": 20, "total": 3 } }`

### `POST /api/v1/meetups/join`
Joins an `OPEN` meetup by invite code (max 5 participants total, enforced inside a transaction). Rate limited (`30` requests / 15 minutes per IP).

- **Body**: `{ "inviteCode": "ABCD2345" }` (trimmed and uppercased)
- **200 OK**: `{ "data": { "meetup": MeetupDetails } }`
- **Errors**: `404 INVITE_NOT_FOUND`, `409 MEETUP_NOT_OPEN`, `409 ALREADY_MEMBER`, `409 MEETUP_FULL`, `422 VALIDATION_ERROR`, `429 TOO_MANY_REQUESTS`

### `GET /api/v1/meetups/:id`
Returns meetup details for a participant. Each `participants[]` entry has `hasLocation: boolean` and `location: { "lat": number, "lng": number } | null` (that member's pinned start). `myLocation` is the caller's own pin.

**Location visibility:** pinned locations are visible to members of the same meetup only. Non-participants get `404 MEETUP_NOT_FOUND` with no coordinates, and `GET /meetups` (list) and every other endpoint never return participant coordinates.

- **200 OK**: `{ "data": { "meetup": MeetupDetails } }`
- **Errors**: `404 MEETUP_NOT_FOUND`, `422 VALIDATION_ERROR`

### `PATCH /api/v1/meetups/:id`
Updates meetup fields (`LEADER` only, while `OPEN`). At least one field is required.

- **Body**: `{ "title"?: "...", "meetingTime"?: "...", "categoryId"?: 2, "objective"?: "MIN_SPREAD" }`
- **200 OK**: `{ "data": { "meetup": MeetupDetails } }`
- **Errors**: `403 FORBIDDEN`, `404 MEETUP_NOT_FOUND`, `409 MEETUP_NOT_OPEN`, `422 VALIDATION_ERROR`

### `DELETE /api/v1/meetups/:id/members/me`
Leaves an `OPEN` meetup (`MEMBER` only) and deletes their vote.

- **204 No Content**
- **Errors**: `404 MEETUP_NOT_FOUND`, `409 LEADER_CANNOT_LEAVE`, `409 MEETUP_NOT_OPEN`

### `DELETE /api/v1/meetups/:id/members/:userId`
Removes a member from an `OPEN` meetup (`LEADER` only) and deletes their vote.

- **204 No Content**
- **Errors**: `403 FORBIDDEN`, `404 MEETUP_NOT_FOUND`, `404 PARTICIPANT_NOT_FOUND`, `409 LEADER_CANNOT_REMOVE_SELF`, `409 MEETUP_NOT_OPEN`

### `PUT /api/v1/meetups/:id/me/location`
Pins or overwrites the caller's start coordinates while `OPEN`. Validates road-network snap within `MAX_SNAP_M`.

- **Body**: `{ "lat": 10.7769, "lng": 106.7009 }`
- **200 OK**: `{ "data": { "participant": { "userId": 2, "lat": 10.7769, "lng": 106.7009 } } }`
- **Errors**: `404 MEETUP_NOT_FOUND`, `409 MEETUP_NOT_OPEN`, `422 OUT_OF_COVERAGE`, `422 VALIDATION_ERROR`, `503 GRAPH_NOT_LOADED`

### `POST /api/v1/meetups/:id/recommend`
Runs the routing engine (`LEADER` only, while `OPEN`, at least 2 pinned members). Replaces previous candidates and clears existing votes.

- **Body** (optional): `{ "topN": 10 }` (`1..20`, default `10`)
- **201 Created**:
  ```json
  {
    "data": [
      {
        "rank": 1,
        "venue": {
          "id": 12,
          "name": "Highlands Coffee",
          "address": "10 Le Loi",
          "district": "Quận 1",
          "lat": 10.7795,
          "lng": 106.6955,
          "category": { "id": 1, "name": "Cafe" }
        },
        "totalSec": 920,
        "maxSec": 510,
        "spreadSec": 100,
        "members": [{ "userId": 1, "name": "User 1", "seconds": 410 }]
      }
    ],
    "meta": {
      "pinnedCount": 2,
      "participantCount": 3,
      "stats": { "considered": 40, "open": 35, "elapsedMs": 12 }
    }
  }
  ```
- **Errors**: `403 FORBIDDEN`, `404 MEETUP_NOT_FOUND`, `409 MEETUP_NOT_OPEN`, `409 NOT_ENOUGH_MEMBERS`, `409 NO_VENUE_AVAILABLE`, `422 OUT_OF_COVERAGE`, `503 GRAPH_NOT_LOADED`

### `GET /api/v1/meetups/:id/candidates`
Lists ranked candidates for a participant.

- **200 OK**: `{ "data": [CandidateView], "meta": { "pinnedCount": 2, "participantCount": 3 } }`

### `GET /api/v1/meetups/:id/route`
Computes the motorbike route on demand from the **caller's own pinned location** to a meetup venue using the in-memory OSM road graph (`routeFor`). Other members' coordinates are not included in this response.

- **Query Parameters**:
  - `venueId` (optional positive integer): must belong to the meetup's candidates or `confirmed_venue_id`. When omitted, defaults to the meetup's `confirmed_venue_id` (required while the meetup has no confirmed venue).
- **200 OK**:
  ```json
  {
    "data": {
      "venueId": 12,
      "seconds": 485,
      "distanceM": 2640,
      "path": [
        [10.7843, 106.6844],
        [10.7839, 106.6851],
        [10.7795, 106.6955]
      ]
    }
  }
  ```
- **Errors**:
  - `401 UNAUTHENTICATED`: missing or invalid bearer token
  - `404 MEETUP_NOT_FOUND`: meetup does not exist or caller is not a participant
  - `404 VENUE_NOT_FOUND`: `venueId` is not a candidate or confirmed venue of this meetup
  - `404 ROUTE_NOT_FOUND`: origin/destination out of graph coverage or unreachable
  - `409 LOCATION_NOT_SET`: caller has not pinned a start location in this meetup
  - `422 VALIDATION_ERROR`: invalid `:id`, invalid `venueId`, or `venueId` omitted before confirmation
  - `503 GRAPH_NOT_LOADED`: routing graph unavailable

### `GET /api/v1/meetups/:id/routes`
Computes one route per participant **who has pinned a location**, from that pin to the chosen venue, using the same `routeFor` as `GET /meetups/:id/route`. Participants without a pin are omitted. Participants only (pins are only shared within the meetup).

- **Query Parameters**: `venueId`, same rules as `GET /meetups/:id/route`.
- **200 OK** (entries in participant order: leader first, then join order):
  ```json
  {
    "data": [
      { "userId": 3, "name": "Linh", "seconds": 485, "distanceM": 2640, "path": [[10.7843, 106.6844], [10.7795, 106.6955]] },
      { "userId": 7, "name": "Minh", "seconds": 610, "distanceM": 3310, "path": [[10.7769, 106.7009], [10.7795, 106.6955]] }
    ],
    "meta": { "venueId": 12 }
  }
  ```
- **Errors**: same as `GET /meetups/:id/route`, except there is no `409 LOCATION_NOT_SET` (an unpinned caller still gets the other members' routes). `404 ROUTE_NOT_FOUND` is returned if the venue is out of graph coverage or unreachable from any pinned member.

### `PUT /api/v1/meetups/:id/vote`
Casts or replaces the caller's vote while `OPEN` (participant only).

- **Body**: `{ "candidateId": 5 }`
- **200 OK**: `{ "data": { "candidateId": 5 } }`
- **Errors**: `404 MEETUP_NOT_FOUND`, `404 CANDIDATE_NOT_FOUND`, `409 MEETUP_NOT_OPEN`, `422 VALIDATION_ERROR`

### `GET /api/v1/meetups/:id/results`
Returns vote counts per candidate sorted by votes desc then rank asc (participant only).

- **200 OK**: `{ "data": [ResultCandidate], "meta": { "participantCount": 3, "votedCount": 2, "myVoteCandidateId": 5 } }`

### `POST /api/v1/meetups/:id/confirm`
Confirms a candidate venue and moves status `OPEN -> CONFIRMED`, locking voting (`LEADER` only).

- **Body**: `{ "candidateId": 5 }`
- **200 OK**: `{ "data": { "meetup": MeetupDetails } }`
- **Errors**: `403 FORBIDDEN`, `404 MEETUP_NOT_FOUND`, `404 CANDIDATE_NOT_FOUND`, `409 MEETUP_INVALID_TRANSITION`

### `POST /api/v1/meetups/:id/cancel`
Cancels an `OPEN` or `CONFIRMED` meetup (`LEADER` only).

- **Body** (optional): `{ "reason": "Schedule conflict" }` (max 300 chars)
- **200 OK**: `{ "data": { "meetup": MeetupDetails } }`
- **Errors**: `403 FORBIDDEN`, `404 MEETUP_NOT_FOUND`, `409 MEETUP_INVALID_TRANSITION`

### `POST /api/v1/meetups/:id/complete`
Transitions a `CONFIRMED` meetup to `COMPLETED`, unlocking reviews (`LEADER` only).

- **200 OK**: `{ "data": { "meetup": MeetupDetails } }`
- **Errors**: `403 FORBIDDEN`, `404 MEETUP_NOT_FOUND`, `409 MEETUP_INVALID_TRANSITION`
---

## Reviews

### `POST /api/v1/meetups/:id/reviews`
Creates a review for the confirmed venue of a `COMPLETED` meetup. Only `JOINED` participants (`LEADER` or `MEMBER`) may submit, once per meetup (`UNIQUE (meetup_id, user_id)`). Requires `authenticate`.

- **Path Parameters**: `id` (positive integer meetup ID)
- **Body**:
  ```json
  {
    "rating": 5,
    "comment": "Great food and quick service!"
  }
  ```
  - `rating`: required integer `1..5`
  - `comment`: optional nullable string, trimmed, max `1000` characters (blank strings are stored as `null`)
- **201 Created**:
  ```json
  {
    "data": {
      "review": {
        "id": 1,
        "venueId": 12,
        "meetupId": 7,
        "author": {
          "userId": 2,
          "name": "User 2"
        },
        "rating": 5,
        "comment": "Great food and quick service!",
        "createdAt": "2026-12-12T02:30:00.000Z",
        "updatedAt": "2026-12-12T02:30:00.000Z"
      }
    }
  }
  ```
- **Errors**:
  - `401 UNAUTHENTICATED`: missing or invalid bearer token
  - `404 MEETUP_NOT_FOUND`: meetup does not exist or caller is not a `JOINED` participant
  - `409 MEETUP_NOT_COMPLETED`: meetup is not in `COMPLETED` status
  - `409 NO_CONFIRMED_VENUE`: meetup has no confirmed venue attached
  - `409 REVIEW_ALREADY_EXISTS`: caller already reviewed this meetup
  - `422 VALIDATION_ERROR`: invalid `:id`, rating outside `1..5`, non-integer rating, or comment over 1000 characters

---

## Admin

All routes require `authenticate`; a wrong role gets `403 FORBIDDEN`. Lists take `page` (default `1`) and `limit` (`10|20|50|100`, default `20`) and return `meta: { page, limit, total }`.

| Endpoint | Roles | Input | Success `data` |
| :--- | :--- | :--- | :--- |
| `GET /api/v1/admin/users` | `ADMIN`, `MODERATOR` | query `q` (name or email), `role`, `isActive` (`true`/`false`) | `[User]`, newest first |
| `PATCH /api/v1/admin/users/:id/role` | `ADMIN` | body `{ "role": "USER" \| "MODERATOR" \| "ADMIN" }` | `{ user }` |
| `PATCH /api/v1/admin/users/:id/status` | `ADMIN` | body `{ "isActive": false }` (soft deactivation) | `{ user }` |
| `GET /api/v1/admin/audit-logs` | `ADMIN` | query `action`, `entityType` (`USER`/`MEETUP`/`venue`), `actorId` | `[AuditLog]`, newest first |
| `GET /api/v1/admin/venues` | `ADMIN`, `MODERATOR` | query `q` (name or address), `categoryId`, `district`, `isActive` (`true`/`false`, omitted = both) | `[AdminVenue]`, `id` descending |
| `POST /api/v1/admin/venues` | `ADMIN`, `MODERATOR` | venue body (below) | `201 { venue }` |
| `PATCH /api/v1/admin/venues/:id` | `ADMIN`, `MODERATOR` | any subset of the venue body plus `isActive`, at least one field | `{ venue }` |
| `DELETE /api/v1/admin/venues/:id` | `ADMIN`, `MODERATOR` | none (soft delete) | `200 { venue }` |

- `AuditLog`: `{ id, actor: { id, name } | null, action, entityType, entityId, metadata, createdAt }`; `entityId` is a string.
- Actions: `USER_ROLE_CHANGED`, `USER_STATUS_CHANGED` (`metadata: { from, to }`), `MEETUP_CONFIRMED`, `MEETUP_CANCELLED`, `MEETUP_COMPLETED` (`metadata: { venueId? }`), `VENUE_CREATED`, `VENUE_UPDATED` (`metadata: { fields }`, changed field names only), `VENUE_DELETED`, `VENUE_RESTORED` (`entityType` is lowercase `venue`). A request that changes nothing writes no log.
- **Errors**: `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 USER_NOT_FOUND`, `404 VENUE_NOT_FOUND`, `409 CANNOT_MODIFY_SELF`, `409 LAST_ADMIN`, `422 VALIDATION_ERROR`

### Admin venues

- `AdminVenue`: the public `Venue` shape plus `isActive`, `createdAt`, `updatedAt`. `address` can be `null`.
- Venue body:

| Field | Rule | On create |
| :--- | :--- | :--- |
| `name` | 1..200 characters | required |
| `lat`, `lng` | numbers, `-90..90` and `-180..180` | required |
| `categoryId` | an active category | required |
| `openingTime`, `closingTime` | `HH:MM`; closing may be earlier than opening | required |
| `priceLevel` | integer `1..4` | default `2` |
| `address`, `district`, `phone`, `description` | max `500`, `100`, `30`, `2000` characters; `null` or blank clears | optional |

- `PATCH` with `isActive: true` restores a venue (`VENUE_RESTORED`); `isActive: false` is the same as `DELETE` (`VENUE_DELETED`).
- `DELETE` never removes the row. Deleting an inactive venue returns it unchanged and writes no log.
- A soft-deleted venue disappears from the public venue endpoints and from new recommendations. Candidates already stored on a meetup are not removed.
- A restored venue stays hidden from public endpoints while its category is inactive.
- Coordinates are not checked against the routing coverage area: the engine exposes no bounds, so `OUT_OF_COVERAGE` is not returned here.

---

## Error Code Reference

| HTTP Status | Error Code | Meaning |
| :---: | :--- | :--- |
| `401` | `UNAUTHENTICATED` / `INVALID_TOKEN` | Missing, malformed, or expired JWT |
| `401` | `INVALID_CREDENTIALS` | Wrong email or password on login |
| `403` | `FORBIDDEN` | Authenticated user lacks required role (e.g. non-Leader action) |
| `404` | `NOT_FOUND` | Unknown route |
| `404` | `USER_NOT_FOUND` | Target user does not exist |
| `404` | `VENUE_NOT_FOUND` | Venue does not exist, is inactive (public routes), or does not belong to meetup |
| `404` | `MEETUP_NOT_FOUND` | Meetup does not exist or caller is not a participant |
| `404` | `INVITE_NOT_FOUND` | Invite code does not match any meetup |
| `404` | `CANDIDATE_NOT_FOUND` | Candidate does not belong to the meetup |
| `404` | `PARTICIPANT_NOT_FOUND` | Target user is not in the meetup |
| `404` | `ROUTE_NOT_FOUND` | No drivable route found between pinned origin and venue |
| `409` | `EMAIL_TAKEN` | Email is already registered |
| `409` | `CANNOT_MODIFY_SELF` | Admins cannot change their own role or status |
| `409` | `LAST_ADMIN` | The last active admin cannot be demoted or deactivated |
| `409` | `MEETUP_NOT_OPEN` | Action requires `OPEN` meetup status |
| `409` | `ALREADY_MEMBER` | Caller already joined the meetup |
| `409` | `MEETUP_FULL` | Meetup already reached the 5-participant limit |
| `409` | `LEADER_CANNOT_LEAVE` / `LEADER_CANNOT_REMOVE_SELF` | Leader must cancel instead of leaving |
| `409` | `NOT_ENOUGH_MEMBERS` | Fewer than 2 participants pinned a location |
| `409` | `NO_VENUE_AVAILABLE` | No active matching venue is open/reachable at meeting time |
| `409` | `MEETUP_INVALID_TRANSITION` | Disallowed meetup status transition |
| `409` | `LOCATION_NOT_SET` | Caller must pin a location before requesting a route |
| `409` | `MEETUP_NOT_COMPLETED` | Reviews require `COMPLETED` meetup status |
| `409` | `NO_CONFIRMED_VENUE` | Meetup has no confirmed venue to review |
| `409` | `REVIEW_ALREADY_EXISTS` | Caller already submitted a review for this meetup |
| `422` | `VALIDATION_ERROR` | Request params, query, or body failed Zod validation |
| `422` | `OUT_OF_COVERAGE` | Coordinates are farther than `MAX_SNAP_M` from the road graph |
| `429` | `TOO_MANY_REQUESTS` | Rate limit exceeded on auth or join endpoints |
| `503` | `DB_UNAVAILABLE` / `GRAPH_NOT_LOADED` | Database or routing graph temporarily unavailable |