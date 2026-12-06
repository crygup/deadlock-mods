import argparse
from pathlib import Path
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from panorama import compile_layout, extend_styles, resource, resource_blocks, write_vpk

CONFIG_SCRIPT = "panorama/scripts/deadlock_local_config.vts_c"
SCRIPT_TEMPLATE = "panorama/scripts/async.vts_c"
SETTINGS = "popups/popup_settings"
SETTINGS_SCRIPT = "panorama/scripts/crygup_vindicta_settings.vts_c"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game_vpk", type=Path, help="Deadlock's stock pak01_dir.vpk")
    parser.add_argument("viewer", type=Path, help="Source2Viewer-CLI.exe")
    parser.add_argument("compiler", type=Path, help="PanoramaCompiler.dll")
    args = parser.parse_args()
    layout_inputs = [f"panorama/layout/{SETTINGS}.vxml_c"]
    styles = [f"panorama/styles/{SETTINGS}.vcss_c"]

    with tempfile.TemporaryDirectory(prefix="config-editor-") as work:
        work = Path(work)
        base = [str(args.viewer), "-i", str(args.game_vpk)]
        subprocess.run(base + ["-o", str(work / "raw"), "-f",
                       ",".join(layout_inputs + styles + [SCRIPT_TEMPLATE])], check=True)
        subprocess.run(base + ["-d", "-o", str(work / "xml"), "-f",
                       ",".join(layout_inputs)], check=True)
        raw = work / "raw"

        settings = ET.parse(work / "xml/panorama/layout" / (SETTINGS + ".xml")).getroot()
        scripts = ET.Element("scripts")
        ET.SubElement(scripts, "include", {"src": "s2r://" + CONFIG_SCRIPT.removesuffix("_c")})
        ET.SubElement(scripts, "include", {"src": "s2r://" + SETTINGS_SCRIPT.removesuffix("_c")})
        settings.insert(1, scripts)
        body = settings.find(".//Panel[@id='SettingsContainer']")
        if body is None or body.find("PopupSettingsSettingsBody[@id='SettingsBody']") is None:
            raise ValueError("The stock Settings layout changed.")
        page = ET.SubElement(body, "Panel", {"id": "CrygupModsPage"})
        ET.SubElement(page, "Label", {"id": "CrygupModsTitle", "text": "MODS"})
        ET.SubElement(page, "Panel", {"id": "CrygupModsList"})

        version, script_blocks = resource_blocks((raw / SCRIPT_TEMPLATE).read_bytes())

        def script(source):
            return resource(version, {**script_blocks, b"DATA": source})

        settings_layout = layout_inputs[0]
        settings_style = f"panorama/styles/{SETTINGS}.vcss_c"
        framework = {
            settings_layout: compile_layout(args.compiler, settings, work / Path(settings_layout).name,
                                            (raw / settings_layout).read_bytes()),
            settings_style: extend_styles((raw / settings_style).read_bytes(), ROOT / "settings.css"),
            SETTINGS_SCRIPT: script((ROOT / "settings.js").read_text(encoding="utf-8-sig").encode()),
        }
        write_vpk(ROOT / "crygup's config editor.vpk", framework)
        (ROOT / "panorama-config-template.bin").write_bytes(resource(
            version, {**{key: value for key, value in script_blocks.items() if key != b"DATA"}, b"DATA": b""}))


if __name__ == "__main__":
    main()
