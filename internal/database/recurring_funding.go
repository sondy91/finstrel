package database

import (
	"database/sql"
	"finstrel/internal/models"
	"finstrel/internal/schedule"
	"fmt"
	"math"
	"time"
)

func GetBudgetFundingRoundUp() (bool, error) {
	var round bool
	err := GetDB().QueryRow(`SELECT round_up FROM budget_funding_settings WHERE id=1`).Scan(&round)
	if err == sql.ErrNoRows {
		return false, nil
	}
	return round, err
}

func SetBudgetFundingRoundUp(round bool) error {
	_, err := GetDB().Exec(`INSERT INTO budget_funding_settings(id,round_up) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET round_up=excluded.round_up`, round)
	return err
}

// Funding uses a steady reserve per budget, not a forecast of payments due.
// Whole calendar months use 12 budgets/year; fixed weeks use 52 weeks/year.
func budgetsPerYear(start, end time.Time) float64 {
	next := end.AddDate(0, 0, 1)
	months := (next.Year()-start.Year())*12 + int(next.Month()-start.Month())
	if months > 0 && start.AddDate(0, months, 0).Equal(next) {
		return 12 / float64(months)
	}
	if start.Month() == end.Month() && start.Year() == end.Year() && ((start.Day() == 1 && end.Day() == 15) || (start.Day() == 16 && next.Day() == 1)) {
		return 24
	}
	days := int(end.Sub(start).Hours()/24) + 1
	if days%7 == 0 {
		return 52 / (float64(days) / 7)
	}
	return 365.2425 / float64(days)
}

