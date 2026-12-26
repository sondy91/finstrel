package database

import (
	"encoding/json"
	"fmt"
	"math"

	"finstrel/internal/models"
	"finstrel/internal/schedule"
)

// SeedOnboarding creates the starter household atomically, without changing an existing ledger.
func SeedOnboarding(period models.BudgetPeriod, categories []models.Category, incomes []models.IncomeSchedule) error {
	tx, err := GetDB().Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// Reserve the SQLite writer before reading the empty-household guard. A
	// deferred read transaction cannot safely upgrade while draft saves write.
	// The draft is cleared only if the complete starter setup commits.
	if _, err = tx.Exec(`DELETE FROM onboarding_draft WHERE id=1`); err != nil {
		return err
	}
	var count int
	if err = tx.QueryRow(`SELECT (SELECT COUNT(*) FROM budget_periods) + (SELECT COUNT(*) FROM categories) + (SELECT COUNT(*) FROM income_schedules)`).Scan(&count); err != nil {
		return err
	}
	if count != 0 {
		return fmt.Errorf("starter setup requires an empty household")
	}
	for _, c := range categories {
		if _, err = tx.Exec(`INSERT INTO categories(name,type,default_amount) VALUES(?,?,?)`, c.Name, c.Type, c.DefaultAmount); err != nil {
			return err
		}
	}
	for index := range incomes {
		income := incomes[index]
		planned := 0.0
		for start := period.StartDate; !start.After(period.EndDate); {
			end := start.AddDate(5, 0, -1)
			if end.After(period.EndDate) {
				end = period.EndDate
			}
			dates, err := schedule.Dates(income.Schedule, start.Format(schedule.Layout), end.Format(schedule.Layout))
			if err != nil {
				return fmt.Errorf("calculate income for %s: %w", income.Name, err)
			}
			planned += float64(len(dates)) * income.Amount
			start = end.AddDate(0, 0, 1)
		}
		if math.IsInf(planned, 0) || math.IsNaN(planned) {
			return fmt.Errorf("income total is too large")
		}
		result, err := tx.Exec(`INSERT INTO categories(name,type,default_amount) VALUES(?,'Income',?)`, income.Name, planned)
		if err != nil {
			return fmt.Errorf("create income category for %s: %w", incomes[index].Name, err)
		}
		categoryID, err := result.LastInsertId()
		if err != nil {
			return err
		}
		incomes[index].CategoryID = &categoryID
	}
	result, err := tx.Exec(`INSERT INTO budget_periods(name,start_date,end_date,status) VALUES(?,?,?,'Open')`, period.Name, period.StartDate.Format("2006-01-02 15:04:05"), period.EndDate.Format("2006-01-02 15:04:05"))
	if err != nil {
		return err
	}
	id, err := result.LastInsertId()
	if err != nil {
		return err
	}
	if err = populateBudgetPeriodFromDefaults(tx, id); err != nil {
		return err
	}
	for _, income := range incomes {
		rule, e := json.Marshal(income.Schedule)
		if e != nil {
			return e
		}
		result, err := tx.Exec(`INSERT INTO income_schedules(name,amount,active,rule) VALUES(?,?,?,?)`, income.Name, income.Amount, true, string(rule))
		if err != nil {
			return err
		}
		scheduleID, err := result.LastInsertId()
		if err != nil {
			return err
		}
		if _, err = tx.Exec(`INSERT INTO income_schedule_categories(schedule_id,category_id) VALUES(?,?)`, scheduleID, *income.CategoryID); err != nil {
			return err
		}
	}
	return tx.Commit()
}
