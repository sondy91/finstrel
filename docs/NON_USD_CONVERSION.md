# Non-USD Transaction Conversion

Status: implemented for bank feed imports (AS-50). Low-priority feature: the
household rarely uses non-USD transactions.

## Policy

Plaid's transaction `amount` is always denominated in the transaction's
reported currency (`iso_currency_code` / `unofficial_currency_code`); the API
has no USD amount field (verified against plaid-go v49). Conversion therefore
uses **automatic historical exchange rates** from Frankfurter (ECB daily
reference rates) via `internal/exchange`. The exchange client never receives
financial amounts; conversion happens in `internal/bankfeed`.

The rate date prefers the Plaid `authorized_date` (the day the transaction
occurred) and falls back to the posted `date`. Frankfurter observations may
precede the request date across weekends and holidays; the client enforces
staleness bounds and response sanity.

## Flow

```mermaid
flowchart TD
    A[Plaid sync: added / modified] --> B{Currency USD?}
    B -- yes --> C[Store row unchanged]
    B -- no --> D[rateDate = authorized_date else date]
    D --> E{Historical USD rate found?}
    E -- yes --> F[AmountUSD = Amount x Rate<br/>persist Rate + RateDate]
    E -- no --> G[Leave row unconverted<br/>excluded from budget totals]
    H[Rows stored before conversion existed] --> I{Non-USD and unconverted?}
    I -- yes --> J{Rate for posted date?}
    J -- yes --> F
    J -- no --> G
    C --> K[Vault save: versioned JSON,<br/>additive fields, no version bump]
    F --> K
    G --> K
```

## Storage

`bankfeed.Transaction` gains three additive fields:

| Field | JSON | Meaning |
| --- | --- | --- |
| `AmountUSD` | `amountUsd,omitempty` | Converted `Amount`; `nil` means unconverted. |
| `Rate` | `rate,omitempty` | USD per one unit of `Currency`. |
| `RateDate` | `rateDate,omitempty` | Rate observation date; may precede the transaction date. |

The vault snapshot format is not version-bumped: the fields are additive and
ignored by older readers. An older app that re-saves the vault drops the
conversions; totals then fall back to excluding foreign rows, which is the
safe direction. A newer app backfills legacy unconverted rows on the next
import using the posted date, because the authorization date is not stored.

## Failure behavior

- Rate unavailable (unofficial currency codes, exchange outage): the row stays
  unconverted, is excluded from totals, and is counted in
  `BudgetReview.UnsupportedCurrencyCount`. It is retried on later imports.
- One rate lookup per currency and date per import pass, including misses: an
  outage cannot stall a sync with one timeout per transaction.
- Rows attempted during the current pass are not retried by the backfill.
- Pending-to-posted transitions reconvert from the posted transaction's own
  dates; historical rates are stable, so stored conversions only move when
  the amount or date changes.

## Consumers

Budget review, closeout, carry, and forecast aggregate through
`reviewBudget`; reports aggregate independently in
`frontend/src/lib/reportData.ts`. Both count converted rows by `AmountUSD`
and keep the original currency and amount for display.
