package models

import "finstrel/internal/schedule"

type IncomeSchedule struct {
	ID         int64         `json:"id"`
	Name       string        `json:"name"`
	Amount     float64       `json:"amount"`
	Active     bool          `json:"active"`
	CategoryID *int64        `json:"categoryId"`
	Schedule   schedule.Rule `json:"schedule"`
}

type CalendarEvent struct {
	Settled  bool    `json:"settled"`
	Date     string  `json:"date"`
	Kind     string  `json:"kind"`
	SourceID int64   `json:"sourceId"`
	Name     string  `json:"name"`
	Amount   float64 `json:"amount"`
}

type BudgetWindow struct {
	Start string `json:"start"`
	End   string `json:"end"`
}

type CarryStatus struct {
	SourceID     int64             `json:"sourceId"`
	SourceName   string            `json:"sourceName"`
	SourceStatus string            `json:"sourceStatus"`
	Amounts      map[int64]float64 `json:"amounts"`
	Changes      map[int64]float64 `json:"changes"`
	ReviewError  string            `json:"reviewError"`
}

type BudgetReview struct {
	ExpectedScheduledIncome  float64             `json:"expectedScheduledIncome"`
	ActiveIncomeSchedules    int                 `json:"activeIncomeSchedules"`
	SpentByCategory          map[int64]float64   `json:"spentByCategory"`
	IncomeByCategory         map[int64]float64   `json:"incomeByCategory"`
	UncategorizedCount       int                 `json:"uncategorizedCount"`
	UnsupportedCurrencyCount int                 `json:"unsupportedCurrencyCount"`
	ConvertedCurrencyCount   int                 `json:"convertedCurrencyCount"`
	PossibleBankOverlap      bool                `json:"possibleBankOverlap"`
	ManualCount              int                 `json:"manualCount"`
	ManualPending            int                 `json:"manualPending"`
	ManualExpenses           float64             `json:"manualExpenses"`
	PlannedExpenses          float64             `json:"plannedExpenses"`
	ImportedCount            int                 `json:"importedCount"`
	ImportedPending          int                 `json:"importedPending"`
	ImportedExpensesUSD      float64             `json:"importedExpensesUSD"`
	Environment              string              `json:"environment"`
	BankNotice               string              `json:"bankNotice"`
	Imported                 []ReviewTransaction `json:"imported"`
}
type ReviewTransaction struct {
	Date        string   `json:"date"`
	Institution string   `json:"institution"`
	Description string   `json:"description"`
	Category    string   `json:"category"`
	Currency    string   `json:"currency"`
	Amount      float64  `json:"amount"`
	AmountUSD   *float64 `json:"amountUsd,omitempty"`
	Pending     bool     `json:"pending"`
}
