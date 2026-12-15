package main

import (
	"finstrel/internal/database"
	"finstrel/internal/models"
	"finstrel/internal/schedule"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestSaveBudgetDefaultsFromPeriodExcludesRollover(t *testing.T) {
	defer setupTempDBAppForAccount(t)()
	app := NewApp()
	food, err := app.AddCategoryWithDefault("Food", "Expense", nil, 100)
	require.NoError(t, err)
	rent, err := app.AddCategoryWithDefault("Rent", "Expense", nil, 700)
	require.NoError(t, err)
	first, err := app.AddBudgetPeriod("October", "2026-10-01", "2026-10-31", "Open")
	require.NoError(t, err)
	target, err := database.StartNextBudget(first.ID, models.BudgetPeriod{
		Name:      "November",
		StartDate: time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC),
		EndDate:   time.Date(2026, 11, 30, 0, 0, 0, 0, time.UTC),
	}, map[int64]float64{food.ID: 70, rent.ID: -25})
	require.NoError(t, err)
	require.NoError(t, database.ReconcileCarry(target.ID, map[int64]float64{food.ID: 75, rent.ID: -25}))
	foodAllocation, err := app.GetBudgetAllocation(target.ID, food.ID)
	require.NoError(t, err)
	_, err = app.UpdateBudgetAllocation(foodAllocation.ID, 200)
	require.NoError(t, err)

	plan, err := app.GetBudgetDefaultAmountsFromPeriod(target.ID)
	require.NoError(t, err)
	require.Equal(t, map[int64]float64{food.ID: 125, rent.ID: 700}, plan)
	require.Error(t, app.SaveBudgetDefaults(map[int64]float64{food.ID: 300, 99999: 50}))
	categories, err := app.GetCategories()
	require.NoError(t, err)
	require.Contains(t, categories, food)
	require.NoError(t, app.SaveBudgetDefaults(plan))

	next, err := app.AddBudgetPeriod("December", "2026-12-01", "2026-12-31", "Open")
	require.NoError(t, err)
	fresh, err := app.GetBudgetAllocation(next.ID, food.ID)
	require.NoError(t, err)
	require.Equal(t, 125.0, fresh.AllocatedAmount)
	source, err := app.GetBudgetAllocation(target.ID, food.ID)
	require.NoError(t, err)
	require.Equal(t, 200.0, source.AllocatedAmount)
}

func TestNewPeriodCopiesCategoryDefaultsAndPopulatePreservesEdits(t *testing.T) {
	cleanup := setupTempDBAppForAccount(t)
	defer cleanup()
	app := NewApp()

	expense, err := app.AddCategoryWithDefault("Groceries", "Expense", nil, 500)
	require.NoError(t, err)
	income, err := app.AddCategoryWithDefault("Paycheck", "Income", nil, 2500)
	require.NoError(t, err)
	now := time.Now()
	period, err := app.AddBudgetPeriod("October", now.Format("2006-01-02"), now.AddDate(0, 0, 30).Format("2006-01-02"), "Open")
	require.NoError(t, err)

	allocations, err := app.GetBudgetAllocationsByBudgetPeriodID(period.ID)
	require.NoError(t, err)
	require.Len(t, allocations, 2)
	amounts := map[int64]float64{}
	for _, allocation := range allocations {
		amounts[allocation.CategoryID] = allocation.AllocatedAmount
	}
	require.Equal(t, 500.0, amounts[expense.ID])
	require.Equal(t, 2500.0, amounts[income.ID])

	groceriesAllocation, err := app.GetBudgetAllocation(period.ID, expense.ID)
	require.NoError(t, err)
	_, err = app.UpdateBudgetAllocation(groceriesAllocation.ID, 450)
	require.NoError(t, err)
	updatedCategory, err := app.UpdateCategory(expense.ID, "Food", "Expense", nil, 600)
	require.NoError(t, err)
	require.Equal(t, "Food", updatedCategory.Name)
	require.NoError(t, app.PopulateBudgetPeriodFromDefaults(period.ID))
	groceriesAllocation, err = app.GetBudgetAllocation(period.ID, expense.ID)
	require.NoError(t, err)
	require.Equal(t, 450.0, groceriesAllocation.AllocatedAmount, "period edits must not be overwritten")

	secondPeriod, err := app.AddBudgetPeriod("November", now.AddDate(0, 1, 0).Format("2006-01-02"), now.AddDate(0, 1, 30).Format("2006-01-02"), "Open")
	require.NoError(t, err)
	secondGroceries, err := app.GetBudgetAllocation(secondPeriod.ID, expense.ID)
	require.NoError(t, err)
	require.Equal(t, 600.0, secondGroceries.AllocatedAmount)
}

func TestScheduledIncomeCanUpdateDefaultsAndSelectedBudget(t *testing.T) {
	defer setupTempDBAppForAccount(t)()
	app := NewApp()
	category, err := app.AddCategoryWithDefault("Pay", "Income", nil, 0)
	require.NoError(t, err)
	expense, err := app.AddCategoryWithDefault("Food", "Expense", nil, 100)
	require.NoError(t, err)
	period, err := app.AddBudgetPeriod("October", "2026-10-01", "2026-10-31", "Open")
	require.NoError(t, err)
	_, err = app.SaveIncomeSchedule(models.IncomeSchedule{Name: "Pay", Amount: 500, Active: true, CategoryID: &category.ID, Schedule: schedule.Rule{Cadence: "weekly", AnchorDate: "2026-10-02"}})
	require.NoError(t, err)
	amounts, err := app.GetScheduledIncomeForBudget(period.ID)
	require.NoError(t, err)
	require.Equal(t, 2500.0, amounts[category.ID])
	require.Error(t, app.SaveBudgetDefaultsAndPeriod(map[int64]float64{category.ID: 2500, expense.ID: 50}, period.ID))
	categories, err := app.GetCategories()
	require.NoError(t, err)
	require.Equal(t, 0.0, categories[0].DefaultAmount)
	require.NoError(t, app.SaveBudgetDefaultsAndPeriod(amounts, period.ID))
	allocation, err := app.GetBudgetAllocation(period.ID, category.ID)
	require.NoError(t, err)
	require.Equal(t, 2500.0, allocation.AllocatedAmount)
}
