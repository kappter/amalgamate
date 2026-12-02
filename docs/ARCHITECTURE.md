# Architecture and data model

## Proposed approach
Fast responsive web application, modular monolith initially, relational storage such as PostgreSQL when persistence and multi-tenancy are needed. These are recommendations, not selected dependencies. A versioned conceptual hypergraph supports arbitrary-size configurations; a relational implementation can represent hyperedges with join tables.

## Logical entities
| Entity | Responsibility |
|---|---|
| User / Membership | Identity, universe roles and permissions |
| Universe / PolicyVersion | Tenant boundary and governance |
| SeedBank / BankVersion | Importable hierarchical vocabulary |
| Concept / ConceptVersion | Stable identity and historical definitions |
| Amalgamation / AmalgamationVersion | Persistent encounter and specific configuration |
| Constituent | Version-to-concept association, contextual role |
| Evaluation | User position, action, confidence, rationale, timestamp |
| Contribution | Evidence, objections, additional concepts, artifacts |
| Crystallization | Recognition decision and resulting concept |
| LifecycleEvent / Lineage | State transitions and ancestry |
| BadgeDefinition / Award | Versioned achievement rules and results |
| IntellectualEvent | Auditable participation events |

## Invariants
Scope all tenant-owned data and authorization checks to a universe. Canonicalize unordered distinct constituent sets for duplicate detection, while preserving role-sensitive configurations where relevant. Use stable IDs, versioned definitions and explicit lineage. Never apply votes from one materially different configuration to another. Preserve evaluation history and derive current tallies from latest eligible votes. Make recognition transactional and idempotent. Keep evidence status separate from votes.

## Event-driven metrics
Record votes, proposals, revisions, concept investigations, accretions and lifecycle actions. Derive counters and badges from events, with cached projections if needed. Auditability does not override privacy deletion; define retention and redaction.

## Scaling
Generate encounters lazily, not every combination. For n distinct concepts, unordered k-concept combinations number n choose k. Index tenant, status, concept membership and recent activity; paginate Buzz queries; cache aggregates and add asynchronous jobs when warranted. Rate-limit proposals and expensive AI calls. Use explicit access controls for exports and cross-universe sharing.

## Security
Tenant isolation, least privilege, server-side authorization, secure authentication, backups, moderation, retention and deletion are requirements before production. Avoid storing sensitive student or family data in public repositories. No production security or performance testing has yet occurred.
