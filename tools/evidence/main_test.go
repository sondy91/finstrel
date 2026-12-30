package main

import (
	"encoding/json"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestIsolatedEnvDropsCredentials(t *testing.T) {
	env := strings.Join(isolatedEnv([]string{"HOME=/Users/real", "PLAID_SECRET=x", "PR_EVIDENCE_TARGET=browser"}, "/tmp/s/home", "tok"), "\n")
	if strings.Contains(env, "PLAID") || strings.Contains(env, "/Users/real") {
		t.Fatalf("inherited settings leaked: %s", env)
	}
	if !strings.Contains(env, "HOME=/tmp/s/home") || !strings.Contains(env, "PR_EVIDENCE_TARGET=browser") {
		t.Fatalf("missing settings: %s", env)
	}
}

func TestOverlayReplacesMainWithValidGo(t *testing.T) {
	path, err := writeOverlay("/src", t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := os.ReadFile(path)
	var o struct{ Replace map[string]string }
	if err := json.Unmarshal(raw, &o); err != nil {
		t.Fatal(err)
	}
	if o.Replace[filepath.Join("/src", "main.go")] == "" {
		t.Fatal("main.go is not replaced")
	}
	for _, file := range o.Replace {
		if _, err := parser.ParseFile(token.NewFileSet(), file, nil, 0); err != nil {
			t.Error(err)
		}
	}
}
