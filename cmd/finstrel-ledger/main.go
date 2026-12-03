package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"finstrel/internal/database"
)

func main() {
	if len(os.Args) != 3 || os.Args[1] != "import" {
		fmt.Fprintln(os.Stderr, "Usage: finstrel-ledger import /path/to/finstrel.db")
		os.Exit(2)
	}
	configDir, err := os.UserConfigDir()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	path := database.PersonalLedgerPath(configDir)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := database.ImportPersonalLedger(ctx, os.Args[2], path); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println(path)
}
