package database

import (
	"database/sql"
	"finstrel/internal/models"
	"fmt"
)

// beginTransactionEdit takes the write lock before reading so concurrent
// writers wait for each other instead of failing a deferred lock upgrade.
func beginTransactionEdit() (*sql.Tx, error) {
	tx, err := GetDB().Begin()
	if err != nil {
		return nil, err
	}
	if _, err = tx.Exec(`UPDATE transactions SET amount=amount WHERE 0`); err != nil {
		tx.Rollback()
		return nil, err
	}
	return tx, nil
}

// UpdateTransaction replaces an entry and adjusts both accounts atomically.
func UpdateTransaction(t models.Transaction, today string) error {
	tx, err := beginTransactionEdit()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var oldAmount float64
	var oldAccount int64
	var oldDate, oldStatus string
	if err = tx.QueryRow(`SELECT amount, account_id, date, status FROM transactions WHERE id=?`, t.ID).Scan(&oldAmount, &oldAccount, &oldDate, &oldStatus); err != nil {
		return err
	}
	newDate := t.Date.UTC().Format("2006-01-02")
	if t.Status == "Cleared" && newDate > today && !(oldStatus == "Cleared" && len(oldDate) >= 10 && oldDate[:10] == newDate) {
		return fmt.Errorf("future-dated manual entries must remain pending until their date")
	}
	var categoryType string
	if err = tx.QueryRow(`SELECT type FROM categories WHERE id=?`, t.CategoryID).Scan(&categoryType); err != nil {
		return err
	}
	if categoryType != t.Type {
		return fmt.Errorf("category type does not match transaction type")
	}
	var accountID int64
	if err = tx.QueryRow(`SELECT id FROM accounts WHERE id=?`, t.AccountID).Scan(&accountID); err != nil {
		return err
	}
	_, err = tx.Exec(`UPDATE transactions SET date=?,amount=?,type=?,description=?,category_id=?,account_id=?,notes=?,status=? WHERE id=?`, t.Date.UTC().Format("2006-01-02 15:04:05"), t.Amount, t.Type, t.Description, t.CategoryID, t.AccountID, t.Notes, t.Status, t.ID)
	if err != nil {
		return err
	}
	if oldAccount != t.AccountID || oldAmount != t.Amount {
		if _, err = tx.Exec(`UPDATE accounts SET current_balance=current_balance-? WHERE id=?`, oldAmount, oldAccount); err != nil {
			return err
		}
		if _, err = tx.Exec(`UPDATE accounts SET current_balance=current_balance+? WHERE id=?`, t.Amount, t.AccountID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// DeleteTransaction reverses an entry's balance effect in the same transaction.
func DeleteTransaction(id int64) error {
	tx, err := beginTransactionEdit()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var amount float64
	var accountID int64
	if err = tx.QueryRow(`SELECT amount,account_id FROM transactions WHERE id=?`, id).Scan(&amount, &accountID); err != nil {
		return err
	}
	result, err := tx.Exec(`DELETE FROM transactions WHERE id=?`, id)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return sql.ErrNoRows
	}
	if _, err = tx.Exec(`UPDATE accounts SET current_balance=current_balance-? WHERE id=?`, amount, accountID); err != nil {
		return err
	}
	return tx.Commit()
}
