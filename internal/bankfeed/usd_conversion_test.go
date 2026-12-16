package bankfeed

import (
	"context"
	"errors"
	"math"
	"testing"

	"finstrel/internal/exchange"
)

type fakeRates struct {
	rates map[string]exchange.Rate
	calls int
}

func (f *fakeRates) HistoricalUSD(ctx context.Context, base, date string) (exchange.Rate, error) {
	f.calls++
	rate, ok := f.rates[base+"|"+date]
	if !ok {
		return exchange.Rate{}, errors.New("invalid or stale exchange rate")
	}
	return rate, nil
}

func euroTx(id string, amount float64, authorized string) map[string]any {
	row := tx(id, amount)
	row["iso_currency_code"] = "EUR"
	if authorized != "" {
		row["authorized_date"] = authorized
	}
	return row
}

func syncFixture(t *testing.T, rows ...map[string]any) *Service {
	t.Helper()
	s, _ := fixtureService(t, func(path string, req map[string]any) (int, any) {
		if path == "/accounts/get" {
			return 200, map[string]any{"accounts": []any{accountFixture("depository", "checking")}}
		}
		if path != "/transactions/sync" {
			t.Errorf("unexpected %s", path)
			return apiFailure("UNEXPECTED")
		}
		if len(rows) == 0 {
			return 200, syncPage("", false, nil, nil, nil)
		}
		added := rows
		rows = nil
		return 200, syncPage("done", false, added, nil, nil)
	})
	return s
}

func TestSyncConvertsForeignCurrencyWithAuthorizedDate(t *testing.T) {
	s := syncFixture(t, euroTx("euro", 60, "2026-10-14"))
	fx := &fakeRates{rates: map[string]exchange.Rate{
		"EUR|2026-10-14": {Date: "2026-10-14", Base: "EUR", Quote: "USD", Rate: 1.09},
	}}
	s.fx = fx
	seed(t, s, record{Item: emptyItem("local-item", "Fixture Bank")})
	if _, err := s.Import(context.Background()); err != nil {
		t.Fatal(err)
	}
	state, err := s.vault.load()
	if err != nil {
		t.Fatal(err)
	}
	rows := state.Items[0].Item.Transactions
	if len(rows) != 1 {
		t.Fatalf("rows: %+v", rows)
	}
	row := rows[0]
	if row.Currency != "EUR" || row.Amount != -60 {
		t.Fatalf("original amount or currency changed: %+v", row)
	}
	// The rate lookup must use the authorization date, not the posted date.
	if fx.calls != 1 {
		t.Fatalf("rate calls: %d", fx.calls)
	}
	if row.AmountUSD == nil || math.Abs(*row.AmountUSD-(-60*1.09)) > 1e-9 {
		t.Fatalf("converted amount: %+v", row)
	}
	if row.Rate != 1.09 || row.RateDate != "2026-10-14" {
		t.Fatalf("stored rate: %+v", row)
	}
}

func TestSyncKeepsTransactionWhenRateUnavailable(t *testing.T) {
	s := syncFixture(t, euroTx("euro", 60, "2026-10-14"), euroTx("euro2", 25, "2026-10-14"))
	fx := &fakeRates{rates: map[string]exchange.Rate{}}
	s.fx = fx
	seed(t, s, record{Item: emptyItem("local-item", "Fixture Bank")})
	if _, err := s.Import(context.Background()); err != nil {
		t.Fatal(err)
	}
	state, err := s.vault.load()
	if err != nil {
		t.Fatal(err)
	}
	rows := state.Items[0].Item.Transactions
	if len(rows) != 2 {
		t.Fatalf("rows: %+v", rows)
	}
	for _, row := range rows {
		if row.AmountUSD != nil {
			t.Fatalf("unconverted row stored a conversion: %+v", row)
		}
	}
	// Both rows share one currency and date, so the miss is cached once.
	if fx.calls != 1 {
		t.Fatalf("missed lookups not cached: %d", fx.calls)
	}
}

func TestSyncSkipsUSDWithoutRateLookups(t *testing.T) {
	s := syncFixture(t, tx("usd", 12.5))
	fx := &fakeRates{rates: map[string]exchange.Rate{}}
	s.fx = fx
	seed(t, s, record{Item: emptyItem("local-item", "Fixture Bank")})
	if _, err := s.Import(context.Background()); err != nil {
		t.Fatal(err)
	}
	if fx.calls != 0 {
		t.Fatalf("USD transactions must not fetch rates: %d", fx.calls)
	}
}

func TestSyncBackfillsStoredUnconvertedRows(t *testing.T) {
	s := syncFixture(t)
	fx := &fakeRates{rates: map[string]exchange.Rate{
		"EUR|2026-10-15": {Date: "2026-10-14", Base: "EUR", Quote: "USD", Rate: 1.1},
	}}
	s.fx = fx
	r := record{Item: emptyItem("local-item", "Fixture Bank")}
	r.Item.Transactions = []Transaction{
		{ID: "old-euro", AccountID: "checking", Date: "2026-10-15", Description: "Trip", Currency: "EUR", Amount: -20},
	}
	seed(t, s, r)
	if _, err := s.Import(context.Background()); err != nil {
		t.Fatal(err)
	}
	state, err := s.vault.load()
	if err != nil {
		t.Fatal(err)
	}
	rows := state.Items[0].Item.Transactions
	if len(rows) != 1 {
		t.Fatalf("rows: %+v", rows)
	}
	row := rows[0]
	if row.AmountUSD == nil || math.Abs(*row.AmountUSD-(-20*1.1)) > 1e-9 {
		t.Fatalf("backfilled row: %+v", row)
	}
	// Backfills use the posted date; the observation may precede it.
	if fx.calls != 1 || row.RateDate != "2026-10-14" {
		t.Fatalf("backfill rate: calls=%d row=%+v", fx.calls, row)
	}
}
