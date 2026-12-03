# Finstrel product vision

Finstrel helps a household answer three questions from its own financial records. What happened to our money? Can we cover what is due? What changes if we choose a different plan? Envelope budgeting remains the place to decide what money is for. Financial planning adds reconciled history, an explanation of upcoming cash needs, and comparisons the household can act on.

## Product commitments

- The core workflow works offline with manual entry and local files. A subscription, paid API, bank link, or cloud model is never required. Optional bank feeds remain an additional source of evidence.
- Financial results come from deterministic Go calculations with explicit dates, inputs, assumptions, rounding, and rules. Users can trace a figure to supporting entries and see what was excluded.
- Distinguish confirmed history, unreconciled records, scheduled events, and projections. Show the accounts, date range, and coverage behind a total. A missing value stays unknown. An incomplete year stays incomplete.
- Keep household data and credentials local. Reuse the Go/Wails desktop app, SQLite ledger, and existing screens. Extend the existing encrypted bank store through a deliberate storage design before adding another sensitive data store.

## How it fits into the app

| Existing surface | Proposed role |
| --- | --- |
| Accounts and Transactions | Set balance checkpoints, review imports, match transfers, reconcile statements, and see the evidence behind debt payments. Add debt details to the relevant account. |
| Budgets and Calendar | Keep envelope allocations and scheduled bills and paychecks. Connect expected occurrences to cleared or pending activity so fulfilled obligations can be explained. |
| Dashboard | Answer whether cash covers obligations through the next payday, when a shortfall first occurs, and what is available above the chosen buffer. |
| Reports | Show actual spending, principal and interest, and eventually net worth over periods with known coverage. Make aggregates traceable to their source rows. |
| Planning, when comparisons earn a dedicated surface | Compare payoff and household scenarios with a shared starting point, visible assumptions, and an explanation of what changes. Keep hypothetical changes separate from actual records. |

## Decision model

Use deterministic rules and comparisons. First establish the balances, transactions, and obligations the user can verify. Then apply constraints such as due dates, minimum payments, and the cash buffer. Compare feasible scenarios on explicit measures such as earliest cash shortfall, payoff date, total interest, and ending liquidity. Show tradeoffs and let the household choose the objective. A lower interest bill can come with less cash available for an emergency.

Start with a handful of checks that suggest a concrete action and show the evidence. Candidate examples are a bill due before cash arrives, an expense with no envelope, or a loan payment that barely reduces principal under the terms entered. Surface a missing input when it changes the answer. Treat recurring merchant detection, fixed-rate payoff estimates, and what-if comparisons as separate candidates with different evidence requirements.

The first measure of success is a household reconciling a full statement or pay period, explaining the totals without a spreadsheet, and seeing which upcoming obligation sets its cash constraint. Later work can expand historical coverage and decision options as real household use shows where it helps. See the [implementation roadmap](ROADMAP.md).
