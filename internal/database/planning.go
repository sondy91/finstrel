package database

import (
	"database/sql"
	"encoding/json"
	"finstrel/internal/models"
	"finstrel/internal/schedule"
	"fmt"
	"sort"
	"time"
)

// Additive only: old bill rows, IDs, due days and amounts are preserved. Older
// builds must not be used to forecast new non-monthly rules (they cannot read them).
func createPlanningTables(tx *sql.Tx) error {
	for _, q := range []string{
		`CREATE TABLE IF NOT EXISTS settled_occurrences (kind TEXT NOT NULL CHECK(kind IN ('income','bill')), source_id INTEGER NOT NULL, date TEXT NOT NULL, PRIMARY KEY(kind,source_id,date))`,
		`CREATE TRIGGER IF NOT EXISTS remove_bill_settlements AFTER DELETE ON bills BEGIN DELETE FROM settled_occurrences WHERE kind='bill' AND source_id=OLD.id; END`,
		`CREATE TABLE IF NOT EXISTS category_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('Income','Expense')), UNIQUE(name,type))`,
		`CREATE TABLE IF NOT EXISTS category_group_members (category_id INTEGER PRIMARY KEY REFERENCES categories(id) ON DELETE CASCADE, group_id INTEGER NOT NULL REFERENCES category_groups(id) ON DELETE CASCADE)`,
		`CREATE TABLE IF NOT EXISTS budget_funding_settings (id INTEGER PRIMARY KEY CHECK(id=1), round_up INTEGER NOT NULL DEFAULT 0)`,
		`CREATE TABLE IF NOT EXISTS budget_recurring_funding (period_id INTEGER NOT NULL REFERENCES budget_periods(id) ON DELETE CASCADE, bill_id INTEGER NOT NULL, category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE, name TEXT NOT NULL, cadence TEXT NOT NULL, payment_amount REAL NOT NULL, amount REAL NOT NULL, PRIMARY KEY(period_id,bill_id))`,
		`CREATE TRIGGER IF NOT EXISTS clear_envelope_recurring_funding AFTER DELETE ON budget_allocations BEGIN DELETE FROM budget_recurring_funding WHERE period_id=OLD.budget_period_id AND category_id=OLD.category_id; END`,
		`CREATE TABLE IF NOT EXISTS onboarding_draft (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL)`,
		`CREATE TABLE IF NOT EXISTS bank_account_labels (item_id TEXT NOT NULL, account_id TEXT NOT NULL, label TEXT NOT NULL, PRIMARY KEY(item_id, account_id))`,
		`CREATE TABLE IF NOT EXISTS bill_recurrences (bill_id INTEGER PRIMARY KEY REFERENCES bills(id) ON DELETE CASCADE, rule TEXT NOT NULL)`,
		`CREATE TABLE IF NOT EXISTS income_schedules (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, amount REAL NOT NULL CHECK(amount>=0), active INTEGER NOT NULL DEFAULT 1, rule TEXT NOT NULL)`,
		`CREATE TRIGGER IF NOT EXISTS remove_income_settlements AFTER DELETE ON income_schedules BEGIN DELETE FROM settled_occurrences WHERE kind='income' AND source_id=OLD.id; END`,
		`CREATE TABLE IF NOT EXISTS income_schedule_categories (schedule_id INTEGER PRIMARY KEY REFERENCES income_schedules(id) ON DELETE CASCADE, category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT)`,
		`CREATE TABLE IF NOT EXISTS budget_handoffs (id INTEGER PRIMARY KEY AUTOINCREMENT, source_period_id INTEGER NOT NULL UNIQUE REFERENCES budget_periods(id), target_period_id INTEGER NOT NULL UNIQUE REFERENCES budget_periods(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
		`CREATE TABLE IF NOT EXISTS budget_carry_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, handoff_id INTEGER NOT NULL REFERENCES budget_handoffs(id), category_id INTEGER NOT NULL REFERENCES categories(id), amount REAL NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
	} {
		if _, err := tx.Exec(q); err != nil {
			return err
		}
	}
	return nil
}

