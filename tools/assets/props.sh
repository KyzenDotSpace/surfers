#!/bin/bash
set -euo pipefail
source_dir="$1"
mkdir -p src/assets/props
shrink() {
  bunx gltf-transform optimize "$source_dir/props/$1/$1.gltf" "src/assets/props/$2.glb" \
    --compress meshopt --texture-compress webp --texture-size "$4" \
    --simplify-ratio "$3" --simplify-error 0.02 >/dev/null
}
shrink concrete_road_barrier barrier-striped 0.02 1024 &
shrink concrete_road_barrier_02 barrier-plain 0.05 1024 &
shrink Barrel_01 barrel 0.12 512 &
shrink lifebuoy lifebuoy 0.08 512 &
shrink old_tyre tyre 0.15 512 &
shrink wooden_crate_01 crate 0.05 512 &
shrink hanging_industrial_lamp lamp 0.05 512 &
wait
