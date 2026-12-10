# EPIC-001: Approved-Resident Verification and Eligible Roster

## Epic ID and title

- **Epic ID:** EPIC-001
- **Title:** Approved-resident verification and an administrator-managed eligible roster

## Status and proposed implementation phase

- **Status:** Proposed
- **Proposed implementation phase:** V2

This is a roadmap proposal. Its inclusion does not approve implementation or change the agreed v1 scope.

## Background and problem statement

V1 allows any person to create a resident account and register for an open raffle without administrator approval. The community may need participation limited to people whose residency has been verified, while retaining public account creation.

## Objective

Define and deliver a resident verification and approval capability that determines which resident accounts are eligible to register for raffles.

## Business value

An approved eligible roster could give community administrators greater confidence that raffle participation is limited to verified residents and provide a clear way to review eligibility.

## Scope and proposed capabilities

- Define how residency evidence is submitted or reviewed and how a decision is recorded.
- Provide administrators with a way to review resident eligibility and maintain the eligible roster.
- Apply eligibility consistently when a resident attempts raffle registration.
- Preserve public account creation unless product policy is explicitly revised.

## Out of scope

- Changing v1's open signup or its rule that any resident-role account may register.
- Treating account creation or email ownership verification as proof of community residency.
- Selecting evidence requirements, retention periods, or an appeal policy before those policies are agreed.

## Dependencies and assumptions

- The community will define acceptable residency evidence, the authority that approves it, and what happens when eligibility changes.
- The feature depends on administrator authorization and resident identity established by the existing authentication model.
- Assumes public account creation remains available; approval gates raffle eligibility rather than account creation.

## Relevant architectural decision records (ADRs)

- [ADR 0002: Authentication and Sessions](../../docs/adr/0002-authentication-and-sessions.md) establishes open resident signup and defers any future approved-resident roster or verification workflow.
- [ADR 0003: Raffle Execution Integrity](../../docs/adr/0003-raffle-execution-integrity.md) establishes v1 raffle eligibility and identifies approved-resident eligibility as future work.

## High-level considerations or open questions

- What evidence is acceptable, who reviews it, and how are decisions or appeals handled?
- Can eligibility expire or be revoked, and how should that affect existing registrations or assignments?
- What personal information must be retained, for how long, and which administrators may access it?
- Should the roster be a separate domain record or an extension of the existing resident account model?