func recurringPlan(tx *sql.Tx, start, end time.Time) ([]models.RecurringFunding, error) {
	var round bool
	err := tx.QueryRow(`SELECT round_up FROM budget_funding_settings WHERE id=1`).Scan(&round)
	if err != nil && err != sql.ErrNoRows {
		return nil, err
	}
	rows, err := tx.Query(`SELECT b.id,b.name,b.amount,b.category_id,b.due_day,COALESCE(r.rule,'') FROM bills b LEFT JOIN bill_recurrences r ON r.bill_id=b.id WHERE b.active=1 ORDER BY b.name,b.id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []models.RecurringFunding{}
	for rows.Next() {
		var bill models.Bill
		var raw string
		if err := rows.Scan(&bill.ID, &bill.Name, &bill.Amount, &bill.CategoryID, &bill.DueDay, &raw); err != nil {
			return nil, err
		}
		if err := decodeBillRule(&bill, raw); err != nil {
			return nil, err
		}
		var amount float64
		if bill.Schedule.Cadence == "once" || bill.Schedule.EndDate != "" {
			dates, err := schedule.Dates(bill.Schedule, start.Format(schedule.Layout), end.Format(schedule.Layout))
			if err != nil {
				return nil, err
			}
			amount = float64(len(dates)) * bill.Amount
		} else {
			annual := map[string]float64{"weekly": 52, "biweekly": 26, "threeweekly": 52.0 / 3, "semimonthly": 24, "monthly": 12, "bimonthly": 6, "yearly": 1}[bill.Schedule.Cadence]
			amount = bill.Amount * annual / budgetsPerYear(start, end)
		}
		if math.IsNaN(amount) || math.IsInf(amount, 0) {
			return nil, fmt.Errorf("recurring funding amount is too large")
		}
		precise := amount
		if round {
			amount = math.Ceil(amount - 1e-9)
		} else {
			amount = math.Ceil(amount*100-1e-9) / 100
		}
		if amount > 0 {
			result = append(result, models.RecurringFunding{BillID: bill.ID, CategoryID: bill.CategoryID, Name: bill.Name, Cadence: bill.Schedule.Cadence, PaymentAmount: bill.Amount, Amount: amount, PreciseAmount: precise})
		}
	}
	return result, rows.Err()
}

func GetRecurringFundingPlan(from, to string) ([]models.RecurringFunding, error) {
	start, err := time.Parse(schedule.Layout, from)
	if err != nil {
		return nil, err
	}
	end, err := time.Parse(schedule.Layout, to)
	if err != nil || end.Before(start) || end.Sub(start) > 366*24*time.Hour {
		return nil, fmt.Errorf("choose a budget range of one year or less")
	}
	tx, err := GetDB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	return recurringPlan(tx, start, end)
}

func GetBudgetRecurringFunding(periodID int64) ([]models.RecurringFunding, error) {
	rows, err := GetDB().Query(`SELECT f.bill_id,f.category_id,f.name,f.cadence,f.payment_amount,f.amount FROM budget_recurring_funding f JOIN budget_allocations a ON a.budget_period_id=f.period_id AND a.category_id=f.category_id WHERE f.period_id=? ORDER BY f.name,f.bill_id`, periodID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []models.RecurringFunding{}
	for rows.Next() {
		var item models.RecurringFunding
		if err := rows.Scan(&item.BillID, &item.CategoryID, &item.Name, &item.Cadence, &item.PaymentAmount, &item.Amount); err != nil {
			return nil, err
		}
		result = append(result, item)
	}
	return result, rows.Err()
}

func ApplyRecurringFunding(periodID int64) error {
	tx, err := GetDB().Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := applyRecurringFunding(tx, periodID); err != nil {
		return err
	}
	return tx.Commit()
}

// Snapshot each contribution so refreshing bills cannot add the same reserve
// twice, and changing/deleting a bill removes only its previous contribution.
func applyRecurringFunding(tx *sql.Tx, periodID int64, onlyCategory ...int64) error {
	var categoryID int64
	if len(onlyCategory) > 0 {
		categoryID = onlyCategory[0]
	}
	var from, to, status string
	if err := tx.QueryRow(`SELECT start_date,end_date,status FROM budget_periods WHERE id=?`, periodID).Scan(&from, &to, &status); err != nil {
		return err
	}
	if status != "Open" {
		return fmt.Errorf("reopen this budget before updating recurring funding")
	}
	if len(from) < 10 || len(to) < 10 {
		return fmt.Errorf("budget dates are invalid")
	}
	start, err := time.Parse(schedule.Layout, from[:10])
	if err != nil {
		return err
	}
	end, err := time.Parse(schedule.Layout, to[:10])
	if err != nil {
		return err
	}
	plan, err := recurringPlan(tx, start, end)
	if err != nil {
		return err
	}
	if categoryID != 0 {
		filtered := []models.RecurringFunding{}
		for _, line := range plan {
			if line.CategoryID == categoryID {
				filtered = append(filtered, line)
			}
		}
		plan = filtered
	}
	deltas := map[int64]float64{}
	rows, err := tx.Query(`SELECT f.category_id,SUM(f.amount) FROM budget_recurring_funding f JOIN budget_allocations a ON a.budget_period_id=f.period_id AND a.category_id=f.category_id WHERE f.period_id=? AND (?=0 OR f.category_id=?) GROUP BY f.category_id`, periodID, categoryID, categoryID)
	if err != nil {
		return err
	}
	for rows.Next() {
		var id int64
		var amount float64
		if err := rows.Scan(&id, &amount); err != nil {
			rows.Close()
			return err
		}
		deltas[id] -= amount
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()
	for _, item := range plan {
		deltas[item.CategoryID] += item.Amount
	}
	for id, delta := range deltas {
		if _, err := tx.Exec(`INSERT INTO budget_allocations(budget_period_id,category_id,allocated_amount) SELECT ?,id,default_amount FROM categories WHERE id=? ON CONFLICT(budget_period_id,category_id) DO NOTHING`, periodID, id); err != nil {
			return err
		}
		if _, err := tx.Exec(`UPDATE budget_allocations SET allocated_amount=ROUND(allocated_amount+?,2) WHERE budget_period_id=? AND category_id=?`, delta, periodID, id); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(`DELETE FROM budget_recurring_funding WHERE period_id=? AND (?=0 OR category_id=?)`, periodID, categoryID, categoryID); err != nil {
		return err
	}
	for _, item := range plan {
		if _, err := tx.Exec(`INSERT INTO budget_recurring_funding(period_id,bill_id,category_id,name,cadence,payment_amount,amount) VALUES(?,?,?,?,?,?,?)`, periodID, item.BillID, item.CategoryID, item.Name, item.Cadence, item.PaymentAmount, item.Amount); err != nil {
			return err
		}
	}
	return nil
}

// AddBudgetEnvelope reserves linked bills and extra spending in one transaction.
// Other envelopes retain their existing amounts and bill snapshots.
func AddBudgetEnvelope(periodID, categoryID int64, extra float64) (models.BudgetAllocation, error) {
	result := models.BudgetAllocation{BudgetPeriodID: periodID, CategoryID: categoryID}
	tx, err := GetDB().Begin()
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`INSERT INTO budget_allocations(budget_period_id,category_id,allocated_amount) VALUES(?,?,?)`, periodID, categoryID, extra); err != nil {
		return result, err
	}
	if err := applyRecurringFunding(tx, periodID, categoryID); err != nil {
		return result, err
	}
	if err := tx.QueryRow(`SELECT id,allocated_amount FROM budget_allocations WHERE budget_period_id=? AND category_id=?`, periodID, categoryID).Scan(&result.ID, &result.AllocatedAmount); err != nil {
		return result, err
	}
	return result, tx.Commit()
}
