package main

import (
	"finstrel/internal/database"
	"finstrel/internal/models"
	"finstrel/internal/schedule"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCategoryOrganizationInheritsTypeAndPreservesMoney(t *testing.T) {
	defer setupTempDBAppForAccount(t)()
	app := NewApp()
	utilities, err := app.SaveCategoryGroup(models.CategoryGroup{Name: "Utilities", Type: "Expense"})
	require.NoError(t, err)
	home, err := app.SaveCategoryGroup(models.CategoryGroup{Name: "Home", Type: "Expense"})
	require.NoError(t, err)
	income, err := app.SaveCategoryGroup(models.CategoryGroup{Name: "Earnings", Type: "Income"})
	require.NoError(t, err)
	water, err := app.SaveCategoryInGroup(0, "Water", &utilities.ID)
	require.NoError(t, err)
	require.Equal(t, "Expense", water.Type)
	require.Nil(t, water.ParentCategoryID)
	pay, err := app.SaveCategoryInGroup(0, "Salary", &income.ID)
	require.NoError(t, err)
	require.Equal(t, "Income", pay.Type)
	require.NoError(t, app.UpdateCategoryDefaultAmount(water.ID, 75))
	period, err := app.AddBudgetPeriod("December", "2026-12-01", "2026-12-31", "Open")
	require.NoError(t, err)
	updated, err := app.SaveCategoryInGroup(water.ID, "City water", &home.ID)
	require.NoError(t, err)
	require.Equal(t, 75.0, updated.DefaultAmount)
	require.Equal(t, water.ID, updated.ID)
	allocation, err := app.GetBudgetAllocation(period.ID, water.ID)
	require.NoError(t, err)
	require.Equal(t, 75.0, allocation.AllocatedAmount)
	_, err = app.SaveCategoryInGroup(water.ID, "Wrong type", &income.ID)
	require.Error(t, err)
	groups, err := app.GetCategoryGroups()
	require.NoError(t, err)
	for _, group := range groups {
		if group.ID == home.ID {
			require.Equal(t, []int64{water.ID}, group.CategoryIDs)
		}
		if group.ID == utilities.ID {
			require.Empty(t, group.CategoryIDs)
		}
	}
	cats, err := app.GetCategories()
	require.NoError(t, err)
	require.Contains(t, cats, updated, "failed moves roll back the name and membership")
	missing := int64(99999)
	_, err = app.SaveCategoryInGroup(0, "Orphan", &missing)
	require.Error(t, err)
	cats, err = app.GetCategories()
	require.NoError(t, err)
	require.Len(t, cats, 2, "failed creation must not leave an ungrouped duplicate")
	_, err = app.SaveCategoryInGroup(0, "No group", nil)
	require.Error(t, err)
	ungrouped, err := app.SaveCategoryInGroup(water.ID, "City water", nil)
	require.NoError(t, err)
	require.Equal(t, updated, ungrouped)
	groups, err = app.GetCategoryGroups()
	require.NoError(t, err)
	for _, group := range groups {
		if group.ID == home.ID {
			require.Empty(t, group.CategoryIDs)
		}
	}
}

func TestRecurringFundingSeparatesExtraSpendingAndPreservesPeriodEdits(t *testing.T) {
	defer setupTempDBAppForAccount(t)()
	app := NewApp()
	category, err := app.AddCategoryWithDefault("Memberships", "Expense", nil, 20)
	require.NoError(t, err)
	bill, err := app.SaveBillSchedule(models.Bill{Name: "Costco membership", Amount: 130, CategoryID: category.ID, Active: true, Schedule: schedule.Rule{Cadence: "yearly", AnchorDate: "2026-06-01"}})
	require.NoError(t, err)
	plan, err := app.GetRecurringFundingPlan("2026-12-01", "2026-12-31")
	require.NoError(t, err)
	require.Len(t, plan, 1)
	require.Equal(t, 10.84, plan[0].Amount)
	require.Equal(t, "Costco membership", plan[0].Name)
	fortnight, err := app.GetRecurringFundingPlan("2026-12-01", "2026-12-14")
	require.NoError(t, err)
	require.Equal(t, 5.0, fortnight[0].Amount)
	for _, test := range []struct {
		from, to string
		amount   float64
	}{
		{"2028-02-01", "2028-02-29", 10.84},
		{"2026-12-01", "2026-12-07", 2.5},
		{"2026-12-01", "2026-12-21", 7.5},
		{"2026-12-01", "2026-12-15", 5.42},
		{"2026-12-16", "2026-12-31", 5.42},
		{"2026-01-01", "2026-12-31", 130},
	} {
		plan, err := app.GetRecurringFundingPlan(test.from, test.to)
		require.NoError(t, err)
		require.Equal(t, test.amount, plan[0].Amount, test.from)
	}
	period, err := app.AddBudgetPeriod("December", "2026-12-01", "2026-12-31", "Open")
	require.NoError(t, err)
	allocation, err := app.GetBudgetAllocation(period.ID, category.ID)
	require.NoError(t, err)
	require.Equal(t, 30.84, allocation.AllocatedAmount)
	require.NoError(t, app.ApplyRecurringFunding(period.ID))
	allocation, err = app.UpdateBudgetAllocation(allocation.ID, 40.84)
	require.NoError(t, err)
	defaults, err := app.GetBudgetDefaultAmountsFromPeriod(period.ID)
	require.NoError(t, err)
	require.Equal(t, 30.0, defaults[category.ID], "copy only extra spending, excluding the recurring reserve")
	require.NoError(t, app.SetBudgetFundingRoundUp(true))
	unchanged, err := app.GetBudgetAllocation(period.ID, category.ID)
	require.NoError(t, err)
	require.Equal(t, 40.84, unchanged.AllocatedAmount)
	require.NoError(t, app.ApplyRecurringFunding(period.ID))
	updated, err := app.GetBudgetAllocation(period.ID, category.ID)
	require.NoError(t, err)
	require.Equal(t, 41.0, updated.AllocatedAmount)
	require.NoError(t, app.ApplyRecurringFunding(period.ID))
	updated, err = app.GetBudgetAllocation(period.ID, category.ID)
	require.NoError(t, err)
	require.Equal(t, 41.0, updated.AllocatedAmount, "refresh must not double fund")
	require.NoError(t, app.DeleteBill(bill.ID))
	require.NoError(t, app.ApplyRecurringFunding(period.ID))
	updated, err = app.GetBudgetAllocation(period.ID, category.ID)
	require.NoError(t, err)
	require.Equal(t, 30.0, updated.AllocatedAmount)
	require.NoError(t, app.UpdateBudgetPeriodStatus(period.ID, "Closed"))
	require.Error(t, app.ApplyRecurringFunding(period.ID))
}

func TestRecurringFundingFinitePlansAndPausedBills(t *testing.T) {
	defer setupTempDBAppForAccount(t)()
	app := NewApp()
	category, err := app.AddCategory("Bills", "Expense", nil)
	require.NoError(t, err)
	for _, bill := range []models.Bill{
		{Name: "Finished plan", Active: true, Amount: 80, Schedule: schedule.Rule{Cadence: "biweekly", AnchorDate: "2026-01-01", EndDate: "2026-11-01"}},
		{Name: "Paused", Active: false, Amount: 100, Schedule: schedule.Rule{Cadence: "monthly", AnchorDate: "2026-01-01"}},
		{Name: "Final installment", Active: true, Amount: 50, Schedule: schedule.Rule{Cadence: "biweekly", AnchorDate: "2026-12-01", EndDate: "2026-12-15"}},
		{Name: "One time", Active: true, Amount: 25, Schedule: schedule.Rule{Cadence: "once", AnchorDate: "2026-12-20"}},
	} {
		bill.CategoryID = category.ID
		_, err := app.SaveBillSchedule(bill)
		require.NoError(t, err)
	}
	plan, err := app.GetRecurringFundingPlan("2026-12-01", "2026-12-31")
	require.NoError(t, err)
	require.Len(t, plan, 2)
	require.Equal(t, 100.0, plan[0].Amount)
	require.Equal(t, 25.0, plan[1].Amount)
}

func TestCategoryGroupsDoNotHoldMoneyOrChangeCategoryIdentity(t *testing.T) {
	defer setupTempDBAppForAccount(t)()
	app := NewApp()
	category, err := app.AddCategoryWithDefault("Memberships", "Expense", nil, 12)
	require.NoError(t, err)
	income, err := app.AddCategory("Pay", "Income", nil)
	require.NoError(t, err)
	group, err := app.SaveCategoryGroup(models.CategoryGroup{Name: "Subscriptions & memberships", Type: "Expense", CategoryIDs: []int64{category.ID}})
	require.NoError(t, err)
	group.CategoryIDs = append(group.CategoryIDs, income.ID)
	_, err = app.SaveCategoryGroup(group)
	require.Error(t, err)
	groups, err := app.GetCategoryGroups()
	require.NoError(t, err)
	require.Equal(t, []int64{category.ID}, groups[0].CategoryIDs, "invalid edits roll back membership changes")
	require.NoError(t, app.DeleteCategoryGroup(group.ID))
	categories, err := app.GetCategories()
	require.NoError(t, err)
	require.Contains(t, categories, category)
	var sequence int
	var databaseName, path string
	require.NoError(t, database.GetDB().QueryRow("PRAGMA database_list").Scan(&sequence, &databaseName, &path))
	database.CloseDB()
	require.NoError(t, database.InitDBAt(path))
	categories, err = app.GetCategories()
	require.NoError(t, err)
	require.Contains(t, categories, category, "reopening preserves category IDs and default amounts")
	groups, err = database.GetCategoryGroups()
	require.NoError(t, err)
	require.Empty(t, groups)
}

func TestBudgetTemplateSaveIsAtomic(t *testing.T) {
	defer setupTempDBAppForAccount(t)()
	app := NewApp()
	category, err := app.AddCategoryWithDefault("Memberships", "Expense", nil, 20)
	require.NoError(t, err)
	require.Error(t, app.SaveBudgetTemplate(map[int64]float64{category.ID: 50, 99999: 10}, 0, true))
	categories, err := app.GetCategories()
	require.NoError(t, err)
	require.Contains(t, categories, category)
	round, err := app.GetBudgetFundingRoundUp()
	require.NoError(t, err)
	require.False(t, round)
}

func TestAddEnvelopeIncludesBillFundingAndCanBeRecreated(t *testing.T) {
	defer setupTempDBAppForAccount(t)()
	app := NewApp()
	period, err := app.AddBudgetPeriod("December", "2026-12-01", "2026-12-31", "Open")
	require.NoError(t, err)
	category, err := app.AddCategory("Memberships", "Expense", nil)
	require.NoError(t, err)
	_, err = app.SaveBillSchedule(models.Bill{Name: "Costco", Amount: 130, Active: true, CategoryID: category.ID, Schedule: schedule.Rule{Cadence: "yearly", AnchorDate: "2026-01-01"}})
	require.NoError(t, err)
	allocation, err := app.AddBudgetEnvelope(period.ID, category.ID, 5)
	require.NoError(t, err)
	require.Equal(t, 15.84, allocation.AllocatedAmount)
	require.NoError(t, app.DeleteBudgetAllocation(allocation.ID))
	lines, err := app.GetBudgetRecurringFunding(period.ID)
	require.NoError(t, err)
	require.Empty(t, lines)
	allocation, err = app.AddBudgetEnvelope(period.ID, category.ID, 0)
	require.NoError(t, err)
	require.Equal(t, 10.84, allocation.AllocatedAmount)
	require.NoError(t, app.ApplyRecurringFunding(period.ID))
	allocation, err = app.GetBudgetAllocation(period.ID, category.ID)
	require.NoError(t, err)
	require.Equal(t, 10.84, allocation.AllocatedAmount)
}
