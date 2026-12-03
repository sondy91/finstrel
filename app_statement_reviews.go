package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"sort"
	"strconv"
	"strings"
	"time"

	"finstrel/internal/database"
)

type statementReviewRow struct {
	Number      int    `json:"number"`
	Date        string `json:"date"`
	Description string `json:"description"`
	Cents       int64  `json:"cents"`
}

type statementReviewMatch struct {
	Number  int    `json:"number"`
	Source  string `json:"source"`
	Account string `json:"account"`
	Entry   string `json:"entry"`
}

type statementReviewInput struct {
	Label     string                 `json:"label"`
	Manual    string                 `json:"manual"`
	Connected string                 `json:"connected"`
	Kind      string                 `json:"kind"`
	From      string                 `json:"from"`
	To        string                 `json:"to"`
	Opening   int64                  `json:"opening"`
	Closing   int64                  `json:"closing"`
	Rows      []statementReviewRow   `json:"rows"`
	Matches   []statementReviewMatch `json:"matches"`
}

type StatementReviewSaved struct {
	ID      int64 `json:"id"`
	Created bool  `json:"created"`
}

type StatementReviewSummary struct {
	ID    int64  `json:"id"`
	Label string `json:"label"`
	From  string `json:"from"`
	To    string `json:"to"`
}

func validateStatementReview(input statementReviewInput) (string, error) {
	validDate := func(value string) bool {
		date, err := time.Parse(time.DateOnly, value)
		return err == nil && date.Year() > 0 && date.Format(time.DateOnly) == value
	}
	const maxCents = 99_999_999_999_999
	validCents := func(value int64) bool { return value >= -maxCents && value <= maxCents }
	if strings.TrimSpace(input.Label) == "" || len(input.Label) > 1024 ||
		(input.Kind != "cash" && input.Kind != "card") || !validDate(input.From) || !validDate(input.To) ||
		input.From > input.To || !validCents(input.Opening) || !validCents(input.Closing) || len(input.Rows) == 0 ||
		(input.Manual == "" && input.Connected == "") {
		return "", errors.New("complete the statement account and balance details")
	}
	if input.Manual != "" {
		id, err := strconv.ParseInt(input.Manual, 10, 64)
		if err != nil || id <= 0 || strconv.FormatInt(id, 10) != input.Manual {
			return "", errors.New("invalid manual account")
		}
	}
	if input.Connected != "" {
		var parts []string
		if len(input.Connected) > 1024 || json.Unmarshal([]byte(input.Connected), &parts) != nil || len(parts) != 2 || parts[0] == "" || parts[1] == "" {
			return "", errors.New("invalid connected account")
		}
	}
	seenRows := make(map[int]bool, len(input.Rows))
	identity := make([]string, 0, len(input.Rows))
	for _, row := range input.Rows {
		if row.Number < 2 || seenRows[row.Number] || !validDate(row.Date) || row.Date < input.From || row.Date > input.To ||
			strings.TrimSpace(row.Description) == "" || !validCents(row.Cents) {
			return "", errors.New("statement contains an invalid row or a row outside its date range")
		}
		seenRows[row.Number] = true
		entry, err := json.Marshal([]any{row.Date, row.Cents, row.Description})
		if err != nil {
			return "", err
		}
		identity = append(identity, string(entry))
	}
	seenEntries := make(map[statementReviewMatch]bool, len(input.Matches))
	for _, match := range input.Matches {
		validAccount := (match.Source == "manual" && input.Manual != "" && match.Account == input.Manual) ||
			(match.Source == "connected" && input.Connected != "" && match.Account == input.Connected)
		if !seenRows[match.Number] || !validAccount || match.Entry == "" || len(match.Entry) > 1024 {
			return "", errors.New("statement contains an invalid match")
		}
		delete(seenRows, match.Number)
		match.Number = 0
		if seenEntries[match] {
			return "", errors.New("an existing entry cannot match more than one statement row")
		}
		seenEntries[match] = true
	}
	scope := "manual:" + input.Manual
	if input.Manual == "" {
		scope = "connected:" + input.Connected
	}
	// The sorted activity keeps repeated legitimate rows while ignoring file order and formatting.
	sort.Strings(identity)
	contents, err := json.Marshal(append([]string{scope}, identity...))
	if err != nil {
		return "", err
	}
	hash := sha256.Sum256(contents)
	return hex.EncodeToString(hash[:]), nil
}

// SaveStatementReview stages evidence only. It never posts activity to the ledger.
func (a *App) SaveStatementReview(payload string) (StatementReviewSaved, error) {
	if status, err := a.GetHouseholdStatus(); err != nil || status != "ready" {
		return StatementReviewSaved{}, errors.New("open the household before saving a statement")
	}
	var input statementReviewInput
	if len(payload) > 8*1024*1024 || json.Unmarshal([]byte(payload), &input) != nil {
		return StatementReviewSaved{}, errors.New("statement review is invalid or too large")
	}
	fingerprint, err := validateStatementReview(input)
	if err != nil {
		return StatementReviewSaved{}, err
	}
	clean, err := json.Marshal(input)
	if err != nil {
		return StatementReviewSaved{}, errors.New("could not prepare the statement review")
	}
	id, created, err := database.SaveStatementReview(fingerprint, string(clean))
	if err != nil {
		return StatementReviewSaved{}, errors.New("could not save the statement review")
	}
	return StatementReviewSaved{ID: id, Created: created}, nil
}

func (a *App) ListStatementReviews() ([]StatementReviewSummary, error) {
	if status, err := a.GetHouseholdStatus(); err != nil || status != "ready" {
		return nil, errors.New("open the household before listing statements")
	}
	rows, err := database.ListStatementReviews()
	if err != nil {
		return nil, errors.New("could not list saved statements")
	}
	defer rows.Close()
	var result []StatementReviewSummary
	for rows.Next() {
		var item StatementReviewSummary
		if err = rows.Scan(&item.ID, &item.Label, &item.From, &item.To); err != nil {
			return nil, errors.New("could not read a saved statement")
		}
		result = append(result, item)
	}
	if err = rows.Err(); err != nil {
		return nil, errors.New("could not list saved statements")
	}
	return result, nil
}

func (a *App) GetStatementReview(id int64) (string, error) {
	if status, err := a.GetHouseholdStatus(); err != nil || status != "ready" {
		return "", errors.New("open the household before reading a statement")
	}
	review, err := database.GetStatementReview(id)
	if err != nil {
		return "", errors.New("could not find the saved statement")
	}
	return review, nil
}
