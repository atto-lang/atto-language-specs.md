# Distributed actor services v1 (proposal)
Status: proposed; no backend conformance claimed.

## Contract
A logical service is a versioned interface, ownership boundary, supervisor group and resource policy. Placement is separate: local, process, node or external proxy. Logical identity is (namespace, service, shard); activation identity adds a monotonically increasing fencing epoch. Routes must not expose raw pointers across boundaries. Local fast paths preserve ownership and mailbox admission semantics.

## Deployment
A manifest declares interface version, artifact digest, desired replicas, placement constraints, isolation class, mailbox byte/message limits, memory budget and restart policy. The control plane reconciles desired and observed state using authenticated, authorized, idempotent operations with expected revision. Reject stale revisions and unsupported isolation requirements. Scaling down drains admissions, completes or cancels bounded work, releases leases and retires the activation. Stateful shard migration requires durable checkpoint, fencing and recovery; do not promise transparent migration without these mechanisms.

## Messaging
Versioned envelopes carry sender identity, destination, request ID, deadline and bounded payload. Remote transport authenticates peers and validates schema and limits before admission. Local and remote calls share explicit accepted/rejected/unknown outcomes; acceptance is not completion. No exactly-once claim; retries require idempotency or durable deduplication. Ordering is per declared stream, not global. Cancellation is cooperative and must release owned resources; remote cancellation is not proof of rollback.

## Isolation and observability
Actor isolation is not process isolation. Untrusted native code requires an appropriate external sandbox. Report per-actor owned allocation bytes, mailbox bytes, shared bytes separately, CPU time, lifecycle and restart counters; avoid double counting shared memory. Bound metric cardinality and never export payloads by default. Control plane uses least privilege and audit logs. No implicit cross-tenant routing.

## Verification obligations
Model admission, routing, fencing, draining and restart transitions. Invariants: at most one authoritative epoch per exclusive shard; stale epochs cannot commit; mailbox limits hold; failed admission leaves state unchanged; unauthorized operations cannot change desired state; retired activations cannot accept new work. Liveness is conditional on fair scheduling and available quorum/transport. Negative controls must detect stale epoch acceptance, duplicate activation, over-budget admission and unauthorized scale. Test local/process/node/proxy parity, partition recovery, cancellation, malformed envelopes, version mismatch and crash recovery. Require executed exact-head receipts; zero-step CI is NOT_EXECUTED.

## Implementation sequence
1. Shared service manifest and envelope schema in common-source.
2. Rust reference supervisor registry and bounded local transport.
3. Process and node adapters with explicit failure semantics.
4. Deployment stack reconciliation and actor telemetry.
5. Cross-language proxy SDK adapters.
6. Compiler/runtime parity across Java, Rust, LLVM, Forge, .NET, Cranelift, Wasm, Wasmtime and JS; unsupported capabilities explicitly rejected.
7. Model checking and differential conformance before production claims.
