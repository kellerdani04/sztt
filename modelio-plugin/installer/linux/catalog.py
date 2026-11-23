#!/usr/bin/env python3
"""A Modelio makro-katalogus (.catalog) bejegyzeseinek osszefesulese / eltavolitasa.

Hasznalat:  catalog.py merge  <.catalog> <catalog-entries.xml>
            catalog.py remove <.catalog> <catalog-entries.xml>
A meglevo bejegyzeseket (pl. a Modelio sajat makroi) nem bantja; a sajat bejegyzeseket path alapjan cseréli.
"""
import os
import shutil
import sys
import xml.etree.ElementTree as ET


def main():
    mode, cat_path, entries_path = sys.argv[1:4]
    ours = ET.parse(entries_path).getroot()
    if os.path.exists(cat_path):
        bak = cat_path + ".uml-setup.bak"
        if not os.path.exists(bak):
            shutil.copy2(cat_path, bak)
        tree = ET.parse(cat_path)
        root = tree.getroot()
    else:
        if mode == "remove":
            return
        root = ET.Element("catalog")
        tree = ET.ElementTree(root)
    paths = [s.get("path") for s in ours.findall("script")]
    for old in list(root.findall("script")):
        if old.get("path") in paths:
            root.remove(old)
    if mode == "merge":
        for s in ours.findall("script"):
            root.append(s)
    if hasattr(ET, "indent"):
        ET.indent(tree, space="  ")
    tree.write(cat_path, encoding="utf-8", xml_declaration=True)


if __name__ == "__main__":
    main()
