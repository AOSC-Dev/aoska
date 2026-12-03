#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 3 ]]; then
  echo "Usage: $0 BINARY DEBIAN_VERSION OUTPUT_DIRECTORY" >&2
  exit 2
fi
binary=$1
version=$2
output=$3
dpkg --validate-version "$version"
file "$binary" | grep -F 'x86-64'

package_root=$(mktemp -d)
trap 'rm -rf "$package_root"' EXIT
mkdir -p "$package_root/DEBIAN" "$package_root/usr/share/applications" "$output"
install -Ds -m 0755 "$binary" "$package_root/usr/bin/aoska"
install -D -m 0644 public/third-party-notices/lucide.txt "$package_root/usr/share/doc/aoska/third-party-notices/lucide.txt"
install -D -m 0644 src-tauri/icons/128x128.png "$package_root/usr/share/icons/hicolor/128x128/apps/aoska.png"
install -D -m 0644 src-tauri/icons/128x128@2x.png "$package_root/usr/share/icons/hicolor/256x256/apps/aoska.png"

glibc_min=$(readelf --version-info "$package_root/usr/bin/aoska" | sed -n 's/.*Name: GLIBC_\([0-9.]*\).*/\1/p' | sort -V | tail -n 1)
test -n "$glibc_min"
cat > "$package_root/DEBIAN/control" <<EOF
Package: aoska
Version: ${version}
Architecture: amd64
Section: admin
Priority: optional
Maintainer: ${GITHUB_ACTOR} <${GITHUB_ACTOR_ID}+${GITHUB_ACTOR}@users.noreply.github.com>
Depends: glibc (>= ${glibc_min}), gtk-3, webkit2gtk, dbus, amo (>= 0.6.1), debconf-kde
Homepage: https://github.com/AOSC-Dev/aoska
Description: Graphical software center for AOSC OS (nightly)
 Browse the ASMR catalog and manage packages through amo.
EOF
cat > "$package_root/usr/share/applications/com.aosc.aoska.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=Aoska
Comment=Software center for AOSC OS
Exec=/usr/bin/aoska
Icon=aoska
Terminal=false
Categories=System;PackageManager;
EOF

ldd "$package_root/usr/bin/aoska" | tee "$output/ldd.txt"
if grep -F 'not found' "$output/ldd.txt"; then exit 1; fi
package="aoska_${version}_amd64.deb"
dpkg-deb --build --root-owner-group "$package_root" "$output/$package"
test "$(dpkg-deb --field "$output/$package" Package)" = aoska
test "$(dpkg-deb --field "$output/$package" Version)" = "$version"
test "$(dpkg-deb --field "$output/$package" Architecture)" = amd64
dpkg-deb --fsys-tarfile "$output/$package" | tar -xOf - ./usr/share/doc/aoska/third-party-notices/lucide.txt | cmp - public/third-party-notices/lucide.txt
dpkg-deb --contents "$output/$package"
(
  cd "$output"
  sha256sum "$package" > SHA256SUMS
)
