package database

import "database/sql"

const statementReviewsSchema = `CREATE TABLE IF NOT EXISTS statement_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fingerprint TEXT NOT NULL UNIQUE,
    review TEXT NOT NULL
)`

// SaveStatementReview records an immutable review. A retry returns the original ID.
func SaveStatementReview(fingerprint, review string) (id int64, created bool, err error) {
	tx, err := GetDB().Begin()
	if err != nil {
		return 0, false, err
	}
	defer tx.Rollback()
	result, err := tx.Exec(`INSERT INTO statement_reviews (fingerprint, review) VALUES (?, ?) ON CONFLICT(fingerprint) DO NOTHING`, fingerprint, review)
	if err != nil {
		return 0, false, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return 0, false, err
	}
	if err = tx.QueryRow(`SELECT id FROM statement_reviews WHERE fingerprint = ?`, fingerprint).Scan(&id); err != nil {
		return 0, false, err
	}
	if err = tx.Commit(); err != nil {
		return 0, false, err
	}
	return id, count == 1, nil
}

func ListStatementReviews() (*sql.Rows, error) {
	return GetDB().Query(`SELECT id, json_extract(review, '$.label'), json_extract(review, '$.from'), json_extract(review, '$.to') FROM statement_reviews ORDER BY id DESC`)
}

func GetStatementReview(id int64) (string, error) {
	var review string
	err := GetDB().QueryRow(`SELECT review FROM statement_reviews WHERE id = ?`, id).Scan(&review)
	return review, err
}
