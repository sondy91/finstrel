package main

import (
	"finstrel/internal/models"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestCarryBlockerReportsSeparateCounts(t *testing.T) {
	_, err := carryBalances(1, models.BudgetReview{UncategorizedCount: 2, UnsupportedCurrencyCount: 1})
	require.ErrorContains(t, err, "2 uncategorized; 1 unconverted")
	require.ErrorContains(t, err, "Counts may overlap")
}
