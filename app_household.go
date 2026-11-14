package main

import (
	"errors"
	"path/filepath"

	"finstrel/internal/bankfeed"
	"finstrel/internal/database"

	"github.com/pkg/browser"
)

// GetHouseholdStatus prevents the frontend from opening a ledger while the
// selected shared household is still locked or its settings are invalid.
func (a *App) GetHouseholdStatus() (string, error) {
	a.householdMu.Lock()
	defer a.householdMu.Unlock()
	if a.householdErr != nil {
		return "", a.householdErr
	}
	if a.householdPath != "" && !a.householdUnlocked {
		return "locked", nil
	}
	return "ready", nil
}

// UnlockHousehold opens both shared data stores before exposing either one to
// normal app operations. It does not create or migrate a household.
func (a *App) UnlockHousehold(passphrase string) error {
	a.householdMu.Lock()
	defer a.householdMu.Unlock()
	if a.householdErr != nil || a.householdPath == "" || a.householdUnlocked || passphrase == "" {
		return errors.New("the shared household could not be opened")
	}
	service, err := bankfeed.New(browser.OpenURL)
	if err != nil {
		return errors.New("the shared household could not be opened")
	}
	secret := []byte(passphrase)
	defer clear(secret)
	shared, err := service.OpenSharedHousehold(a.householdPath, secret)
	if err != nil {
		return errors.New("the shared household could not be unlocked; check your passphrase and access")
	}
	if err = database.OpenExistingDBAt(filepath.Join(a.householdPath, "finstrel.db")); err != nil {
		return errors.New("the shared budget could not be opened; check access to the household")
	}
	a.bankMu.Lock()
	a.bankFeeds = shared
	a.bankMu.Unlock()
	a.householdUnlocked = true
	if a.ctx != nil {
		a.autoSyncBanks(a.ctx)
	}
	return nil
}
