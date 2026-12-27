package main

import (
	"github.com/stretchr/testify/require"
	"testing"
)

func TestManualTransactionEditingMovesBalanceAndDeletionReversesIt(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()
	a, err := app.AddAccount("First", "Checking", 100)
	require.NoError(t, err)
	b, err := app.AddAccount("Second", "Checking", 200)
	require.NoError(t, err)
	category, err := app.AddCategory("Food", "Expense", nil)
	require.NoError(t, err)
	entry, err := app.AddTransaction("2020-12-26", -10, "Expense", "Food", category.ID, a.ID, "", "Pending")
	require.NoError(t, err)
	require.NoError(t, app.UpdateTransaction(entry.ID, "2020-12-27", -15, "Expense", "Corrected", category.ID, b.ID, "memo", "Cleared"))
	accounts, err := app.GetAccounts()
	require.NoError(t, err)
	balances := map[int64]float64{}
	for _, acc := range accounts {
		balances[acc.ID] = acc.CurrentBalance
	}
	require.InDelta(t, 100, balances[a.ID], 0.001)
	require.InDelta(t, 185, balances[b.ID], 0.001)
	entries, err := app.GetTransactions()
	require.NoError(t, err)
	require.Len(t, entries, 1)
	require.Equal(t, "Cleared", entries[0].Status)
	require.Equal(t, "Corrected", entries[0].Description)
	require.Error(t, app.UpdateTransaction(entry.ID, "2020-12-27", -90, "Expense", "Invalid", category.ID, 999999, "", "Cleared"))
	require.NoError(t, app.DeleteTransaction(entry.ID))
	require.Error(t, app.DeleteTransaction(entry.ID))
	accounts, err = app.GetAccounts()
	require.NoError(t, err)
	for _, acc := range accounts {
		balances[acc.ID] = acc.CurrentBalance
	}
	require.InDelta(t, 100, balances[a.ID], 0.001)
	require.InDelta(t, 200, balances[b.ID], 0.001)
}
