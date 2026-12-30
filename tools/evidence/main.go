// Command evidence builds and starts an isolated Finstrel for pr-evidence.
// It implements the pr-evidence launcher contract and can build any recent
// checkout, including commits that predate this launcher.
package main

import (
	"crypto/rand"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
)

//go:embed harness/*.tmpl
var harness embed.FS

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: evidence prepare|start")
		os.Exit(2)
	}
	var err error
	switch os.Args[1] {
	case "prepare":
		err = prepare()
	case "start":
		err = start()
	default:
		err = fmt.Errorf("unknown command %q", os.Args[1])
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "evidence:", err)
		os.Exit(1)
	}
}

func env(name string) (string, error) {
	v := os.Getenv(name)
	if v == "" {
		return "", fmt.Errorf("%s is not set; run this through pr-evidence", name)
	}
	return v, nil
}

func run(dir string, extra []string, name string, args ...string) error {
	cmd := exec.Command(name, args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), extra...)
	cmd.Stdout, cmd.Stderr = os.Stderr, os.Stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("%s %s: %w", name, strings.Join(args, " "), err)
	}
	return nil
}

func prepare() error {
	src, err := env("PR_EVIDENCE_SRC")
	if err != nil {
		return err
	}
	build, err := env("PR_EVIDENCE_BUILD")
	if err != nil {
		return err
	}
	if src, err = filepath.EvalSymlinks(src); err != nil {
		return err
	}
	frontend := filepath.Join(src, "frontend")
	lock, err := os.ReadFile(filepath.Join(frontend, "pnpm-lock.yaml"))
	if err != nil {
		return err
	}
	sum := sha256.Sum256(lock)
	stamp := filepath.Join(frontend, "node_modules", ".evidence-lock")
	want := hex.EncodeToString(sum[:])
	if got, _ := os.ReadFile(stamp); string(got) != want {
		if err := run(frontend, nil, "pnpm", "install", "--frozen-lockfile"); err != nil {
			return err
		}
		if err := os.WriteFile(stamp, []byte(want), 0o644); err != nil {
			return err
		}
	}
	if err := run(frontend, []string{"BROWSERSLIST_IGNORE_OLD_DATA=1"}, "pnpm", "exec", "vite", "build", "--logLevel", "error"); err != nil {
		return err
	}

	overlay, err := writeOverlay(src, build)
	if err != nil {
		return err
	}
	args := []string{"build", "-overlay", overlay, "-o", filepath.Join(build, "finstrel-evidence")}
	var extra []string
	if os.Getenv("PR_EVIDENCE_TARGET") == "desktop" {
		if runtime.GOOS != "darwin" {
			return errors.New("desktop evidence runs need macOS")
		}
		args = append(args, "-tags", "desktop,production")
		// wails build adds this framework; plain go build does not.
		extra = append(extra, "CGO_LDFLAGS=-framework UniformTypeIdentifiers", "CGO_CFLAGS=-w")
	}
	return run(src, extra, "go", append(args, ".")...)
}

func writeOverlay(src, build string) (string, error) {
	entries, err := harness.ReadDir("harness")
	if err != nil {
		return "", err
	}
	replace := map[string]string{}
	for _, e := range entries {
		body, err := harness.ReadFile("harness/" + e.Name())
		if err != nil {
			return "", err
		}
		name := strings.TrimSuffix(e.Name(), ".tmpl")
		path := filepath.Join(build, name)
		if err := os.WriteFile(path, body, 0o644); err != nil {
			return "", err
		}
		target := "zz_evidence_" + name
		if name == "main.go" {
			target = name
		}
		replace[filepath.Join(src, target)] = path
	}
	raw, _ := json.Marshal(map[string]any{"Replace": replace})
	path := filepath.Join(build, "overlay.json")
	return path, os.WriteFile(path, raw, 0o644)
}

func start() error {
	build, err := env("PR_EVIDENCE_BUILD")
	if err != nil {
		return err
	}
	state, err := env("PR_EVIDENCE_STATE")
	if err != nil {
		return err
	}
	home := filepath.Join(state, "home")
	if err := os.MkdirAll(home, 0o700); err != nil {
		return err
	}
	secret := make([]byte, 16)
	rand.Read(secret)
	cmd := exec.Command(filepath.Join(build, "finstrel-evidence"))
	cmd.Dir = state
	cmd.Env = isolatedEnv(os.Environ(), home, hex.EncodeToString(secret))
	cmd.Stdout, cmd.Stderr = os.Stderr, os.Stderr
	if err := cmd.Start(); err != nil {
		return err
	}
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGTERM, os.Interrupt)
	go func() {
		<-stop
		cmd.Process.Kill()
	}()
	return cmd.Wait()
}

// isolatedEnv drops inherited settings such as Plaid credentials and points
// every home lookup at a throwaway directory.
func isolatedEnv(environ []string, home, token string) []string {
	out := []string{"PATH=/usr/bin:/bin", "HOME=" + home, "CFFIXED_USER_HOME=" + home, "XDG_CONFIG_HOME=" + filepath.Join(home, "Library", "Application Support"), "TMPDIR=" + home, "PR_EVIDENCE_TOKEN=" + token}
	for _, kv := range environ {
		if strings.HasPrefix(kv, "PR_EVIDENCE_") || strings.HasPrefix(kv, "TZ=") || strings.HasPrefix(kv, "LANG=") {
			out = append(out, kv)
		}
	}
	return out
}
