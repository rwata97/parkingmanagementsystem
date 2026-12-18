# Deployment and operations

This guide separates repository-verified behavior from the intended/currently reported EC2 operating model. The repository currently contains pull-request CI workflows, but no deployment workflow, deployment script, EC2 bootstrap definition, systemd unit, CloudWatch Agent configuration, or Cloudflare Tunnel configuration. The Preview and Production architecture below describes the deployment arrangement requested for this project; AWS-side settings and live operation require verification in the AWS and GitHub consoles or on the instances.

## Environments

| Environment | Source branch | Target | Purpose |
| --- | --- | --- | --- |
| Preview | `develop` | Preview EC2 instance | Exercise an integrated release candidate before production. |
| Production | `main` | Production EC2 instance | Serve the production backend. |

The intended separation is by EC2 instance, runtime configuration, and PostgreSQL database. Each instance must have its own protected `.env` file and database credentials/`DATABASE_URL`; Preview must not point to the Production database. Use distinct Cloudflare Tunnel routes and GitHub deployment protections where configured. The repository does not define these resources or prove their current isolation. Confirm instance and database assignments, network access, tunnel routes, and environment protections operationally; do not add identifiers or endpoints here unless verified.

## Frontend hosting: Amplify and EC2

The deployment split is intended to be **frontend on AWS Amplify, backend API on EC2**. Amplify serves the built React single-page application; the Preview and Production backend instances run the Node.js API and connect to their respective PostgreSQL databases. Cloudflare Tunnel is the reported ingress route for the backend. Amplify and EC2 therefore serve different parts of the application and must be configured to connect to the matching environment.

The repository includes `frontend/amplify.jsonc`, which defines `npm ci`, `npm run build`, `dist` as the output directory, and `/index.html` as the SPA fallback. This is Amplify build configuration, not proof of a live Amplify app, connected repository, branch mapping, domain, or successful deployment. The checked-in GitHub workflows do not deploy either Amplify or EC2.

The frontend can use `VITE_API_URL` as an API base URL (`frontend/src/lib/fetchAPI.ts`); when it is unset, API paths are relative. The actual Amplify build-time value and how relative requests are routed to the API are not specified in the repository. For each environment, verify that the Amplify frontend points to the corresponding backend origin, and that backend `FRONTEND_ORIGINS` and `BETTER_AUTH_URL` match the deployed frontend/API origins. Do not invent or copy Preview origins into Production configuration. The backend allows credentialed CORS and validates frontend origins, so mismatched origins can break API and authentication requests.

No separate Amplify app/branch IDs, build variables, domain assignments, or verified Amplify-to-EC2 routing are committed. Confirm whether Amplify branch deployments use `develop` for Preview and `main` for Production and whether builds are triggered automatically by Amplify or elsewhere. Treat those settings as operational configuration until verified in the AWS console.

## What CI/CD currently does

The checked-in `.github/workflows/backend-ci.yml` and `frontend-ci.yml` both run on pull requests. Backend CI uses Node.js 22, installs with `npm ci`, runs `npm test`, and builds with `npm run build`. Frontend CI uses Node.js 22, installs with `npm ci`, runs tests, lint, and build. Both grant `contents: read`, cancel superseded runs for the same pull request, and do not deploy. There are no branch-push deployment triggers in these workflows.

No checked-in workflow currently requests `id-token: write`, assumes an AWS role, invokes SSM, or performs an EC2 deployment. Therefore the branch-to-instance behavior in the table is an operational target/arrangement, not behavior implemented by the repository's CI/CD. A workflow file or AWS configuration alone would not prove that a deployment completed successfully.

### Intended deployment flow (AWS-side details to verify)

The following illustrates the requested deployment architecture, conditional on an external/maintained GitHub Actions deployment workflow actually being configured. It is not a diagram of the two PR CI workflows currently checked in.

```mermaid
flowchart TD
  subgraph G[GitHub]
    D[Push to develop] --> P[Preview deployment job]
    M[Push to main] --> R[Production deployment job]
    P --> O1[GitHub OIDC token]
    R --> O2[GitHub OIDC token]
  end
  O1 --> A1[Preview IAM role]
  O2 --> A2[Production IAM role]
  A1 --> S1[SSM SendCommand to Preview instance]
  A2 --> S2[SSM SendCommand to Production instance]
  S1 --> I1[EC2 SSM Agent runs deployment steps]
  S2 --> I2[EC2 SSM Agent runs deployment steps]
  I1 --> C1[Fetch develop; install; build; restart service]
  I2 --> C2[Fetch main; install; build; restart service]
  C1 --> V1[Check command result and service health]
  C2 --> V2[Check command result and service health]
```

