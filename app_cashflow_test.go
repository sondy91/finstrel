package main

import (
	"finstrel/internal/bankfeed"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestCashFlowSummaryUsesSpendableCashBillsAndPeriodScopedEnvelopes(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()

	checking, err := app.AddAccount("Checking", "Checking", 1000)
	require.NoError(t, err)
	savings, err := app.AddAccount("Emergency fund", "Savings", 500)
	require.NoError(t, err)
	require.NoError(t, app.UpdateAccountCashFlowInclusion(savings.ID, false))
	groceries, err := app.AddCategory("Groceries", "Expense", nil)
	require.NoError(t, err)
	now := time.Now().UTC()
	period, err := app.AddBudgetPeriod("Current plan", now.AddDate(0, 0, -1).Format("2006-01-02"), now.AddDate(0, 0, 10).Format("2006-01-02"), "Open")
	require.NoError(t, err)
	allocation, err := app.GetBudgetAllocation(period.ID, groceries.ID)
	require.NoError(t, err)
	_, err = app.UpdateBudgetAllocation(allocation.ID, 300)
	require.NoError(t, err)
	_, err = app.AddTransaction(now.Format("2006-01-02"), -100, "Expense", "Food", groceries.ID, checking.ID, "", "Cleared")
	require.NoError(t, err)
	_, err = app.AddBill("Rent", 200, groceries.ID, now.Day(), nil, true)
	require.NoError(t, err)
	require.NoError(t, app.UpdateCashFlowSettings(now.AddDate(0, 0, 7).Format("2006-01-02"), 100))

	summary, err := cashFlowSummary(now, func() (bankfeed.View, error) { return bankfeed.View{}, nil })
	require.NoError(t, err)
	require.Equal(t, 900.0, summary.CashAvailable)
	require.Equal(t, 0.0, summary.UpcomingBills)
	require.Equal(t, 200.0, summary.FlexibleSpendingRemaining)
	require.Equal(t, 700.0, summary.ProjectedBalance)
	require.Equal(t, 600.0, summary.SafeToSpend)
	require.Equal(t, "On track", summary.Status)
}

func TestCashFlowIncludesCategorizedBankSpending(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	_, err := app.AddAccount("Checking", "Checking", 1000)
	require.NoError(t, err)
	category, err := app.AddCategoryWithDefault("Food", "Expense", nil, 100)
	require.NoError(t, err)
	_, err = app.AddBudgetPeriod("January", "2026-01-01", "2026-01-31", "Open")
	require.NoError(t, err)
	require.NoError(t, app.UpdateCashFlowSettings("2026-01-20", 0))
	summary, err := cashFlowSummary(time.Date(2026, 1, 10, 12, 0, 0, 0, time.UTC), func() (bankfeed.View, error) {
		return bankfeed.View{Items: []bankfeed.Item{{Transactions: []bankfeed.Transaction{{Date: "2026-01-05", Amount: -40, Currency: "USD", BudgetCategoryID: category.ID}}}}}, nil
	})
	require.NoError(t, err)
	require.Equal(t, 60.0, summary.FlexibleSpendingRemaining)
	require.Equal(t, 940.0, summary.ProjectedBalance)
}

func TestForecastCountsOnlyBillsBeyondEachEnvelope(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	_, err := app.AddAccount("Checking", "Checking", 1000)
	require.NoError(t, err)
	food, err := app.AddCategoryWithDefault("Food", "Expense", nil, 100)
	require.NoError(t, err)
	utilities, err := app.AddCategoryWithDefault("Utilities", "Expense", nil, 30)
	require.NoError(t, err)
	now := time.Date(2026, 12, 26, 12, 0, 0, 0, time.UTC)
	_, err = app.AddBudgetPeriod("December", "2026-12-01", "2026-12-31", "Open")
	require.NoError(t, err)
	_, err = app.AddBill("Power", 50, utilities.ID, 26, nil, true)
	require.NoError(t, err)
	_, err = app.AddBill("Food", 25, food.ID, 26, nil, true)
	require.NoError(t, err)
	require.NoError(t, app.UpdateCashFlowSettings("2026-12-30", 0))
	summary, err := cashFlowSummary(now, func() (bankfeed.View, error) { return bankfeed.View{}, nil })
	require.NoError(t, err)
	require.InDelta(t, 130, summary.FlexibleSpendingRemaining, 0.001)
	require.InDelta(t, 20, summary.UpcomingBills, 0.001)
	require.InDelta(t, 850, summary.ProjectedBalance, 0.001)
}
