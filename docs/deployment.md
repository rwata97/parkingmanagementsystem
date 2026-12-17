# Deployment Guide

This guide records the release and operational practices that can be described before a hosting target has been selected. Hosting provider, topology, database operator, and production procedures remain open decisions; this document does not prescribe a provider.

## Release flow

- Develop and integrate changes in `develop`.
- Validate the frontend and backend packages with their applicable tests, lint, type checks, and builds. Review database migration SQL when present.
- After the weekly release is ready and approved, merge `develop` into `main` as the production release.
- For a production hotfix, branch from `main`, release the fix through the hotfix process, and merge it back into both `main` and `develop`.

The repository does not currently define a CI/CD provider or an automated deployment command. Deployment automation and release ownership must be selected as part of the hosting decision.

## Production configuration

The backend requires `DATABASE_URL` and `BETTER_AUTH_SECRET`; configure `BETTER_AUTH_URL` to the public backend origin and `FRONTEND_ORIGINS` to a comma-separated allowlist of deployed browser origins. For the temporary Amplify deployment, set it to `https://parkingmanagementsystem.amplify.app,https://preview-l5hn--parkingmanagementsystem.amplify.app`. Use exact origins without trailing slashes or paths. `NODE_ENV` and `PORT` also configure runtime behavior. Provide secrets through the selected hosting platform's secret mechanism, not committed files, images, or logs. Production must not use the development credentials in `backend/compose.yaml` or `backend/.env.example`.

When changing backend environment values on EC2, update the environment source used by the running service and restart/redeploy the Node process. The app reads configuration at startup. Confirm both frontend origins with an `OPTIONS` preflight after restart; do not print secrets while checking the process environment.

The deployed frontend must be served from an origin accepted by the API's credentialed CORS and authentication configuration. The same allowlist is used by Express CORS, Better Auth trusted origins, and controller-level origin checks. Cookie, CSRF, and session-expiry details depend on the selected topology and are unresolved; see [Open Questions](open-questions.md).

## One-time initial admin bootstrap

Use this procedure only when the production database has no active administrator. The `admin:bootstrap` command creates a complete email/password account through Better Auth, promotes it, and verifies the result. It requires `NODE_ENV=production`, the explicit `--confirm-production-admin-bootstrap` flag, and an interactive terminal for a hidden password prompt. It refuses to overwrite an account with the target email and refuses to run if any active admin already exists. Do not use `seed:test-users` in production; its development-only guard remains in place.

The bootstrap must run with the **same production environment file** configured for `parking-api.service`. First inspect only non-secret service metadata (do not request or print the service's `Environment` property):

```sh
sudo systemctl show parking-api.service --property=User --property=WorkingDirectory --property=EnvironmentFiles
```

Record the service user, working directory, and each environment-file path from that output. Do not use `systemctl show -p Environment`, `systemctl cat`, `env`, or `printenv` when those could display credentials. Confirm the bootstrap release has been deployed in the service working directory, then build its compiled script:

```sh
cd <WORKING_DIRECTORY>
npm run build
```

Run the command in a temporary systemd unit so systemd loads the same `EnvironmentFile` without changing or restarting `parking-api.service`. Substitute the metadata values above, the absolute path to the `npm` executable available to the service account, and the chosen admin name/email. If the service has multiple `EnvironmentFiles`, pass one `--property=EnvironmentFile=<path>` option for each:

```sh
sudo systemd-run --wait --pty --collect \
  --unit=parking-admin-bootstrap \
  --property=User=<SERVICE_USER> \
  --property=WorkingDirectory=<WORKING_DIRECTORY> \
  --property=EnvironmentFile=<ENVIRONMENT_FILE> \
  --property=Environment=NODE_ENV=production \
  <ABSOLUTE_NPM_PATH> run admin:bootstrap -- \
  --confirm-production-admin-bootstrap \
  --email admin@example.com \
  --name "Demo Administrator"
```

The password is entered only at the hidden terminal prompt. Never put it in the command, environment, shell history, or logs. The transient bootstrap unit exits after the operation; this procedure does not modify the `parking-api.service` unit or restart the running API.

The script reports success only after querying the created record and confirming `role = ADMIN` and `deleted_at IS NULL`. For independent read-only verification, connect with the same protected production database configuration and run:

```sql
SELECT email, role, deleted_at
FROM "user"
WHERE lower(email) = lower('admin@example.com');
```

Expect exactly one row with `role` equal to `ADMIN` and `deleted_at` null. Then sign in through the application and confirm an admin-only page or API operation works. If signup succeeds but promotion fails, the script reports that partial state without printing the password; verify the account and use the existing `admin:promote` command only after operator review.

Operational risks: the exact service user, working directory, environment-file path, and npm path depend on the EC2 unit and are not stored in this repository. The transient unit must be able to read the protected environment file and use the same database and Better Auth secret as the running service. Signup and promotion are separate writes, so a promotion failure can leave a resident account that requires the documented manual recovery. The hidden prompt requires a real TTY; do not run this command from a non-interactive automation.

## Database migration and release sequence

1. Build and review the release, including any generated Drizzle migration SQL.
2. Confirm a recoverable database backup exists according to the operational policy selected for production.
3. Apply committed migrations with the backend's `npm run db:migrate` using the release's configured `DATABASE_URL`.
4. Deploy the compatible backend and frontend artifacts.
5. Check `GET /api/v1/health` and review application and database health signals.

The API and frontend builds use `npm run build` from their respective package directories. Database migration rollback and application rollback procedures must be defined with the chosen hosting and database platform; avoid assuming that reversing a schema migration is safe.

## Health, backups, and operations

The backend health endpoint reports API and database readiness. Configure monitoring, alert thresholds, log handling, backup cadence, restore testing, incident response, and operational ownership before production launch. The project has not yet selected availability goals, recovery time and recovery point objectives, retention periods, monitoring services, or support owners.

## Decisions still required

See [Open Questions](open-questions.md) for the current decision list, including hosting provider and region, database operations, email delivery, security settings, backup and recovery targets, and monitoring and support ownership. Update this guide when those decisions are approved.
