#!/usr/bin/env bash
# Usage: release-security-credits.sh <from-ref> <to-ref>
# Prints a "Security credits" Markdown section crediting every `Reported-by:` line in the descriptions of
# pull requests labelled `security` that were squash-merged between the two refs. Prints nothing when there are none.
set -euo pipefail

readonly SECURITY_LABEL='security'
readonly MAX_REPORTER_LENGTH=200

merged_pr_numbers() {
  local from_ref="$1"
  local to_ref="$2"

  git log "${from_ref}..${to_ref}" --format=%s | sed -n 's/.*(#\([0-9][0-9]*\))$/\1/p'
}

reporter_names() {
  tr -d '\r' | sed -n 's/^[[:space:]]*[Rr]eported-[Bb]y:[[:space:]]*//p' | cut -c "1-${MAX_REPORTER_LENGTH}"
}

security_credits() {
  local from_ref="$1"
  local to_ref="$2"
  local credits=''
  local number pull_request pull_request_url reporter

  for number in $(merged_pr_numbers "$from_ref" "$to_ref"); do
    if ! pull_request="$(gh api "repos/{owner}/{repo}/pulls/${number}" 2>/dev/null)"; then
      continue
    fi

    if ! jq -e --arg label "$SECURITY_LABEL" '.labels | any(.name == $label)' <<<"$pull_request" >/dev/null; then
      continue
    fi

    pull_request_url="$(jq -r '.html_url' <<<"$pull_request")"
    while IFS= read -r reporter; do
      if [ -n "$reporter" ]; then
        credits+="* Reported by ${reporter} in ${pull_request_url}. Thank you!"$'\n'
      fi
    done < <(jq -r '.body // ""' <<<"$pull_request" | reporter_names)
  done

  if [ -n "$credits" ]; then
    printf '## Security credits\n\n%s' "$credits"
  fi
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  security_credits "$@"
fi