In an OIDC setup, the workflow must request the GitHub OIDC token (`id-token: write`) and use an AWS credentials action to assume a role; long-lived AWS access keys are not needed. Each role's trust policy must name the GitHub OIDC provider and constrain the token audience and subject to this repository and the intended branch or GitHub Environment. The role permission policy should allow only the required SSM command operations and target instances/documents, with narrowly scoped `iam:PassRole` only if a command configuration actually requires it. This project repository does not contain either trust policy, permission policy, role names, or a verified account/provider setup; these are requirements to confirm, not recorded implementation facts.

With SSM Run Command, the workflow submits a command to the intended instance. The instance needs a working SSM Agent, connectivity to Systems Manager, and an instance profile permitting managed-instance registration and command execution. A deployment command commonly changes to the application checkout, fetches the intended branch, checks it out/updates it, installs locked dependencies (`npm ci`), compiles the backend (`npm run build`), and restarts `parking-api.service`. Those exact command steps, paths, service unit, and post-deploy health checks are not present in this repository and must be checked against the live workflow/SSM document and instance before treating them as operational.

SSM command success is normally determined from the terminal plugin/command invocation status and per-instance command status; a robust deployment should also check the systemd restart and API health endpoint. The checked-in repository has no deployment result-handling code, so it does not establish which of these checks are currently performed. A successful build alone is not proof that the API is serving traffic.

## EC2 backend runtime

The reported target runtime is Amazon Linux 2023, Node.js 22 with npm, PostgreSQL 17, and a systemd-managed backend service named `parking-api.service`. The backend package declares Node.js `>=22`; its build is `npm run build` and its production entry point is `npm start` (`node dist/server.js`). The repository does not include EC2 provisioning, PostgreSQL installation/version settings, or the systemd unit, so verify the actual host versions and unit configuration on both instances.

Preview and Production must use separate PostgreSQL databases (whether separate database servers or databases on a shared host is not established here). The backend uses a `DATABASE_URL`; keep each value unique to the environment. Applying database migrations is a separate, stateful operation: the current CI workflows do not run migrations and no deployment workflow defines migration ordering or rollback. Review committed Drizzle migration SQL and use a backup/recovery plan before applying production migrations.

The backend reads configuration at process startup through `dotenv/config` and validates it in `backend/src/config.ts`. Required values are `DATABASE_URL` and `BETTER_AUTH_SECRET` (at least 32 characters); `NODE_ENV`, `PORT`, `BETTER_AUTH_URL`, and `FRONTEND_ORIGINS` also control runtime behavior. For hosted service operation, keep the environment file outside the repository and configure systemd to load it using a protected `EnvironmentFile` (the actual path and permissions are not committed). `backend/.env.example` is local development configuration only. **Never commit `.env` files, secrets, database passwords, tokens, private keys, or credentials to Git; do not place them in logs or deployment output.** The backend `.gitignore` excludes `.env` and `.env.*` while allowing `.env.example`.

Cloudflare Tunnel is the reported external ingress path: a tunnel connector on/for the EC2 environment establishes outbound connectivity to Cloudflare, which routes the configured public hostname to the local backend listener. This avoids documenting a direct public instance address. No tunnel configuration, hostname, connector placement, or Cloudflare account setting is in the repository; verify that Preview and Production have separate intended routes, that the tunnel connector is healthy, and that the origin points to the correct listener before relying on this path.

## GitHub and AWS configuration inventory

The checked-in workflows currently require no repository or environment secrets and use no AWS permissions. The following is the minimum configuration inventory for the described OIDC + SSM architecture if/when the deployment workflow is implemented. Exact names must match that workflow and the AWS account; none are discoverable in the repository.

| Location | Required item | Purpose/status |
| --- | --- | --- |
| GitHub repository | Repository identity/owner | Needed to scope the OIDC trust subject; not a secret. |
| GitHub repository or environment | AWS region and role-to-assume ARN for each environment | The deployment workflow must select the matching role. Could be variables; names/values are not defined here. |
| GitHub environment (recommended) | `Preview` and `Production` deployment environments, with branch restrictions and optional reviewers | Environment protections are not defined in repository workflows. |
| GitHub secrets | No AWS access key secret should be needed for OIDC. Application runtime secrets belong on the EC2 host's protected environment file or a separately configured secret store, not in workflow logs. | No GitHub secrets are referenced by the checked-in workflows. |
| AWS IAM | GitHub Actions OIDC provider and separate least-privilege roles for Preview and Production | Trust each intended branch/environment subject; grant only scoped SSM send/status access. Not present in repository. |
| EC2 IAM instance profile | SSM managed-instance permissions; CloudWatch Agent publishing permissions if log shipping is enabled | Attach the appropriate profile to each instance. Actual profile/policies are unverified. |
| EC2/SSM | SSM Agent, managed-instance connectivity, and SSM command/document | Required for Run Command deployment; repository does not configure these. |

