package main

import (
	"finstrel/internal/database"
	"finstrel/internal/schedule"
	"fmt"
	"math"
	"time"
)

func (a *App) GetScheduledIncomeForBudget(periodID int64) (map[int64]float64, error) {
	periods, err := database.GetBudgetPeriods()
	if err != nil {
		return nil, err
	}
	var start, end time.Time
	for _, period := range periods {
		if period.ID == periodID {
			start = period.StartDate
			end = period.EndDate
			break
		}
	}
	if start.IsZero() {
		return nil, fmt.Errorf("budget period not found")
	}
	incomes, err := database.GetIncomeSchedules()
	if err != nil {
		return nil, err
	}
	result := map[int64]float64{}
	for _, income := range incomes {
		if !income.Active || income.CategoryID == nil {
			continue
		}
		result[*income.CategoryID] += 0
		for cursor := start; !cursor.After(end); {
			chunkEnd := cursor.AddDate(5, 0, -1)
			if chunkEnd.After(end) {
				chunkEnd = end
			}
			dates, err := schedule.Dates(income.Schedule, cursor.Format(schedule.Layout), chunkEnd.Format(schedule.Layout))
			if err != nil {
				return nil, fmt.Errorf("calculate %s: %w", income.Name, err)
			}
			result[*income.CategoryID] += float64(len(dates)) * income.Amount
			cursor = chunkEnd.AddDate(0, 0, 1)
		}
		if math.IsInf(result[*income.CategoryID], 0) {
			return nil, fmt.Errorf("income total is too large")
		}
	}
	return result, nil
}

func (a *App) GetBudgetDefaultAmountsFromPeriod(periodID int64) (map[int64]float64, error) {
	if periodID <= 0 {
		return nil, fmt.Errorf("choose a budget period")
	}
	return database.GetBudgetDefaultAmountsFromPeriod(periodID)
}

func (a *App) SaveBudgetDefaults(amounts map[int64]float64) error {
	return a.SaveBudgetDefaultsAndPeriod(amounts, 0)
}

func (a *App) SaveBudgetDefaultsAndPeriod(amounts map[int64]float64, periodID int64) error {
	if periodID < 0 {
		return fmt.Errorf("invalid budget period")
	}
	for id, amount := range amounts {
		if id <= 0 || amount < 0 || math.IsNaN(amount) || math.IsInf(amount, 0) {
			return fmt.Errorf("enter a finite, non-negative amount for each category")
		}
	}
	return database.SaveBudgetDefaultsAndPeriod(amounts, periodID)
}
