package main

import (
	"finstrel/internal/database"
	"finstrel/internal/models"
	"finstrel/internal/schedule"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func TestManualEntryDateUsesLocalCalendarDay(t *testing.T) {
	zone, err := time.LoadLocation("America/Chicago")
	require.NoError(t, err)
	now := time.Date(2026, 12, 26, 19, 53, 0, 0, zone)
	today, _ := time.Parse("2006-01-02", "2026-12-26")
	tomorrow, _ := time.Parse("2006-01-02", "2026-12-27")
	require.NoError(t, validateManualTransactionDate(today, "Cleared", now))
	require.ErrorContains(t, validateManualTransactionDate(tomorrow, "Cleared", now), "must remain pending")
	require.NoError(t, validateManualTransactionDate(tomorrow, "Pending", now))
}

func TestFutureManualEntryMustBePendingOnCreateAndEdit(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	account, err := app.AddAccount("Checking", "Checking", 100)
	require.NoError(t, err)
	category, err := app.AddCategory("Food", "Expense", nil)
	require.NoError(t, err)
	tomorrow := time.Now().AddDate(0, 0, 1).Format("2006-01-02")
	_, err = app.AddTransaction(tomorrow, -10, "Expense", "Food", category.ID, account.ID, "", "Cleared")
	require.ErrorContains(t, err, "must remain pending")
	entry, err := app.AddTransaction(tomorrow, -10, "Expense", "Food", category.ID, account.ID, "", "Pending")
	require.NoError(t, err)
	err = app.UpdateTransaction(entry.ID, tomorrow, -20, "Expense", "Food", category.ID, account.ID, "", "Cleared")
	require.ErrorContains(t, err, "must remain pending")
	accounts, err := app.GetAccounts()
	require.NoError(t, err)
	require.InDelta(t, 90, accounts[0].CurrentBalance, 0.001)
	entries, err := app.GetTransactions()
	require.NoError(t, err)
	require.Len(t, entries, 1)
	require.Equal(t, "Pending", entries[0].Status)
	require.InDelta(t, -10, entries[0].Amount, .001)
}

func TestManualEntryPreservesRFC3339CalendarDate(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	account, err := app.AddAccount("Synthetic", "Checking", 100)
	require.NoError(t, err)
	category, err := app.AddCategory("Synthetic expense", "Expense", nil)
	require.NoError(t, err)

	for _, input := range []string{"2000-12-26", "2000-12-26T23:30:00-06:00"} {
		entry, err := app.AddTransaction(input, -1, "Expense", "Synthetic", category.ID, account.ID, "", "Cleared")
		require.NoError(t, err)
		require.Equal(t, "2000-12-26", entry.Date.Format("2006-01-02"))
	}
	entries, err := app.GetTransactions()
	require.NoError(t, err)
	require.Len(t, entries, 2)
	for _, entry := range entries {
		require.Equal(t, "2000-12-26", entry.Date.Format("2006-01-02"))
	}
}

func TestManualEntryRFC3339UsesStatedDayForFutureCheck(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	account, err := app.AddAccount("Synthetic", "Checking", 100)
	require.NoError(t, err)
	category, err := app.AddCategory("Synthetic expense", "Expense", nil)
	require.NoError(t, err)

	now := time.Now()
	today := now.Format("2006-01-02")
	tomorrow := now.AddDate(0, 0, 1).Format("2006-01-02")
	entry, err := app.AddTransaction(today+"T23:30:00-06:00", -1, "Expense", "Synthetic", category.ID, account.ID, "", "Cleared")
	require.NoError(t, err)
	require.Equal(t, today, entry.Date.Format("2006-01-02"))
	_, err = app.AddTransaction(tomorrow+"T00:30:00+14:00", -1, "Expense", "Synthetic", category.ID, account.ID, "", "Cleared")
	require.ErrorContains(t, err, "must remain pending")
}

func TestLegacyFutureClearedEntryCanBeCorrectedWithoutChangingDate(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	account, err := app.AddAccount("Checking", "Checking", 100)
	require.NoError(t, err)
	category, err := app.AddCategory("Food", "Expense", nil)
	require.NoError(t, err)
	future := time.Now().AddDate(0, 0, 1).Format("2006-01-02")
	later := time.Now().AddDate(0, 0, 2).Format("2006-01-02")
	day, err := time.Parse("2006-01-02", future)
	require.NoError(t, err)
	entry, err := database.AddTransaction(models.Transaction{Date: day, Amount: -10, Type: "Expense", Description: "Old", CategoryID: category.ID, AccountID: account.ID, Status: "Cleared"})
	require.NoError(t, err)
	require.NoError(t, app.UpdateTransaction(entry.ID, future, -10, "Expense", "Old", category.ID, account.ID, "", "Cleared"))
	require.NoError(t, app.UpdateTransaction(entry.ID, future, -15, "Expense", "Corrected", category.ID, account.ID, "", "Cleared"))
	require.ErrorContains(t, app.UpdateTransaction(entry.ID, later, -15, "Expense", "Corrected", category.ID, account.ID, "", "Cleared"), "must remain pending")
	accounts, err := app.GetAccounts()
	require.NoError(t, err)
	require.InDelta(t, 85, accounts[0].CurrentBalance, 0.001)
	require.NoError(t, app.UpdateTransaction(entry.ID, future, -15, "Expense", "Corrected", category.ID, account.ID, "", "Pending"))
	require.ErrorContains(t, app.UpdateTransaction(entry.ID, future, -15, "Expense", "Corrected", category.ID, account.ID, "", "Cleared"), "must remain pending")
}

func TestZeroAmountRecurringSchedulesRemainAvailableAsPlaceholders(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	category, err := app.AddCategory("Bills", "Expense", nil)
	require.NoError(t, err)
	rule := schedule.Rule{Cadence: "monthly", AnchorDate: "2026-12-26"}
	_, err = app.SaveBillSchedule(models.Bill{Name: "Estimate later", Amount: 0, CategoryID: category.ID, Active: true, Schedule: rule})
	require.NoError(t, err)
	_, err = app.SaveIncomeSchedule(models.IncomeSchedule{Name: "Pay later", Amount: 0, Active: true, Schedule: rule})
	require.NoError(t, err)
}
