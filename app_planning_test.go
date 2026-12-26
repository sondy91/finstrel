package main

import (
	"finstrel/internal/bankfeed"
	"finstrel/internal/database"
	"finstrel/internal/models"
	"finstrel/internal/schedule"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func TestBudgetPresetsUseInclusiveDateRanges(t *testing.T) {
	app := NewApp()
	for _, tc := range []struct{ start, cadence, end string }{{"2026-10-23", "weekly", "2026-10-29"}, {"2026-10-23", "biweekly", "2026-11-05"}, {"2024-02-16", "semimonthly", "2024-02-29"}, {"2026-02-01", "monthly", "2026-02-28"}} {
		v, err := app.PreviewBudgetWindow(tc.start, tc.cadence)
		require.NoError(t, err)
		require.Equal(t, tc.end, v.End)
	}
	_, err := app.PreviewBudgetWindow("2026-10-09", "semimonthly")
	require.Error(t, err)
}

func TestOnboardingSetupIsAtomicAndProtectsExistingData(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	categories := []models.Category{{Name: "Food", Type: "Expense", DefaultAmount: 100}, {Name: "Food", Type: "Expense", DefaultAmount: 200}}
	incomes := []models.IncomeSchedule{{Name: "Pay", Amount: 500, Schedule: schedule.Rule{Cadence: "weekly", AnchorDate: "2026-10-02"}}}
	require.NoError(t, app.SaveOnboardingDraft(`{"step":10}`))
	err := app.SeedOnboarding("October", "2026-10-01", "2026-10-31", categories, incomes)
	require.Error(t, err)
	draft, err := app.GetOnboardingDraft()
	require.NoError(t, err)
	require.Equal(t, `{"step":10}`, draft, "failed setup must preserve the draft")
	cats, err := app.GetCategories()
	require.NoError(t, err)
	require.Empty(t, cats)
	periods, err := app.GetBudgetPeriods()
	require.NoError(t, err)
	require.Empty(t, periods)
	incomeRows, err := app.GetIncomeSchedules()
	require.NoError(t, err)
	require.Empty(t, incomeRows)
	require.NoError(t, app.SeedOnboarding("October", "2026-10-01", "2026-10-31", categories[:1], incomes))
	draft, err = app.GetOnboardingDraft()
	require.NoError(t, err)
	require.Empty(t, draft, "successful setup clears its draft atomically")
	require.Error(t, app.SeedOnboarding("October", "2026-10-01", "2026-10-31", categories[:1], incomes))
	periods, err = app.GetBudgetPeriods()
	require.NoError(t, err)
	require.Len(t, periods, 1)
	incomeRows, err = app.GetIncomeSchedules()
	require.NoError(t, err)
	require.Len(t, incomeRows, 1)
	require.True(t, incomeRows[0].Active)
	require.NotNil(t, incomeRows[0].CategoryID)
	cats, err = app.GetCategories()
	require.NoError(t, err)
	require.Equal(t, "Pay", cats[1].Name)
	require.Equal(t, "Income", cats[1].Type)
	require.Equal(t, 2500.0, cats[1].DefaultAmount)
	require.Equal(t, cats[1].ID, *incomeRows[0].CategoryID)
	allocations, err := app.GetBudgetAllocationsByBudgetPeriodID(periods[0].ID)
	require.NoError(t, err)
	require.Len(t, allocations, 2)
	require.Equal(t, 100.0, allocations[0].AllocatedAmount)
	require.Equal(t, 2500.0, allocations[1].AllocatedAmount)
}

func TestOnboardingWaitsForPendingDraftWrite(t *testing.T) {
	defer setupTempDBAppForAccount(t)()
	writer, err := database.GetDB().Begin()
	require.NoError(t, err)
	defer writer.Rollback()
	_, err = writer.Exec(`INSERT INTO onboarding_draft(id,data) VALUES(1,'{"step":10}')`)
	require.NoError(t, err)
	complete := make(chan error, 1)
	go func() {
		complete <- NewApp().SeedOnboarding("December", "2026-12-01", "2026-12-31", []models.Category{
			{Name: "Groceries", Type: "Expense", DefaultAmount: 250},
			{Name: "Rent/Mortgage", Type: "Expense", DefaultAmount: 1000},
			{Name: "Savings", Type: "Expense", DefaultAmount: 100},
		}, []models.IncomeSchedule{
			{Name: "First paycheck", Amount: 500, Active: true, Schedule: schedule.Rule{Cadence: "biweekly", AnchorDate: "2026-11-27"}},
			{Name: "Second paycheck", Amount: 300, Active: true, Schedule: schedule.Rule{Cadence: "weekly", AnchorDate: "2026-11-27"}},
		})
	}()
	select {
	case err := <-complete:
		t.Fatalf("starter creation should wait for the pending writer, returned %v", err)
	case <-time.After(100 * time.Millisecond):
	}
	require.NoError(t, writer.Commit())
	select {
	case err := <-complete:
		require.NoError(t, err)
	case <-time.After(3 * time.Second):
		t.Fatal("starter creation did not finish after the draft write committed")
	}
	app := NewApp()
	periods, err := app.GetBudgetPeriods()
	require.NoError(t, err)
	require.Len(t, periods, 1)
	allocations, err := app.GetBudgetAllocationsByBudgetPeriodID(periods[0].ID)
	require.NoError(t, err)
	require.Len(t, allocations, 5)
	incomes, err := app.GetIncomeSchedules()
	require.NoError(t, err)
	require.Len(t, incomes, 2)
	draft, err := app.GetOnboardingDraft()
	require.NoError(t, err)
	require.Empty(t, draft)
}

func TestBudgetReviewCountsIndependentIncomeSchedules(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	period, err := app.AddBudgetPeriod("October", "2026-10-01", "2026-10-31", "Open")
	require.NoError(t, err)
	for _, income := range []models.IncomeSchedule{
		{Name: "Weekly", Amount: 100, Active: true, Schedule: schedule.Rule{Cadence: "weekly", AnchorDate: "2026-10-02"}},
		{Name: "Biweekly", Amount: 200, Active: true, Schedule: schedule.Rule{Cadence: "biweekly", AnchorDate: "2026-10-02"}},
		{Name: "Twice monthly", Amount: 300, Active: true, Schedule: schedule.Rule{Cadence: "semimonthly", AnchorDate: "2026-10-01", SecondDay: 15}},
		{Name: "Monthly", Amount: 400, Active: true, Schedule: schedule.Rule{Cadence: "monthly", AnchorDate: "2026-10-05"}},
		{Name: "Inactive", Amount: 999, Active: false, Schedule: schedule.Rule{Cadence: "weekly", AnchorDate: "2026-10-01"}},
	} {
		_, err = app.SaveIncomeSchedule(income)
		require.NoError(t, err)
	}
	review, err := reviewBudget(period.ID, func() (bankfeed.View, error) { return bankfeed.View{}, nil })
	require.NoError(t, err)
	require.Equal(t, 4, review.ActiveIncomeSchedules)
	require.Equal(t, 2100.0, review.ExpectedScheduledIncome)
}

func TestReviewIncludesCategorizedBankTransactions(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	category, err := app.AddCategoryWithDefault("Food", "Expense", nil, 100)
	require.NoError(t, err)
	income, err := app.AddCategoryWithDefault("Pay", "Income", nil, 1000)
	require.NoError(t, err)
	period, err := app.AddBudgetPeriod("January", "2020-01-01", "2020-01-31", "Open")
	require.NoError(t, err)
	review, err := reviewBudget(period.ID, func() (bankfeed.View, error) {
		return bankfeed.View{Items: []bankfeed.Item{{Transactions: []bankfeed.Transaction{
			{Date: "2020-01-20", Currency: "USD", Amount: -35, BudgetCategoryID: category.ID},
			{Date: "2020-01-21", Currency: "USD", Amount: 5, BudgetCategoryID: category.ID},
			{Date: "2020-01-22", Currency: "USD", Amount: -20},
			{Date: "2020-01-23", Currency: "USD", Amount: -100, BudgetCategoryID: category.ID, ExcludeFromBudget: true},
			{Date: "2020-01-24", Currency: "USD", Amount: -25, ExcludeFromBudget: true},
			{Date: "2020-01-25", Currency: "USD", Amount: 500, BudgetCategoryID: income.ID},
			{Date: "2020-02-01", Currency: "USD", Amount: -100, BudgetCategoryID: category.ID},
		}}}, ArchivedItems: []bankfeed.Item{{Transactions: []bankfeed.Transaction{{Date: "2020-01-20", Currency: "USD", Amount: -10, BudgetCategoryID: category.ID}}}}}, nil
	})
	require.NoError(t, err)
	require.Equal(t, 40.0, review.SpentByCategory[category.ID])
	require.Equal(t, 500.0, review.IncomeByCategory[income.ID])
	require.Equal(t, 1, review.UncategorizedCount)
}

func TestReviewUsesConvertedForeignAmounts(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	category, err := app.AddCategoryWithDefault("Food", "Expense", nil, 100)
	require.NoError(t, err)
	period, err := app.AddBudgetPeriod("January", "2020-01-01", "2020-01-31", "Open")
	require.NoError(t, err)
	converted := -22.0
	excluded := -5.5
	review, err := reviewBudget(period.ID, func() (bankfeed.View, error) {
		return bankfeed.View{Items: []bankfeed.Item{{Transactions: []bankfeed.Transaction{
			{Date: "2020-01-20", Currency: "EUR", Amount: -20, AmountUSD: &converted, Rate: 1.1, BudgetCategoryID: category.ID},
			{Date: "2020-01-21", Currency: "EUR", Amount: -10, BudgetCategoryID: category.ID},
			{Date: "2020-01-22", Currency: "EUR", Amount: -5, AmountUSD: &excluded, Rate: 1.1, BudgetCategoryID: category.ID, ExcludeFromBudget: true},
		}}}}, nil
	})
	require.NoError(t, err)
	require.Equal(t, 22.0, review.SpentByCategory[category.ID])
	require.Equal(t, 1, review.UnsupportedCurrencyCount)
	require.Equal(t, 1, review.ConvertedCurrencyCount)
	require.Equal(t, 3, review.ImportedCount)
	require.Len(t, review.Imported, 3)
	withConversion := 0
	for _, row := range review.Imported {
		if row.AmountUSD != nil {
			withConversion++
		}
	}
	require.Equal(t, 2, withConversion, "converted rows keep their USD amount for display")
}
func TestScheduledWritesRejectInvalidAmountsAndIncomeCategories(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	income, err := app.AddCategory("Pay", "Income", nil)
	require.NoError(t, err)
	rule := schedule.Rule{Cadence: "weekly", AnchorDate: "2026-10-02"}
	_, err = app.SaveBillSchedule(models.Bill{Name: "Plan", Amount: 20, CategoryID: income.ID, Schedule: rule, Active: true})
	require.Error(t, err)
	_, err = app.SaveIncomeSchedule(models.IncomeSchedule{Name: "Pay", Amount: -20, Schedule: rule})
	require.Error(t, err)
}

func TestReviewScopesManualSpendingToInclusivePeriod(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	account, err := app.AddAccount("Test", "Checking", 1000)
	require.NoError(t, err)
	category, err := app.AddCategoryWithDefault("Food", "Expense", nil, 100)
	require.NoError(t, err)
	period, err := app.AddBudgetPeriod("Old period", "2020-01-01", "2020-01-14", "Open")
	require.NoError(t, err)
	_, err = app.AddTransaction("2020-01-14T23:00:00Z", -25, "Expense", "Final day", category.ID, account.ID, "", "Pending")
	require.NoError(t, err)
	_, err = app.AddTransaction("2020-01-15", -30, "Expense", "Next period", category.ID, account.ID, "", "Cleared")
	require.NoError(t, err)
	review, err := reviewBudget(period.ID, func() (bankfeed.View, error) {
		return bankfeed.View{Environment: "sandbox", Items: []bankfeed.Item{}}, nil
	})
	require.NoError(t, err)
	require.Equal(t, 1, review.ManualCount)
	require.Equal(t, 1, review.ManualPending)
	require.Equal(t, float64(25), review.ManualExpenses)
	require.Equal(t, float64(100), review.PlannedExpenses)
	accounts, err := app.GetAccounts()
	require.NoError(t, err)
	require.Equal(t, float64(945), accounts[0].CurrentBalance)
}
