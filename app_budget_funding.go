package main

import (
	"finstrel/internal/database"
	"finstrel/internal/models"
	"fmt"
	"math"
	"strings"
)

func (a *App) GetCategoryGroups() ([]models.CategoryGroup, error) {
	return database.GetCategoryGroups()
}
func (a *App) SaveCategoryGroup(group models.CategoryGroup) (models.CategoryGroup, error) {
	return database.SaveCategoryGroup(group)
}

func (a *App) SaveCategoryInGroup(id int64, name string, groupID *int64) (models.Category, error) {
	category, err := database.SaveCategoryInGroup(id, name, groupID)
	if err != nil && strings.Contains(err.Error(), "UNIQUE constraint failed: categories.name") {
		return models.Category{}, fmt.Errorf("a category with that name already exists")
	}
	return category, err
}
func (a *App) DeleteCategoryGroup(id int64) error     { return database.DeleteCategoryGroup(id) }
func (a *App) GetBudgetFundingRoundUp() (bool, error) { return database.GetBudgetFundingRoundUp() }
func (a *App) SetBudgetFundingRoundUp(round bool) error {
	return database.SetBudgetFundingRoundUp(round)
}
func (a *App) GetRecurringFundingPlan(from, to string) ([]models.RecurringFunding, error) {
	return database.GetRecurringFundingPlan(from, to)
}
func (a *App) GetBudgetRecurringFunding(periodID int64) ([]models.RecurringFunding, error) {
	return database.GetBudgetRecurringFunding(periodID)
}
func (a *App) ApplyRecurringFunding(periodID int64) error {
	return database.ApplyRecurringFunding(periodID)
}

func (a *App) AddBudgetEnvelope(periodID, categoryID int64, extra float64) (models.BudgetAllocation, error) {
	if periodID <= 0 || categoryID <= 0 || extra < 0 || math.IsNaN(extra) || math.IsInf(extra, 0) {
		return models.BudgetAllocation{}, fmt.Errorf("choose a category and enter finite, non-negative extra spending")
	}
	return database.AddBudgetEnvelope(periodID, categoryID, extra)
}

func (a *App) SaveBudgetTemplate(amounts map[int64]float64, periodID int64, roundUp bool) error {
	if periodID < 0 {
		return fmt.Errorf("invalid budget period")
	}
	for id, amount := range amounts {
		if id <= 0 || amount < 0 || math.IsNaN(amount) || math.IsInf(amount, 0) {
			return fmt.Errorf("enter finite, non-negative extra spending amounts")
		}
	}
	return database.SaveBudgetTemplate(amounts, periodID, roundUp)
}
