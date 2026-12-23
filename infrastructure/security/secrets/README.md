

\# Secrets Management Policy



\## 1. Runtime Secrets



\- Application secrets must be supplied through environment variables.

\- Secrets must never be hardcoded into source code.

\- The API must validate required configuration during startup.

\- Shared configuration validation is maintained in `@deck/config`.



\## 2. Local Development



\- Local environment files may be used for development.

\- Environment files must remain excluded from version control.

\- `.env.example` may contain variable names and safe placeholder values.

\- Real credentials must never be included in `.env.example`.



\## 3. Secret Handling



\- Never log passwords, tokens, connection strings containing credentials, or other secrets.

\- Never expose secrets through API responses or error messages.

\- Do not commit secrets to the repository.

\- Rotate credentials if they are accidentally exposed.



\## 4. Deployment



\- Production secrets must be supplied through the deployment environment.

\- Production credentials must be separate from development credentials.

\- A dedicated secrets manager may be introduced when deployment infrastructure requires it.



