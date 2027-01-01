# shellcheck shell=bash
# Sourced by the hooks at the repo root. A git client may start them with an older Node than .nvmrc asks for;
# in that case, puts the one mise already has first in the PATH, or stops with a clear message.
node_major() { node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }

wanted_node=$(<.nvmrc)
if [ "$(node_major)" -lt "$wanted_node" ] && node_dir=$(mise where "node@$wanted_node" 2>/dev/null); then
  PATH="$node_dir/bin:$PATH"
fi
if [ "$(node_major)" -lt "$wanted_node" ]; then
  echo "$(basename "$0"): needs Node $wanted_node or newer, found $(node -v 2>/dev/null || echo none);" \
    "run 'mise install' in $PWD or put it in the PATH" >&2
  exit 1
fi
