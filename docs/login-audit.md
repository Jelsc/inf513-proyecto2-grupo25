# Login audit log

The `repository_metric_events` table records one row for each credential check that reaches authentication: accepted credentials, incorrect credentials, and credentials for an inactive account. Requests rejected by input validation (for example, a missing or malformed email/password field) are intentionally excluded because they do not perform a credential check.

Rows contain only the event UUID, outcome, timestamp, a user ID for successful sign-ins, and the source IP. Passwords and submitted email addresses are never stored in the audit event. The IP is encrypted with Laravel's application key before it is written to the database; database backups and application-key rotation therefore require the normal key-retention controls.

Detailed events are exposed only by `GET /api/admin/login-events` to an authenticated, active administrator and are paginated newest-first (30 rows per page). The aggregate reports endpoint remains separate and exposes counts without IP addresses or account identifiers.

**Retention assumption:** no institutional retention period was specified. Events currently remain in the database until an administrator/operator applies the institution's approved retention and deletion schedule. The institution must set that schedule before production use; deleting event rows does not decrement aggregate counters.

Source IP resolution uses Laravel's request IP handling. Forwarded addresses are trusted only when the deployment explicitly configures trusted proxies; this application does not trust every proxy by default. Do not add IP addresses to application logs or exports.
