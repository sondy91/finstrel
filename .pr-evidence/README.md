# Finstrel PR evidence

[pr-evidence](https://github.com/sondy91/pr-evidence) uses this launcher to run the same scenario in a browser and in the native macOS app.

```sh
pr-evidence run .pr-evidence/scenarios/smoke.json
```

## Fixtures

A fixture is a list of `App` method calls, run in order against an empty ledger. IDs start at 1 in each table.

```json
[
  {"call": "AddAccount", "args": ["Checking", "Checking", 1000]},
  {"call": "AddCategoryWithDefault", "args": ["Groceries", "Expense", null, 300]},
  {"call": "AddBudgetPeriod", "args": ["October plan", "2026-10-01", "2026-10-31", "Open"]},
  {"call": "AddTransaction", "args": ["2026-10-05", -20, "Expense", "Corner market", 1, 1, "", "Cleared"]}
]
```

Argument order follows the Go signatures in `app*.go`. Expenses are negative. A `call` step can invoke the same methods mid-flow. Every fixture call must exist in the base commit too, so create newly added kinds of data through the UI.

## Isolation

- Each flow gets a throwaway home and ledger. Inherited environment variables, including Plaid credentials, are dropped.
- Bank feeds are empty. `StartBankLink` and `UnlockHousehold` are disabled.
- `tools/evidence` overlays its own entry point on `main.go` at build time, so normal builds are unchanged and older base commits work too.

## Notes

- The desktop window opens behind other windows and captures its own web view, so Screen Recording permission is not needed. Desktop runs require macOS.
- Desktop clicks and field reads go through the accessibility tree. Form input and key presses go through an in-page hook.
- Cleared entries cannot be future-dated, so seed past dates.
- The Budgets page auto-selects a budget only when it covers today. Click the period explicitly.
- Open a transaction with `View transaction <description>`.
