package database

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestPersonalLedgerCarriesLegacyDataAcrossLaunchDirectories(t *testing.T) {
	config := t.TempDir()
	legacyDir := t.TempDir()
	otherDir := t.TempDir()
	t.Chdir(legacyDir)
	require.NoError(t, InitDB())
	_, err := GetDB().Exec("INSERT INTO categories(name, type) VALUES ('Groceries', 'Expense')")
	require.NoError(t, err)
	CloseDB()

	require.NoError(t, OpenPersonalLedger(config))
	var count int
	require.NoError(t, GetDB().QueryRow("SELECT count(*) FROM categories WHERE name='Groceries'").Scan(&count))
	require.Equal(t, 1, count)
	_, err = GetDB().Exec("UPDATE categories SET default_amount=250 WHERE name='Groceries'")
	require.NoError(t, err)
	CloseDB()

	require.NoError(t, os.Chdir(otherDir))
	require.NoError(t, OpenPersonalLedger(config))
	var amount float64
	require.NoError(t, GetDB().QueryRow("SELECT default_amount FROM categories WHERE name='Groceries'").Scan(&amount))
	require.Equal(t, 250.0, amount)
	CloseDB()
	require.NoFileExists(t, filepath.Join(otherDir, dbFileName))

	require.NoError(t, OpenExistingDBAt(filepath.Join(legacyDir, dbFileName)))
	defer CloseDB()
	require.NoError(t, GetDB().QueryRow("SELECT default_amount FROM categories WHERE name='Groceries'").Scan(&amount))
	require.Zero(t, amount)
}

func TestPersonalLedgerImportRejectsUnrecognizedFileAndExistingDestination(t *testing.T) {
	ctx := context.Background()
	path := PersonalLedgerPath(t.TempDir())
	source := filepath.Join(t.TempDir(), dbFileName)
	require.NoError(t, InitDBAt(source))
	CloseDB()
	empty := filepath.Join(t.TempDir(), "empty.db")
	require.NoError(t, os.WriteFile(empty, nil, 0600))
	require.ErrorContains(t, ImportPersonalLedger(ctx, empty, path), "not a recognized Finstrel ledger")
	require.NoFileExists(t, path)
	require.NoError(t, ImportPersonalLedger(ctx, source, path))
	require.ErrorIs(t, ImportPersonalLedger(ctx, source, path), os.ErrExist)
}
