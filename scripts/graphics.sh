# Scope GPU-PV selection to our own launchers.
if [[ ${GPU_MODE:-auto} != cpu && -c /dev/dxg && -f /usr/lib/wsl/lib/libdxcore.so ]]; then
  unset LIBGL_ALWAYS_SOFTWARE
  export GALLIUM_DRIVER=d3d12
  export LD_LIBRARY_PATH="/usr/lib/wsl/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
elif [[ ${GPU_MODE:-auto} == gpu ]]; then
  echo 'GPU-PV needs /dev/dxg and /usr/lib/wsl/lib.' >&2
  exit 1
else
  export LIBGL_ALWAYS_SOFTWARE=1 GALLIUM_DRIVER=llvmpipe
fi
export WAYLAND_DISPLAY=nonexistent XDG_SESSION_TYPE=x11