func decodeBillRule(bill *models.Bill, raw string) error {
	if raw == "" {
		bill.Schedule = schedule.Rule{Cadence: "monthly", AnchorDate: fmt.Sprintf("2000-01-%02d", bill.DueDay)}
		return nil
	}
	if err := json.Unmarshal([]byte(raw), &bill.Schedule); err != nil {
		return fmt.Errorf("invalid saved bill schedule: %w", err)
	}
	return bill.Schedule.Validate()
}

func SaveBillSchedule(bill models.Bill) (models.Bill, error) {
	rule, err := json.Marshal(bill.Schedule)
	if err != nil {
		return bill, err
	}
	anchor, _ := time.Parse(schedule.Layout, bill.Schedule.AnchorDate)
	bill.DueDay = anchor.Day()
	tx, err := GetDB().Begin()
	if err != nil {
		return bill, err
	}
	defer tx.Rollback()
	if bill.ID == 0 {
		res, e := tx.Exec(`INSERT INTO bills(name,amount,category_id,due_day,account_id,active) VALUES(?,?,?,?,?,?)`, bill.Name, bill.Amount, bill.CategoryID, bill.DueDay, bill.AccountID, bill.Active)
		if e != nil {
			return bill, e
		}
		bill.ID, err = res.LastInsertId()
		if err != nil {
			return bill, err
		}
	} else {
		res, e := tx.Exec(`UPDATE bills SET name=?,amount=?,category_id=?,due_day=?,account_id=?,active=? WHERE id=?`, bill.Name, bill.Amount, bill.CategoryID, bill.DueDay, bill.AccountID, bill.Active, bill.ID)
		if e != nil {
			return bill, e
		}
		if n, _ := res.RowsAffected(); n != 1 {
			return bill, sql.ErrNoRows
		}
	}
	if _, err = tx.Exec(`INSERT INTO bill_recurrences(bill_id,rule) VALUES(?,?) ON CONFLICT(bill_id) DO UPDATE SET rule=excluded.rule`, bill.ID, string(rule)); err != nil {
		return bill, err
	}
	return bill, tx.Commit()
}

