# EPIC-003: Administrator Spot Inventory and Status Controls

## Epic ID and title

- **Epic ID:** EPIC-003
- **Title:** Administrator spot inventory and status controls

## Status and proposed implementation phase

- **Status:** Proposed
- **Proposed implementation phase:** V2

This is a roadmap proposal. Its inclusion does not approve implementation or change the agreed v1 scope.

## Background and problem statement

V1 loads parking spot inventory during setup and provides no administrator interface to add or deactivate spots or change reserved and maintenance status. Inventory changes therefore require setup-time data changes.

## Objective

Enable authorized administrators to maintain spot inventory and operational status through an application workflow.

## Business value

In-app controls could let administrators keep the available inventory aligned with community operations without relying on setup-time data changes.

## Scope and proposed capabilities

- Add and deactivate parking spots through an administrator-controlled workflow.
- View and manage spot status, including reserved and maintenance states.
- Enforce authorization and preserve consistency between spot status and raffle assignments.
- Make current inventory and status changes reviewable by administrators.

## Out of scope

- Changing v1's preloaded inventory behavior or adding these controls to v1.
- Physical access control, occupancy monitoring, sensors, or automated maintenance scheduling.
- Allowing inventory changes to silently alter completed raffle outcomes or historical assignments.

## Dependencies and assumptions

- The existing spot model and raffle allocation rules remain the baseline; only available spots participate in a raffle.
- Changes require server-side administrator authorization and persistence through the existing PostgreSQL/Drizzle data layer.
- The policy for deactivating or changing the status of currently assigned spots must be defined before implementation.

## Relevant architectural decision records (ADRs)

- [ADR 0003: Raffle Execution Integrity](../../docs/adr/0003-raffle-execution-integrity.md) defines spot states, assignment integrity, and v1's preloaded inventory without dashboard editing controls.
- [ADR 0001: Technology Baseline](../../docs/adr/0001-technology-baseline.md) records PostgreSQL, Drizzle, and the shared versioned migration workflow.

## High-level considerations or open questions

- What should happen when an administrator tries to deactivate or reserve an assigned spot?
- Should status and inventory changes require a reason and retain an audit history?
- What does deactivation mean for historical assignments and reporting?
- Should bulk inventory changes be supported, or only individual spot edits?
