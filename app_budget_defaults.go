package main

import (
	"finstrel/internal/database"
	"fmt"
	"math"
)

func (a *App) GetBudgetDefaultAmountsFromPeriod(periodID int64) (map[int64]float64, error) {
	if periodID <= 0 {
		return nil, fmt.Errorf("choose a budget period")
	}
	return database.GetBudgetDefaultAmountsFromPeriod(periodID)
}

func (a *App) SaveBudgetDefaults(amounts map[int64]float64) error {
	for id, amount := range amounts {
		if id <= 0 || amount < 0 || math.IsNaN(amount) || math.IsInf(amount, 0) {
			return fmt.Errorf("enter a finite, non-negative amount for each category")
		}
	}
	return database.SaveBudgetDefaults(amounts)
}
