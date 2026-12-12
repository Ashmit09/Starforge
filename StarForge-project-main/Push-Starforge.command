#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
repo=https://github.com/Ashmit09/Starforge.git
commit=89b286077028855e7d78bfc5c2115a1e3b0db3a2
bundle="$PWD/checkpoints/Starforge-A9.bundle"
fail() {
  print -u2 -- "$1"
  if [[ -t 0 ]]; then read -r "?Press Return to close."; fi
  exit 1
}
[[ -f "$bundle" ]] || fail "Run Push-Starforge.command from the StarForge-project-main folder with its checkpoints folder."
if [[ ! -e .git ]]; then
  git init -b main || fail "Cannot initialize Git."
fi
[[ "$(git symbolic-ref -q HEAD)" == refs/heads/main ]] || fail "Another branch is checked out. No changes made."
old=$(git rev-parse --verify HEAD 2>/dev/null || true)
[[ -z "$old" || "$old" == "$commit" ]] || fail "Local history has changed. No changes made."
if git remote get-url origin >/dev/null 2>&1; then
  [[ "$(git remote get-url origin)" == "$repo" && "$(git remote get-url --push origin)" == "$repo" ]] || fail "Existing origin is different. Stopped."
else
  git remote add origin "$repo"
fi
if [[ -z "$old" ]]; then
  [[ -z "$(git ls-files)" ]] || fail "Existing index found. Stopped."
  git fetch "$bundle" refs/heads/main || fail "Could not read A9 bundle."
  [[ "$(git rev-parse FETCH_HEAD)" == "$commit" ]] || fail "Unexpected bundle revision."
  git reset --mixed "$commit"
fi
grep -qxF '/Push-Starforge.command' .git/info/exclude || print -r -- '/Push-Starforge.command' >> .git/info/exclude
print "Publishing verified A9 commit to $repo on main."
if ! GIT_TERMINAL_PROMPT=0 git push -u origin main; then
  print "Checking GitHub CLI access. Complete any sign-in only on GitHub."
  gh auth status --hostname github.com >/dev/null 2>&1 || gh auth login --hostname github.com --git-protocol https --web --scopes workflow --skip-ssh-key || fail "GitHub sign-in failed."
  git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push -u origin main || fail "Push failed. No force push was attempted."
fi
remote=$(git ls-remote origin refs/heads/main | cut -f1)
[[ "$remote" == "$commit" ]] || fail "Could not confirm the remote commit."
print "Verified $remote on GitHub."
open "https://github.com/Ashmit09/Starforge"
