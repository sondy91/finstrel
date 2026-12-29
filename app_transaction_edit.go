package main

import (
	"finstrel/internal/database"
	"finstrel/internal/models"
	"fmt"
	"math"
	"time"
)

func (a *App) UpdateTransaction(id int64, date string, amount float64, kind, description string, categoryID, accountID int64, notes, status string) error {
	if id <= 0 || categoryID <= 0 || accountID <= 0 || math.IsNaN(amount) || math.IsInf(amount, 0) || amount == 0 {
		return fmt.Errorf("invalid transaction")
	}
	if (kind != "Income" && kind != "Expense") || (kind == "Income" && amount < 0) || (kind == "Expense" && amount > 0) {
		return fmt.Errorf("invalid transaction type or amount")
	}
	if status != "Pending" && status != "Cleared" {
		return fmt.Errorf("invalid transaction status")
	}
	parsed, err := time.Parse("2006-01-02", date)
	if err != nil {
		return fmt.Errorf("invalid transaction date")
	}
	return database.UpdateTransaction(models.Transaction{ID: id, Date: parsed, Amount: amount, Type: kind, Description: description, CategoryID: categoryID, AccountID: accountID, Notes: notes, Status: status}, time.Now().Format("2006-01-02"))
}

func (a *App) DeleteTransaction(id int64) error {
	if id <= 0 {
		return fmt.Errorf("invalid transaction id")
	}
	return database.DeleteTransaction(id)
}

// Manual entries represent calendar dates. Convert RFC3339 instants to the
// device's calendar before encoding that local date for UTC ledger storage.
func normalizeManualTransactionDate(date time.Time, location *time.Location) time.Time {
	date = date.In(location)
	year, month, day := date.Date()
	hour, minute, second := date.Clock()
	return time.Date(year, month, day, hour, minute, second, date.Nanosecond(), time.UTC)
}

// Compare the date stored in the ledger with the device's local calendar day.
func validateManualTransactionDate(date time.Time, status string, now time.Time) error {
	if status == "Cleared" && date.UTC().Format("2006-01-02") > now.Format("2006-01-02") {
		return fmt.Errorf("future-dated manual entries must remain pending until their date")
	}
	return nil
}
