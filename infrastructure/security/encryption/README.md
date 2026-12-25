

\# Encryption Policy



\## 1. Encryption in Transit



\- External application traffic must use HTTPS with TLS.

\- Internal service communication must use encrypted transport in production where supported.

\- Database connections must use TLS when connecting across untrusted networks.

\- Plaintext production credentials and sensitive data must not be transmitted over unsecured connections.



\## 2. Encryption at Rest



\- Production database storage must use encryption at rest.

\- Production backups must be encrypted.

\- Encryption keys must be stored separately from the data they protect.

\- Development and production encryption keys must remain separate.



\## 3. Application-Level Encryption



\- Application-level encryption must be used for sensitive fields when infrastructure-level encryption alone is insufficient.

\- Use authenticated encryption, such as AES-256-GCM, when application-level encryption is required.

\- Encryption keys must never be hardcoded or committed to version control.

\- Key rotation must be supported for application-managed encryption.



\## 4. Passwords and Authentication



\- Passwords must be hashed using Argon2id.

\- Passwords must never be stored in plaintext.

\- Session tokens must be stored as cryptographic hashes.



\## 5. Implementation



\- Prefer established infrastructure and database encryption capabilities.

\- Avoid custom cryptographic implementations.

\- Encryption requirements must be considered before production deployment.



