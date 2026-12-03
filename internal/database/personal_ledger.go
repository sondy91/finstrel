package database

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

// PersonalLedgerPath is independent of the launch directory and worktree.
func PersonalLedgerPath(configDir string) string {
	return filepath.Join(configDir, "finstrel", dbFileName)
}

// ImportPersonalLedger copies a selected ledger into its permanent location.
// Publishing the snapshot fails if another process already created a ledger.
func ImportPersonalLedger(ctx context.Context, source, destination string) error {
	if err := os.MkdirAll(filepath.Dir(destination), 0700); err != nil {
		return fmt.Errorf("prepare personal ledger directory: %w", err)
	}
	return createSnapshot(ctx, source, destination, true)
}

func OpenPersonalLedger(configDir string) error {
	destination := PersonalLedgerPath(configDir)
	if _, err := os.Lstat(destination); err == nil {
		return OpenExistingDBAt(destination)
	} else if !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("inspect personal ledger: %w", err)
	}
	if _, err := os.Lstat(dbFileName); errors.Is(err, os.ErrNotExist) {
		return InitDBAt(destination)
	} else if err != nil {
		return fmt.Errorf("inspect legacy ledger: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if err := ImportPersonalLedger(ctx, dbFileName, destination); err != nil && !errors.Is(err, os.ErrExist) {
		return fmt.Errorf("copy legacy ledger: %w", err)
	}
	return OpenExistingDBAt(destination)
}
