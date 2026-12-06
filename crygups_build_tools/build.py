"""Build crygup's build tools from the installed Deadlock browser layout."""
import argparse
from pathlib import Path
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from panorama import compile_layout, extend_styles, resource, resource_blocks

LAYOUT = "panorama/layout/citadel_ui_build_selector.vxml_c"
STYLE = "panorama/styles/citadel_ui_build_selector.vcss_c"
TEMPLATE = "panorama/scripts/async.vts_c"
SCRIPT = "panorama/scripts/crygup_build_tools.vts_c"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("game_vpk", "viewer", "compiler"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--output", type=Path, default=HERE / "crygup's build tools.vpk")
    args = parser.parse_args()
    viewer = [args.viewer, "-i", args.game_vpk]
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        raw = work / "raw"
        icons = [f"panorama/images/icons/icon_eye{s}.vsvg_c" for s in ("", "_disabled")]
        subprocess.run(viewer + ["-o", raw, "-f", ",".join([LAYOUT, STYLE, TEMPLATE, *icons])], check=True)
        if any(not (raw / icon).exists() for icon in icons):
            raise ValueError("Deadlock's eye icons have changed")
        subprocess.run(viewer + ["-d", "-o", work, "-f", LAYOUT], check=True)
        doc = ET.parse(work / LAYOUT.replace(".vxml_c", ".xml")).getroot()
        selector = doc.find("CitadelHeroBuildsSelector")
        row = doc.find(".//snippet[@name='HeroBuildListItem']/Panel")
        search = doc.find(".//Panel[@class='SearchContainer']")
        tabs = doc.find(".//Panel[@class='HeroSelectorTabContainer']")
        body = doc.find(".//Panel[@class='MainContainer']")
        if any(node is None for node in (selector, row, search, tabs, body)) or row.find(".//*[@id='FavoriteIcon']") is None:
            raise ValueError("Deadlock's build browser has changed")
        scripts = ET.Element("scripts")
        for ref in ("panorama/scripts/deadlock_local_config.vts", SCRIPT.removesuffix("_c")):
            ET.SubElement(scripts, "include", src="s2r://" + ref)
        doc.insert(1, scripts)
        row.set("onload", "ClientUI_FireOutput( crygup_build_rows );")
        row.set("oncontextmenu", "AddStyle( ToolsContextRow ); ClientUI_FireOutput( crygup_build_menu );")
        selector.set("registerforreadyevents", "true")
        search.insert(0, ET.Element("Button", id="BuildToolsEye", visible="false"))
        for tab_id, title in [("BuildToolsBuilds", "Hidden builds"),
                              ("BuildToolsPlayers", "Hidden players")]:
            tab = ET.SubElement(tabs, "Button", id=tab_id, attrib={"class": "HeroSelectorTab ToolsTab"})
            ET.SubElement(tab, "Panel", attrib={"class":"tab_bg"})
            ET.SubElement(tab, "Panel", attrib={"class":"tab_icon"})
            ET.SubElement(tab, "Label", text=title, attrib={"class":"TabLabel"})
        shelf = ET.Element("Panel", id="BuildToolsShelf")
        ET.SubElement(shelf, "Label", id="BuildToolsNotice", visible="false")
        ET.SubElement(shelf, "Panel", id="BuildToolsList")
        body.insert(0, shelf)
        overlay = ET.SubElement(selector, "Panel", id="BuildToolsOverlay", visible="false", acceptsfocus="true")
        ET.SubElement(overlay, "Button", id="BuildToolsDismiss")
        ET.SubElement(overlay, "Panel", id="BuildToolsMenu")
        version, blocks = resource_blocks((raw / TEMPLATE).read_bytes())
        blocks[b"DATA"] = (HERE / "browser.js").read_bytes()
        entries = {
            SCRIPT: resource(version, blocks),
            LAYOUT: compile_layout(args.compiler, doc, work / "selector.vxml_c", (raw / LAYOUT).read_bytes()),
            STYLE: extend_styles((raw / STYLE).read_bytes(), HERE / "browser.css"),
        }
        for name, data in entries.items():
            file = work / "package" / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(data)
        subprocess.run([args.viewer, "-i", work / "package", "--vpk_create", args.output], check=True)


if __name__ == "__main__":
    main()
