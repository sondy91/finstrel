package database

import (
	"fmt"
	"math"
)

func GetBudgetDefaultAmountsFromPeriod(periodID int64) (map[int64]float64, error) {
	rows, err := GetDB().Query(`
		SELECT a.category_id, a.allocated_amount - COALESCE(carry.amount, 0)
			- COALESCE((SELECT SUM(f.amount) FROM budget_recurring_funding f WHERE f.period_id=a.budget_period_id AND f.category_id=a.category_id),0)
		FROM budget_allocations a
		LEFT JOIN (
			SELECT e.category_id, SUM(e.amount) AS amount
			FROM budget_handoffs h
			JOIN budget_carry_entries e ON e.handoff_id = h.id
			WHERE h.target_period_id = ?
			GROUP BY e.category_id
		) carry ON carry.category_id = a.category_id
		WHERE a.budget_period_id = ?`, periodID, periodID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	amounts := map[int64]float64{}
	for rows.Next() {
		var id int64
		var amount float64
		if err := rows.Scan(&id, &amount); err != nil {
			return nil, err
		}
		amounts[id] = math.Max(0, math.Round(amount*100)/100)
	}
	return amounts, rows.Err()
}

func SaveBudgetDefaults(amounts map[int64]float64) error {
	return SaveBudgetDefaultsAndPeriod(amounts, 0)
}

func SaveBudgetDefaultsAndPeriod(amounts map[int64]float64, periodID int64) error {
	return saveBudgetTemplate(amounts, periodID, nil)
}

func SaveBudgetTemplate(amounts map[int64]float64, periodID int64, round bool) error {
	return saveBudgetTemplate(amounts, periodID, &round)
}

func saveBudgetTemplate(amounts map[int64]float64, periodID int64, round *bool) error {
	tx, err := GetDB().Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if periodID != 0 {
		var status string
		if err := tx.QueryRow("SELECT status FROM budget_periods WHERE id=?", periodID).Scan(&status); err != nil {
			return err
		}
		if status != "Open" {
			return fmt.Errorf("select an open budget")
		}
	}
	for id, amount := range amounts {
		result, err := tx.Exec("UPDATE categories SET default_amount = ? WHERE id = ?", amount, id)
		if err != nil {
			return err
		}
		count, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if count != 1 {
			return fmt.Errorf("a category was removed; reopen Budget defaults and try again")
		}
		if periodID != 0 {
			var kind string
			if err := tx.QueryRow("SELECT type FROM categories WHERE id=?", id).Scan(&kind); err != nil {
				return err
			}
			if kind != "Income" {
				return fmt.Errorf("only income amounts can be applied to the selected budget")
			}
			if _, err := tx.Exec(`INSERT INTO budget_allocations(budget_period_id,category_id,allocated_amount) VALUES(?,?,?) ON CONFLICT(budget_period_id,category_id) DO UPDATE SET allocated_amount=excluded.allocated_amount`, periodID, id, amount); err != nil {
				return err
			}
		}
	}
	if round != nil {
		if _, err := tx.Exec(`INSERT INTO budget_funding_settings(id,round_up) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET round_up=excluded.round_up`, *round); err != nil {
			return err
		}
	}
	return tx.Commit()
}
