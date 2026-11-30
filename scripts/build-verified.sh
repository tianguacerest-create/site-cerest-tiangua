#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${SITES_ENV_READY:-}" != "1" ]]; then
  exec "${script_dir}/sites-env.sh" -- "$0" "$@"
fi

command -v timeout || {
  echo "build-verified.sh requires GNU timeout." >&2
  exit 69
}

vinext="${SITES_PROJECT_ROOT}/node_modules/.bin/vinext"
if [[ ! -x "${vinext}" ]]; then
  echo "vinext is unavailable. Run npm run install:ci and wait for it to finish before building." >&2
  exit 69
fi

echo "Running bounded vinext build..."
timeout \
  --signal=TERM \
  --kill-after="${SITES_BUILD_KILL_AFTER:-10s}" \
  "${SITES_BUILD_TIMEOUT:-3m}" \
  "${vinext}" build

# Vinext may emit more than one stylesheet (for example, the global site CSS
# and CSS modules used by individual routes). The root layout references this
# stable path as a fallback, so it must contain ALL emitted styles, not an
# arbitrary first file. Concatenate the generated CSS files deterministically.
assets_directory="${SITES_PROJECT_ROOT}/dist/client/assets"
styles_output="${SITES_PROJECT_ROOT}/dist/client/styles.css"
if [[ ! -d "${assets_directory}" ]]; then
  echo "Compiled assets directory is missing: ${assets_directory}" >&2
  exit 69
fi

mapfile -d '' stylesheets < <(find "${assets_directory}" -maxdepth 1 -type f -name '*.css' -print0 | sort -z)
if [[ "${#stylesheets[@]}" -eq 0 ]]; then
  echo "No compiled stylesheet was produced." >&2
  exit 69
fi

: > "${styles_output}"
for stylesheet in "${stylesheets[@]}"; do
  cat "${stylesheet}" >> "${styles_output}"
  printf '\n' >> "${styles_output}"
done

echo "Combined ${#stylesheets[@]} stylesheet(s) into dist/client/styles.css."
