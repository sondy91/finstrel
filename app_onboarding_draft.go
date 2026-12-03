package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"finstrel/internal/database"
)

func (a *App) GetOnboardingDraft() (string, error) {
	var data string
	err := database.GetDB().QueryRow("SELECT data FROM onboarding_draft WHERE id=1").Scan(&data)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return data, err
}

func (a *App) SaveOnboardingDraft(data string) error {
	if data == "" {
		_, err := database.GetDB().Exec("DELETE FROM onboarding_draft WHERE id=1")
		return err
	}
	if !json.Valid([]byte(data)) {
		return errors.New("invalid onboarding draft")
	}
	_, err := database.GetDB().Exec("INSERT INTO onboarding_draft(id,data) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data", data)
	return err
}
