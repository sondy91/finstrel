package models

// CategoryGroup organizes categories without holding money or transactions.
type CategoryGroup struct {
	ID          int64   `json:"id"`
	Name        string  `json:"name"`
	Type        string  `json:"type"`
	CategoryIDs []int64 `json:"categoryIds"`
}

// RecurringFunding is the reserved portion of a category's budget envelope.
type RecurringFunding struct {
	BillID        int64   `json:"billId"`
	CategoryID    int64   `json:"categoryId"`
	Name          string  `json:"name"`
	Cadence       string  `json:"cadence"`
	PaymentAmount float64 `json:"paymentAmount"`
	Amount        float64 `json:"amount"`
	PreciseAmount float64 `json:"preciseAmount"`
}
