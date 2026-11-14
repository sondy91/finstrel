package main

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"finstrel/internal/bankfeed"
	"finstrel/internal/database"
	"finstrel/internal/household"

	"github.com/stretchr/testify/require"
)

func TestUnlockHouseholdOpensBothStores(t *testing.T) {
	root := t.TempDir()
	t.Setenv("HOME", root)
	t.Setenv("PLAID_ENV", "sandbox")
	source := filepath.Join(root, "source.db")
	require.NoError(t, database.InitDBAt(source))
	_, err := database.GetDB().Exec("INSERT INTO accounts (name, type) VALUES ('Fixture', 'Checking')")
	require.NoError(t, err)
	database.CloseDB()
	t.Cleanup(database.CloseDB)
	service, err := bankfeed.New(nil)
	require.NoError(t, err)
	dir := filepath.Join(root, "shared")
	require.NoError(t, os.Mkdir(dir, 0700))
	require.NoError(t, service.StageSharedHousehold(context.Background(), dir, source, []byte("fictional passphrase")))
	a := &App{householdPath: dir}
	status, err := a.GetHouseholdStatus()
	require.NoError(t, err)
	require.Equal(t, "locked", status)
	_, err = a.bankService()
	require.Error(t, err)
	require.Error(t, a.UnlockHousehold("wrong"))
	status, err = a.GetHouseholdStatus()
	require.NoError(t, err)
	require.Equal(t, "locked", status)
	require.NoError(t, a.UnlockHousehold("fictional passphrase"))
	status, err = a.GetHouseholdStatus()
	require.NoError(t, err)
	require.Equal(t, "ready", status)
	accounts, err := database.GetAccounts()
	require.NoError(t, err)
	require.Len(t, accounts, 1)
	require.Equal(t, "Fixture", accounts[0].Name)
	view, err := a.GetBankFeedView()
	require.NoError(t, err)
	require.Empty(t, view.Items)
}

func TestStartupWaitsForSelectedHousehold(t *testing.T) {
	root := t.TempDir()
	t.Setenv("HOME", root)
	config, err := os.UserConfigDir()
	require.NoError(t, err)
	selection := filepath.Join(config, "finstrel", "household.json")
	require.NoError(t, household.WriteSelection(selection, filepath.Join(root, "shared")))
	a := NewApp()
	a.startup(context.Background())
	status, err := a.GetHouseholdStatus()
	require.NoError(t, err)
	require.Equal(t, "locked", status)
	_, err = a.bankService()
	require.Error(t, err)
}

func TestHouseholdSettingsFailureDoesNotUnlock(t *testing.T) {
	a := &App{householdErr: os.ErrPermission}
	_, err := a.GetHouseholdStatus()
	require.Error(t, err)
	require.Error(t, a.UnlockHousehold("passphrase"))
}
