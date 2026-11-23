#!/usr/bin/env bash
# .deb csomag epitese (Debian/Ubuntu). Futtasd Linuxon:  ./installer/linux/build-deb.sh   ->  dist/modelio-describe-uml_<verzio>_all.deb
# A csomag a makrokat, a varazslot es a manifestet teszi fel; a felhasznalo a `modelio-describe-uml-setup` paranccsal
# (vagy a menubol: "Modelio Describe-UML telepito") futtatja a felhasznaloi szintu telepitest.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
VER="$(python3 -c "import json;print(json.load(open('$ROOT/installer/manifest.json'))['version'])")"
PKG="modelio-describe-uml"
B="$(mktemp -d)"
S="$B/$PKG"
mkdir -p "$S/DEBIAN" "$S/usr/bin" "$S/usr/share/$PKG/macros" "$S/usr/share/$PKG/installer/linux" "$S/usr/share/applications" "$S/usr/share/doc/$PKG"
cp -r "$ROOT/macros/." "$S/usr/share/$PKG/macros/"
cp "$ROOT/installer/manifest.json" "$S/usr/share/$PKG/installer/manifest.json"
cp "$ROOT/installer/linux/catalog.py" "$ROOT/installer/linux/modelio-describe-uml-setup" "$S/usr/share/$PKG/installer/linux/"
cp "$ROOT/LICENSE" "$S/usr/share/doc/$PKG/copyright"
ln -s "../share/$PKG/installer/linux/modelio-describe-uml-setup" "$S/usr/bin/modelio-describe-uml-setup"
chmod 755 "$S/usr/share/$PKG/installer/linux/modelio-describe-uml-setup" "$S/usr/share/$PKG/installer/linux/catalog.py"
cat > "$S/usr/share/applications/modelio-describe-uml-setup.desktop" <<EOD
[Desktop Entry]
Type=Application
Name=Modelio Describe-UML telepito
Name[en]=Modelio Describe-UML setup
Comment=Leiras -> UML makro, helyi AI-modell telepitese
Exec=modelio-describe-uml-setup
Icon=applications-development
Terminal=false
Categories=Development;
EOD
cat > "$S/DEBIAN/control" <<EOD
Package: $PKG
Version: $VER
Section: devel
Priority: optional
Architecture: all
Depends: bash, curl, tar, python3
Recommends: zenity | whiptail
Suggests: modelio-open-source
Maintainer: Modelio Describe-UML <noreply@example.invalid>
Description: Text-to-UML macros for Modelio with a local fine-tuned model
 Describe a system in Hungarian or English and get a UML diagram (class,
 use case, state, sequence, activity). Installs the macros, a setup wizard and
 downloads llama.cpp and the model at first run (modelio-describe-uml-setup).
EOD
cat > "$S/DEBIAN/postinst" <<'EOD'
#!/bin/sh
set -e
echo "Modelio Describe-UML telepitve. Futtasd felhasznalokent:  modelio-describe-uml-setup"
exit 0
EOD
chmod 755 "$S/DEBIAN/postinst"
mkdir -p "$ROOT/dist"
dpkg-deb --root-owner-group --build "$S" "$ROOT/dist/${PKG}_${VER}_all.deb"
rm -rf "$B"
echo "Kesz: $ROOT/dist/${PKG}_${VER}_all.deb"
