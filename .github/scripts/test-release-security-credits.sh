#!/usr/bin/env bash
# Mocked coverage for release-security-credits.sh: a throwaway git history and a fake `gh`.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/release-security-credits.sh
source "$SCRIPT_DIR/release-security-credits.sh"

TMP_ROOT="$(mktemp -d)"
trap 'rm -rf "$TMP_ROOT"' EXIT

MOCK_BIN="$TMP_ROOT/bin"
mkdir -p "$MOCK_BIN"
export PATH="$MOCK_BIN:$PATH"

cat >"$MOCK_BIN/gh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

number="${2##*/}"
case "$number" in
  101)
    jq -n '{labels: [{name: "security"}], html_url: "https://github.com/acme/app/pull/101",
      body: "Fixes an IDOR.\r\n\r\nReported-by: Ron (APLLATON) @aplaton216\r\nreported-by: Second Reporter\r\n"}'
    ;;
  102)
    jq -n '{labels: [{name: "bug"}], html_url: "https://github.com/acme/app/pull/102",
      body: "Reported-by: Not a security fix"}'
    ;;
  103)
    jq -n '{labels: [{name: "security"}], html_url: "https://github.com/acme/app/pull/103", body: null}'
    ;;
  500)
    echo 'gh: Server Error (HTTP 502)' >&2
    exit 1
    ;;
  *)
    echo '{"message": "Not Found"}'
    echo 'gh: Not Found (HTTP 404)' >&2
    exit 1
    ;;
esac
EOF
chmod +x "$MOCK_BIN/gh"

assert_equals() {
  local expected="$1"
  local actual="$2"
  local label="$3"

  if [ "$expected" != "$actual" ]; then
    printf 'FAIL %s\n--- expected\n%s\n--- actual\n%s\n' "$label" "$expected" "$actual" >&2
    exit 1
  fi

  printf 'ok %s\n' "$label"
}

REPO="$TMP_ROOT/repo"
git init -q "$REPO"
cd "$REPO"
git config user.email test@example.com
git config user.name test
git commit -q --allow-empty -m 'chore: start'
git tag v1.0.0
git commit -q --allow-empty -m 'fix(api): bind routes to the course (#101)'
git commit -q --allow-empty -m 'fix(ui): default avatar (#102)'
git commit -q --allow-empty -m 'fix(api): scope community threads (#103)'
git commit -q --allow-empty -m 'chore: direct push without a pull request'
git commit -q --allow-empty -m 'docs: mention an issue, not a pull request (#999)'
git tag v1.0.1
git commit -q --allow-empty -m 'fix(ui): later change (#104)'

expected_credits="## Security credits

* Reported by Ron (APLLATON) @aplaton216 in https://github.com/acme/app/pull/101. Thank you!
* Reported by Second Reporter in https://github.com/acme/app/pull/101. Thank you!"
assert_equals "$expected_credits" "$(security_credits v1.0.0 v1.0.1)" 'credits reporters of security pull requests only'

assert_equals '' "$(security_credits v1.0.0 v1.0.0)" 'prints nothing for an empty range'

git tag v1.0.2 "$(git rev-parse HEAD~3)"
assert_equals '' "$(security_credits v1.0.2 v1.0.1)" 'prints nothing when the security pull request has no reporter'

git commit -q --allow-empty -m 'fix(api): a pull request GitHub fails to return (#500)'
git tag v1.0.3
if security_credits v1.0.1 v1.0.3 >/dev/null 2>&1; then
  echo 'FAIL fails when a pull request lookup errors for a reason other than 404' >&2
  exit 1
fi
printf 'ok %s\n' 'fails when a pull request lookup errors for a reason other than 404'
