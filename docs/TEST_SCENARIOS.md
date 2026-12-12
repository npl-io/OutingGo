# Manual Test Scenarios (QA Checklist)

This checklist covers end-to-end functional flows, domain rules, security/RBAC boundaries, routing edge cases, and responsive UI verification across desktop (`1920x1080`), tablet (`768x1024`), and mobile (`375x667`).

## Core & Security Scenarios

| ID | Category | Scenario | Steps / Input | Expected Result |
| :---: | :--- | :--- | :--- | :--- |
| **TS-01** | Auth | Register with duplicate email | Submit `/register` using an already registered email (with different letter casing, e.g. `USER1@test.com`) | `409 EMAIL_TAKEN`; form displays field-level error and preserves entered values |
| **TS-02** | Auth | Login with wrong password vs unknown email | Submit `/login` with wrong password for `user1@test.com`, then with a non-existent email | Both return identical `401 INVALID_CREDENTIALS` ("Invalid email or password") without leaking whether the email exists |
| **TS-03** | Security | Auth brute-force rate limit | Send 11 rapid `POST /api/v1/auth/login` requests from the same IP within 15 minutes | Requests 1–10 processed normally; 11th request returns `429 TOO_MANY_REQUESTS` |
| **TS-04** | Security | Protected route without token | Visit `/venues` or `/meetups` while logged out, and call `GET /api/v1/meetups` without `Authorization` header | Browser redirects to `/login`; API returns `401 UNAUTHENTICATED` |
| **TS-05** | Venues | Multi-filter, sort, pagination & URL persistence | On `/venues`, apply search `q`, category, district, price level, `openAt=23:30`, sort by price, set `pageSize=10`, then reload the browser | Midnight-crossing venues (e.g. `18:00–02:00`) appear, search text is highlighted, summary shows `"Showing X–Y of Z results"`, and reload preserves all filters |
| **TS-06** | Meetups | Join with invalid invite code | Open `/meetups/join` and submit an unknown 8-character code `ZZZZ9999` | `404 INVITE_NOT_FOUND`; clear alert displayed in form |
| **TS-07** | Meetups | 6th participant rejected (`MAX_PARTICIPANTS = 5`) | Create a meetup (Leader = 1), have 4 members join (total = 5), then attempt to join as a 6th user | `409 MEETUP_FULL`; 6th user is not added to `meetup_participants` |
| **TS-08** | Routing | Pin location outside HCMC road coverage | Click a point far outside HCMC (e.g. `lat: 15.0, lng: 100.0`) or send via `PUT /meetups/:id/me/location` | `422 OUT_OF_COVERAGE`; user receives clear message to pick a spot closer to a mapped street |
| **TS-09** | Routing | Closed venues excluded at meeting time | Create a meetup scheduled at `03:00` (`Asia/Ho_Chi_Minh`), pin 2+ members, run recommendation | Venues open `08:00–22:00` are excluded; only venues open at `03:00` (e.g. 24/7 or overnight) are ranked, or `409 NO_VENUE_AVAILABLE` if none match |
| **TS-10** | Routing | Objective comparison (`MIN_TOTAL` vs `MIN_SPREAD`) | Run recommendation on the same pinned members with `MIN_TOTAL` vs `MIN_SPREAD` | Ranked candidate lists reflect total travel time minimization vs fairness (bounded spread minimization), showing per-member times |
| **TS-11** | RBAC | Non-Leader attempts Leader-only action | Logged in as a `MEMBER`, attempt `PATCH /meetups/:id`, `POST /recommend`, `POST /confirm`, or `POST /cancel` | Action buttons hidden in UI; direct API calls return `403 FORBIDDEN` |
| **TS-12** | RBAC | Non-participant accesses private meetup | Logged in as an outsider (`user5@test.com`), open `/meetups/:id` or call `GET /meetups/:id` / `GET /meetups/:id/route` | Returns `404 MEETUP_NOT_FOUND` (existence of private meetup is never leaked); UI shows "Meetup not found" |
| **TS-13** | Workflow | Voting locked after venue confirmation | Leader confirms a candidate (`OPEN -> CONFIRMED`); a member then attempts `PUT /meetups/:id/vote` | Confirm succeeds (`200`), voting buttons disappear, and direct vote call returns `409 MEETUP_NOT_OPEN` |
| **TS-14** | Reviews | Review rules on `COMPLETED` vs non-completed meetup | Attempt `POST /meetups/:id/reviews` while `CONFIRMED`, then complete the meetup, submit once (`rating: 5`), and submit a second time | While `CONFIRMED`: `409 MEETUP_NOT_COMPLETED`; first review after `COMPLETED`: `201 Created`; second review by same user: `409 REVIEW_ALREADY_EXISTS` |
| **TS-15** | Responsive | Mobile layout check (`375x667`) | Open `/login`, `/venues`, `/meetups`, and `/meetups/:id` in browser DevTools at `375x667` and `768x1024` | Navigation wraps cleanly, venue filters stack vertically, map and candidate cards remain usable with zero horizontal overflow |

## Automated Verification Summary

- **Backend (`npm --prefix backend test`):** Unit tests for the routing engine (`kdTree`, `dijkstra`, `minHeap`, `scc`, `graphFile`, `openingHours`, `scoring`, `recommend`) and integration tests against `outinggo_test` covering auth, venues, meetups CRUD, recommendation, voting/confirm race conditions, `GET /meetups/:id/route`, `POST /meetups/:id/reviews`, and a 147-case role permission matrix.
- **Frontend (`npm --prefix frontend test`):** Unit tests for validation, venue URL query serialization, meetup form/formatting helpers, vote leader calculation, pinned counts, and auth/debounce hooks.