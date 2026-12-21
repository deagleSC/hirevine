#!/usr/bin/env bash
# Cutover: make refactor/mvp the new main, keeping v1 under the v1-final tag.
#
#   scripts/cutover.sh              rehearse on a throwaway clone (default; pushes nothing)
#   scripts/cutover.sh --execute    do it for real: pushes the v1-final tag and main
#   MODE=replace scripts/cutover.sh rehearse the replace-tree merge even when a fast-forward would do
#
# The engineering design's plan (Branch and cutover plan) offers a force push or a replace-tree merge. Neither is
# needed while main is an ancestor of refactor/mvp: main then fast-forwards, every v1 commit stays reachable from
# main, and branch protection doesn't change. If main has moved on since, the script falls back to the replace-tree
# merge, which swaps the tree in one commit and keeps both histories.
#
# After --execute: point each Vercel project's production branch back at main, then run the demo checklist.
set -euo pipefail

REMOTE="${REMOTE:-origin}"
SOURCE="${SOURCE:-refactor/mvp}"
TARGET="${TARGET:-main}"
TAG="${TAG:-v1-final}"
EXECUTE=0
[ "${1:-}" = "--execute" ] && EXECUTE=1
[ "$EXECUTE" = 1 ] && [ "${MODE:-}" = "replace" ] && { echo "MODE=replace is for rehearsals"; exit 1; }

url=$(git remote get-url "$REMOTE")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
echo "Cloning $url into a scratch copy"
git clone -q --no-checkout "$url" "$work/repo"
cd "$work/repo"
git fetch -q origin "$SOURCE" "$TARGET" --tags

v1=$(git rev-parse "origin/$TARGET")
v2=$(git rev-parse "origin/$SOURCE")
echo "$TARGET is $v1, $SOURCE is $v2"

if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
  [ "$(git rev-parse "$TAG^{commit}")" = "$v1" ] || { echo "Tag $TAG exists and isn't $TARGET's tip; stopping"; exit 1; }
  echo "Tag $TAG already points at $TARGET"
else
  git tag -a "$TAG" -m "Hirevine v1, the last main before the MVP rebuild" "$v1"
  echo "Tagged $TARGET as $TAG"
fi

git checkout -q -B "$TARGET" "$v1"
if [ "${MODE:-}" != "replace" ] && git merge-base --is-ancestor "$v1" "$v2"; then
  echo "$TARGET is an ancestor of $SOURCE: fast-forward"
  git merge -q --ff-only "$v2"
  mode="fast-forward"
else
  echo "Replace-tree merge ($TARGET isn't an ancestor of $SOURCE, or MODE=replace)"
  git merge -q -s ours --no-commit --allow-unrelated-histories "$v2"
  git read-tree -u --reset "$v2"
  git commit -q -m "Cut over to the MVP rebuild ($SOURCE)" -m "The tree is $SOURCE's; v1 is kept under the $TAG tag."
  mode="replace-tree merge"
fi

# Checks: the new main has exactly the rebuild's tree, and v1 is still reachable.
git diff --quiet "$v2" "$TARGET" || { echo "FAIL: $TARGET's tree differs from $SOURCE"; exit 1; }
git merge-base --is-ancestor "$v1" "$TARGET" || { echo "FAIL: v1 isn't reachable from $TARGET"; exit 1; }
for f in services/identity/app/main.py gateway/routes.json .github/workflows/ci.yml; do
  git cat-file -e "$TARGET:$f" || { echo "FAIL: $f missing on $TARGET"; exit 1; }
done
echo "OK ($mode): $TARGET has $SOURCE's tree ($(git rev-list --count "$TARGET") commits), v1 reachable and tagged $TAG"

if [ "$EXECUTE" = 1 ]; then
  read -r -p "Push $TAG and $TARGET to $url? Type the word cutover to continue: " answer
  [ "$answer" = "cutover" ] || { echo "Not pushed"; exit 1; }
  git push origin "refs/tags/$TAG"
  git push origin "$TARGET:$TARGET"   # a plain push: fast-forward or merge commit, never forced
  echo "Pushed. Next: set every Vercel project's production branch to $TARGET, then run the demo checklist."
else
  echo "Rehearsal only: nothing was pushed."
fi
