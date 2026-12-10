# EPIC-004: Audited Raffle Correction or Rerun Workflow

## Epic ID and title

- **Epic ID:** EPIC-004
- **Title:** Audited raffle correction or rerun workflow

## Status and proposed implementation phase

- **Status:** Proposed
- **Proposed implementation phase:** Later phase

This is a roadmap proposal. Its inclusion does not approve implementation or change the agreed v1 scope.

## Background and problem statement

V1 raffle results are durable and cannot be corrected or rerun. An exceptional error may require a controlled means to resolve the issue while retaining the original outcome and a complete audit trail.

## Objective

Define a governed workflow for exceptional raffle corrections or reruns that preserves the original outcome and makes every authorized change traceable.

## Business value

A controlled workflow could help administrators resolve exceptional allocation errors transparently while preserving accountability and historical context.

## Scope and proposed capabilities

- Define the circumstances and authorization needed to request and approve a correction or rerun.
- Preserve the original raffle result and record the reason, actor, time, and resulting outcome for each action.
- Provide administrators with a way to review the original and subsequent outcomes and their audit history.
- Maintain assignment and spot integrity throughout any approved change.

## Out of scope

- Changing v1's rule that normal raffle results are not corrected or rerun.
- Silent edits or deletion of original results, assignments, or audit records.
- Establishing a correction policy or granting broad administrator discretion without explicit governance decisions.

## Dependencies and assumptions

- Depends on agreement about exceptional circumstances, decision authority, and the effect of changes on residents and spot assignments.
- Builds on the existing transactional raffle execution, cycle locking, database constraints, and audit concepts.
- Assumes original outcomes remain immutable and available for review.

## Relevant architectural decision records (ADRs)

- [ADR 0003: Raffle Execution Integrity](../../docs/adr/0003-raffle-execution-integrity.md) makes normal runs immutable in v1 and states that future reruns or amendments need a separately authorized workflow and agreed audit policy.

## High-level considerations or open questions

- Which events qualify for correction, who approves them, and can the requester approve their own request?
- Does a correction change assignments in place, add a superseding result, or require another representation?
- How are affected residents notified and how are active assignments handled during resolution?
- What audit retention and reporting requirements apply?
