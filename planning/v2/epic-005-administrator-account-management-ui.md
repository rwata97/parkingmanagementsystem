# EPIC-005: Administrator Account Management UI

## Epic ID and title

- **Epic ID:** EPIC-005
- **Title:** Administrator account management UI

## Status and proposed implementation phase

- **Status:** Proposed
- **Proposed implementation phase:** Later phase

This is a roadmap proposal. Its inclusion does not approve implementation or change the agreed v1 scope.

## Background and problem statement

V1 administrator accounts are created through a controlled setup procedure, and the application has no administrator-management screen. This can make creating or removing additional administrators dependent on operator setup work.

## Objective

Provide an authorized, auditable in-app workflow for managing administrator accounts.

## Business value

An administrator-management capability could reduce setup effort and make administrative access changes easier to manage and review.

## Scope and proposed capabilities

- Define an authorized workflow to grant or revoke administrator access for existing accounts.
- Show administrators the relevant account and role state needed to manage access.
- Record who changed administrative access, when, and the action taken.
- Enforce role-management authorization on the server, independently of client-side controls.

## Out of scope

- Changing v1's controlled administrator setup or adding this UI to v1.
- Public signup as an administrator or allowing users to set their own role.
- Defining a full identity-provider or organization-wide access-management system.

## Dependencies and assumptions

- Builds on Better Auth accounts and the app-managed `ADMIN` or `RESIDENT` role.
- Requires agreed policy for who can grant or revoke administrator access, including protection against removing the final administrator.
- Assumes authentication mechanics remain owned by Better Auth and authorization remains enforced by the application.

## Relevant architectural decision records (ADRs)

- [ADR 0002: Authentication and Sessions](../../docs/adr/0002-authentication-and-sessions.md) defines the app-managed roles, controlled administrator provisioning, and the absence of a v1 administrator-management UI.

## High-level considerations or open questions

- Which administrators can manage other administrators, and is elevated approval required?
- Can an administrator revoke their own access, and how is the last administrator protected?
- Should access changes take effect immediately and revoke active sessions?
- What audit detail and retention are required for role changes?
