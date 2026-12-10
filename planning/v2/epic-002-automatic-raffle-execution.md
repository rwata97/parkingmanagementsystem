# EPIC-002: Automatic Raffle Execution After Registration Closes

## Epic ID and title

- **Epic ID:** EPIC-002
- **Title:** Automatic raffle execution after registration closes

## Status and proposed implementation phase

- **Status:** Proposed
- **Proposed implementation phase:** V2 or later

This is a roadmap proposal. Its inclusion does not approve implementation or change the agreed v1 scope.

## Background and problem statement

V1 closes registration at the cycle deadline but requires an administrator to run the raffle explicitly. This depends on an administrator remembering to act after each cycle closes.

## Objective

Reduce manual operational effort by executing an eligible closed cycle automatically, while preserving the system's established raffle integrity and outcome rules.

## Business value

Automatic execution could make cycle completion more dependable and reduce the need for an administrator to monitor each closing cycle and initiate its raffle.

## Scope and proposed capabilities

- Define when a closed cycle becomes eligible for automatic execution.
- Trigger the normal raffle workflow for eligible cycles without an administrator initiating the run.
- Record the automatic action and its outcome so administrators can review cycle history.
- Surface execution failures for follow-up without silently creating a partial result.

## Out of scope

- Changing v1's explicit administrator action for raffle execution.
- Changing raffle eligibility, allocation priority, random tie-breaking, or spot availability rules.
- Introducing correction or intentional rerun behavior; see [EPIC-004](epic-004-audited-raffle-correction-or-rerun-workflow.md).

## Dependencies and assumptions

- The existing cycle lifecycle, transactional execution, cycle-row locking, constraints, and stored-result retry behavior remain the foundation.
- A reliable scheduling or triggering mechanism and operational ownership will be selected during refinement.
- Assumes the normal raffle rules continue to apply to automatically executed cycles.

## Relevant architectural decision records (ADRs)

- [ADR 0003: Raffle Execution Integrity](../../docs/adr/0003-raffle-execution-integrity.md) defines the v1 manual run, transaction and locking guarantees, cycle lifecycle, and states automatic execution as a future enhancement.

## High-level considerations or open questions

- At what point after closure should an automatic run occur, and is any delay or grace period needed?
- What should happen when a cycle has no registrations, or execution repeatedly fails?
- How will operators be alerted, and may an administrator still initiate a run or intervene?
- How should the scheduler behave after downtime and avoid duplicate executions across service instances?
