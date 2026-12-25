

\# Infrastructure Security Policies



\## 1. Access Control



\- All access must require authentication.

\- Access must be denied by default.

\- Permissions must be explicitly granted through RBAC.

\- Administrative operations must require appropriate privileges.

\- Unauthenticated requests must not access protected resources.



\## 2. Authentication



\- Passwords must be hashed using Argon2id.

\- Session tokens must be cryptographically random.

\- Only hashed session tokens may be stored.

\- Sessions must expire after their configured lifetime.

\- Logout must revoke the active session.



\## 3. Data Protection



\- Secrets must never be hardcoded or committed.

\- Sensitive information must not appear in application logs.

\- Production communication must use encrypted transport.

\- Database access must use parameterised queries.



\## 4. Application Security



\- Validate untrusted input before processing.

\- Enforce authorisation on the server, not only in the interface.

\- Avoid exposing internal errors or sensitive implementation details.

\- Keep dependencies maintained and review security vulnerabilities.



\## 5. Operational Security



\- Production services must expose only necessary network ports.

\- Database backups must be encrypted.

\- Security-relevant operations must be auditable.

\- Configuration must be validated at application startup.