func GetIncomeSchedules() ([]models.IncomeSchedule, error) {
	rows, err := GetDB().Query(`SELECT s.id,s.name,s.amount,s.active,s.rule,c.category_id FROM income_schedules s LEFT JOIN income_schedule_categories c ON c.schedule_id=s.id ORDER BY s.name,s.id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	incomes := []models.IncomeSchedule{}
	for rows.Next() {
		var i models.IncomeSchedule
		var raw string
		if err = rows.Scan(&i.ID, &i.Name, &i.Amount, &i.Active, &raw, &i.CategoryID); err != nil {
			return nil, err
		}
		if err = json.Unmarshal([]byte(raw), &i.Schedule); err != nil {
			return nil, err
		}
		incomes = append(incomes, i)
	}
	return incomes, rows.Err()
}

func DeleteIncomeSchedule(id int64) error {
	_, err := GetDB().Exec("DELETE FROM income_schedules WHERE id = ?", id)
	return err
}
func SaveIncomeSchedule(i models.IncomeSchedule) (models.IncomeSchedule, error) {
	rule, err := json.Marshal(i.Schedule)
	if err != nil {
		return i, err
	}
	tx, err := GetDB().Begin()
	if err != nil {
		return i, err
	}
	defer tx.Rollback()
	if i.ID == 0 {
		res, e := tx.Exec(`INSERT INTO income_schedules(name,amount,active,rule) VALUES(?,?,?,?)`, i.Name, i.Amount, i.Active, string(rule))
		if e != nil {
			return i, e
		}
		i.ID, err = res.LastInsertId()
		if err != nil {
			return i, err
		}
	} else {
		res, err := tx.Exec(`UPDATE income_schedules SET name=?,amount=?,active=?,rule=? WHERE id=?`, i.Name, i.Amount, i.Active, string(rule), i.ID)
		if err != nil {
			return i, err
		}
		if n, _ := res.RowsAffected(); n != 1 {
			return i, sql.ErrNoRows
		}
	}
	if i.CategoryID == nil {
		_, err = tx.Exec(`DELETE FROM income_schedule_categories WHERE schedule_id=?`, i.ID)
	} else {
		_, err = tx.Exec(`INSERT INTO income_schedule_categories(schedule_id,category_id) VALUES(?,?) ON CONFLICT(schedule_id) DO UPDATE SET category_id=excluded.category_id`, i.ID, *i.CategoryID)
	}
	if err != nil {
		return i, err
	}
	return i, tx.Commit()
}

func GetPlanningCalendar(from, to string) ([]models.CalendarEvent, error) {
	events := []models.CalendarEvent{}
	settled, err := settledOccurrences()
	if err != nil {
		return nil, err
	}
	incomes, err := GetIncomeSchedules()
	if err != nil {
		return nil, err
	}
	bills, err := GetBills()
	if err != nil {
		return nil, err
	}
	for _, i := range incomes {
		if !i.Active {
			continue
		}
		dates, e := schedule.Dates(i.Schedule, from, to)
		if e != nil {
			return nil, e
		}
		for _, d := range dates {
			events = append(events, models.CalendarEvent{Date: d, Kind: "income", SourceID: i.ID, Name: i.Name, Amount: i.Amount, Settled: settled[occurrenceKey("income", i.ID, d)]})
		}
	}
	for _, b := range bills {
		if !b.Active {
			continue
		}
		dates, e := schedule.Dates(b.Schedule, from, to)
		if e != nil {
			return nil, e
		}
		for _, d := range dates {
			events = append(events, models.CalendarEvent{Date: d, Kind: "bill", SourceID: b.ID, Name: b.Name, Amount: -b.Amount, Settled: settled[occurrenceKey("bill", b.ID, d)]})
		}
	}
	periods, err := GetBudgetPeriods()
	if err != nil {
		return nil, err
	}
	for _, p := range periods {
		for _, v := range []struct {
			date time.Time
			kind string
		}{{p.StartDate, "budget start"}, {p.EndDate, "budget end"}} {
			d := v.date.Format(schedule.Layout)
			if d >= from && d <= to {
				events = append(events, models.CalendarEvent{Date: d, Kind: v.kind, SourceID: p.ID, Name: p.Name + " (" + p.Status + ")"})
			}
		}
	}
	sort.SliceStable(events, func(i, j int) bool {
		if events[i].Date == events[j].Date {
			return events[i].Kind < events[j].Kind
		}
		return events[i].Date < events[j].Date
	})
	return events, nil
}

func occurrenceKey(kind string, id int64, date string) string {
	return fmt.Sprintf("%s:%d:%s", kind, id, date)
}

func settledOccurrences() (map[string]bool, error) {
	rows, err := GetDB().Query(`SELECT kind, source_id, date FROM settled_occurrences`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := map[string]bool{}
	for rows.Next() {
		var kind, date string
		var id int64
		if err := rows.Scan(&kind, &id, &date); err != nil {
			return nil, err
		}
		result[occurrenceKey(kind, id, date)] = true
	}
	return result, rows.Err()
}

// SetOccurrenceSettled marks an expected event without creating a ledger entry.
func SetOccurrenceSettled(kind string, id int64, date string, settled bool) error {
	if _, err := time.Parse(schedule.Layout, date); err != nil || id <= 0 {
		return fmt.Errorf("invalid occurrence")
	}
	var rule schedule.Rule
	if kind == "bill" {
		bills, err := GetBills()
		if err != nil {
			return err
		}
		found := false
		for _, b := range bills {
			if b.ID == id {
				rule = b.Schedule
				found = true
				break
			}
		}
		if !found {
			return sql.ErrNoRows
		}
	} else if kind == "income" {
		incomes, err := GetIncomeSchedules()
		if err != nil {
			return err
		}
		found := false
		for _, i := range incomes {
			if i.ID == id {
				rule = i.Schedule
				found = true
				break
			}
		}
		if !found {
			return sql.ErrNoRows
		}
	} else {
		return fmt.Errorf("invalid occurrence kind")
	}
	dates, err := schedule.Dates(rule, date, date)
	if err != nil {
		return err
	}
	if len(dates) != 1 {
		return fmt.Errorf("date is not an occurrence of this schedule")
	}
	if settled {
		_, err = GetDB().Exec(`INSERT OR IGNORE INTO settled_occurrences(kind,source_id,date) VALUES(?,?,?)`, kind, id, date)
	} else {
		_, err = GetDB().Exec(`DELETE FROM settled_occurrences WHERE kind=? AND source_id=? AND date=?`, kind, id, date)
	}
	return err
}
