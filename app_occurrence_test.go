package main

import (
	"finstrel/internal/bankfeed"
	"finstrel/internal/models"
	"finstrel/internal/schedule"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func TestSettledOccurrencesUpdateForecastWithoutChangingLedger(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	account, err := app.AddAccount("Checking", "Checking", 1000)
	require.NoError(t, err)
	category, err := app.AddCategory("Utilities", "Expense", nil)
	require.NoError(t, err)
	bill, err := app.SaveBillSchedule(models.Bill{Name: "Power", Amount: 50, CategoryID: category.ID, Active: true, Schedule: schedule.Rule{Cadence: "weekly", AnchorDate: "2026-12-26"}})
	require.NoError(t, err)
	income, err := app.SaveIncomeSchedule(models.IncomeSchedule{Name: "Pay", Amount: 500, Active: true, Schedule: schedule.Rule{Cadence: "weekly", AnchorDate: "2026-12-26"}})
	require.NoError(t, err)
	now := time.Date(2026, 12, 26, 12, 0, 0, 0, time.UTC)
	read := func() (bankfeed.View, error) { return bankfeed.View{}, nil }
	before, err := cashFlowSummary(now, read)
	require.NoError(t, err)
	require.Equal(t, "2026-12-26", before.NextPaycheckDate.Format(schedule.Layout))
	require.InDelta(t, 50, before.UpcomingBills, .001)
	require.NoError(t, app.SetOccurrenceSettled("bill", bill.ID, "2026-12-26", true))
	require.NoError(t, app.SetOccurrenceSettled("income", income.ID, "2026-12-26", true))
	after, err := cashFlowSummary(now, read)
	require.NoError(t, err)
	require.Equal(t, "2027-01-02", after.NextPaycheckDate.Format(schedule.Layout))
	require.InDelta(t, 50, after.UpcomingBills, .001) // the following week's bill remains due
	require.InDelta(t, 1000, after.CashAvailable, .001)
	transactions, err := app.GetTransactions()
	require.NoError(t, err)
	require.Empty(t, transactions)
	require.NotZero(t, account.ID)
	events, err := app.GetPlanningCalendar("2026-12-26", "2026-12-26")
	require.NoError(t, err)
	require.Len(t, events, 2)
	require.True(t, events[0].Settled)
	require.True(t, events[1].Settled)
	require.Error(t, app.SetOccurrenceSettled("bill", bill.ID, "2026-12-27", true))
	require.NoError(t, app.SetOccurrenceSettled("income", income.ID, "2026-12-26", false))
	restored, err := cashFlowSummary(now, read)
	require.NoError(t, err)
	require.Equal(t, "2026-12-26", restored.NextPaycheckDate.Format(schedule.Layout))
	require.Zero(t, restored.UpcomingBills)
}
