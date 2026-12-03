package main

import (
	"encoding/json"
	"path/filepath"
	"strconv"
	"testing"

	"finstrel/internal/database"
	"github.com/stretchr/testify/require"
)

func TestStatementReviewPersistsWithoutPostingAndRetryKeepsOriginal(t *testing.T) {
	path := filepath.Join(t.TempDir(), "finstrel.db")
	require.NoError(t, database.InitDBAt(path))
	t.Cleanup(database.CloseDB)
	app := NewApp()
	account, err := app.AddAccount("Checking", "Checking", 500)
	require.NoError(t, err)
	category, err := app.AddCategory("Transfers", "Expense", nil)
	require.NoError(t, err)
	existing, err := app.AddTransaction("2026-11-05", -60, "Expense", "Card payment", category.ID, account.ID, "", "Cleared")
	require.NoError(t, err)
	input := statementReviewInput{
		Label: "Checking", Manual: strconv.FormatInt(account.ID, 10), Kind: "cash", From: "2026-11-01", To: "2026-11-30",
		Opening: 50_000, Closing: 44_000,
		Rows: []statementReviewRow{
			{Number: 2, Date: "2026-11-05", Description: "Card payment", Cents: -6_000},
			{Number: 3, Date: "2026-11-06", Description: "Purchase", Cents: -1_000},
			{Number: 4, Date: "2026-11-06", Description: "Purchase", Cents: -1_000},
		},
		Matches: []statementReviewMatch{{Number: 2, Source: "manual", Account: strconv.FormatInt(account.ID, 10), Entry: "manual-" + strconv.FormatInt(existing.ID, 10)}},
	}
	conflict := input
	match := input.Matches[0]
	match.Number = 3
	conflict.Matches = []statementReviewMatch{input.Matches[0], match}
	badPayload, err := json.Marshal(conflict)
	require.NoError(t, err)
	_, err = app.SaveStatementReview(string(badPayload))
	require.ErrorContains(t, err, "cannot match more than one")

	payload, err := json.Marshal(input)
	require.NoError(t, err)
	first, err := app.SaveStatementReview(string(payload))
	require.NoError(t, err)
	require.True(t, first.Created)

	database.CloseDB()
	require.NoError(t, database.OpenExistingDBAt(path))
	input.Rows[0], input.Rows[2] = input.Rows[2], input.Rows[0]
	input.Matches = nil
	retry, err := json.Marshal(input)
	require.NoError(t, err)
	again, err := app.SaveStatementReview(string(retry))
	require.NoError(t, err)
	require.Equal(t, StatementReviewSaved{ID: first.ID}, again)
	saved, err := app.GetStatementReview(first.ID)
	require.NoError(t, err)
	require.JSONEq(t, string(payload), saved)
	list, err := app.ListStatementReviews()
	require.NoError(t, err)
	require.Equal(t, []StatementReviewSummary{{ID: first.ID, Label: "Checking", From: input.From, To: input.To}}, list)
	transactions, err := app.GetTransactions()
	require.NoError(t, err)
	require.Len(t, transactions, 1)
	require.Equal(t, existing.ID, transactions[0].ID)
	accounts, err := app.GetAccounts()
	require.NoError(t, err)
	require.Equal(t, 440.0, accounts[0].CurrentBalance)

	require.NoError(t, database.ClearAllData())
	list, err = app.ListStatementReviews()
	require.NoError(t, err)
	require.Empty(t, list)
}