The deployment workflow would need `contents: read` plus `id-token: write` for OIDC. Keep the AWS roles distinct and scope permissions to the environment's target. Do not store AWS credentials as long-lived GitHub secrets. Do not put application `DATABASE_URL` or `BETTER_AUTH_SECRET` into Actions unless a deliberately reviewed workflow needs them; deployment should not expose runtime secrets.

## Monitoring and logs

The reported monitoring plan includes CloudWatch Agent installation/configuration and the intended log group `/parking/production/system`. This repository does not contain the agent installation/configuration, an EC2 instance profile policy, log stream mapping, retention setting, alarm, or evidence that logs are arriving. The production-named group alone would not demonstrate Preview monitoring; confirm whether Preview should have a distinct group and verify both environments independently.

On an instance, check agent health with:

```sh
sudo systemctl status amazon-cloudwatch-agent
sudo journalctl -u amazon-cloudwatch-agent --since "1 hour ago"
```

Backend service state and recent logs:

```sh
sudo systemctl status parking-api.service
sudo journalctl -u parking-api.service --since "1 hour ago" --no-pager
```

Avoid commands that dump process environments or protected unit contents; they can expose credentials. The EC2 instance profile needs the permissions required by the installed CloudWatch Agent configuration to publish the selected logs (commonly CloudWatch Logs create stream and put events actions, and create group only if the agent is configured to create it). Confirm exact resource-scoped permissions against the agent configuration. Configured vs verified: agent configuration/install and intended log group are reported operational details, but not represented in Git; log delivery and agent health are not verifiable from this checkout and must be checked in AWS and on-host.

## Deployment and failure diagnosis

1. Merge approved changes to `develop` for Preview; after Preview review, merge/release to `main` for Production. This is the intended branch policy; the repository currently automates neither push deployment.
2. Confirm the intended environment's deployment workflow (if configured) is selected and passes its checks. Current pull request CI does not deploy.
3. For an SSM deployment failure, inspect the GitHub job output and Systems Manager Run Command invocation/per-instance plugin status. Confirm OIDC role assumption, trust subject, role permissions, instance target selection, SSM Agent status/connectivity, and command output.
4. On the target host, confirm the checkout branch/commit and working directory without printing secrets. Check `npm ci` and build output, then `systemctl status` and `journalctl` for `parking-api.service`. Verify the process can read its environment file and connect to the correct environment database.
5. Check the API readiness endpoint `/api/v1/health` through the approved environment route. The backend health response includes API/database readiness. Check CloudWatch Agent status and the expected log stream separately; successful deployment does not prove log delivery.
6. If a restart/build fails, preserve command output, identify the failed phase, and follow the operator's rollback procedure. No automated rollback, artifact retention, database rollback, or alerting behavior is defined in this repository.

Never print `.env`, systemd environment properties, database URLs, or credentials during troubleshooting. Check non-secret unit metadata (user, working directory, and environment-file path) without requesting the contents of the environment.

## Operational limitations and verification needed

- No repository-defined deployment workflow or deployment scripts; branch-based EC2 deployment is not implemented in checked-in automation.
- OIDC provider, role ARNs/names, trust policies, least-privilege policies, GitHub environments/secrets/variables, and branch protections are not represented here.
- EC2 identities, installed OS/runtime/database versions, SSM Agent state, systemd unit contents, checkout path, and environment-file paths have not been verified from source.
- Database topology, backups, migration execution/rollback, Cloudflare Tunnel routes, and public hostnames are not defined in the repository.
- CloudWatch Agent installation, policy, log ingestion, retention, alarms, and end-to-end monitoring have not been verified. `/parking/production/system` is the intended log group name only.
- The checked-in CI workflows are PR checks and do not test an EC2 deployment or prove production health.

Update this guide when deployment automation and infrastructure configuration are added to the repository, and verify the live AWS/GitHub settings before describing a reported component as operational.
