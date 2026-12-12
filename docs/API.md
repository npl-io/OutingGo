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
- **Errors**: `401 INVALID_CREDENTIALS`, `403 ACCOUNT_DISABLED`, `422 VALIDATION_ERROR`, `429 TOO_MANY_REQUESTS`

### `GET /api/v1/auth/me`
Requires `authenticate`.

- **200 OK**: `{ "data": { "user": { ... } } }`
- **Errors**: `401 UNAUTHENTICATED`, `401 INVALID_TOKEN`, `403 ACCOUNT_DISABLED`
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
