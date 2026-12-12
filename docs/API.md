$apiPath = Join-Path (Get-Location) "docs\API.md"
$utf8 = New-Object System.Text.UTF8Encoding $false
$part1 = @'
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
'@
[System.IO.File]::WriteAllText($apiPath, $part1 + "`n", $utf8)
