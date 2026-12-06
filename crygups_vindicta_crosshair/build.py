import json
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
SCOPE = "hud_screen_effects_scope"
CHARGE = "ability_hud_elements/element_circular_progress"
GUN = "ability_hud_elements/element_gun"

SCRIPT = "panorama/scripts/crygup_vindicta.vts_c"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game_vpk", type=Path, help="Deadlock's stock pak01_dir.vpk")
    parser.add_argument("viewer", type=Path, help="Source2Viewer-CLI.exe")
    parser.add_argument("compiler", type=Path, help="PanoramaCompiler.dll")
    args = parser.parse_args()
    layout_inputs = [f"panorama/layout/{name}.vxml_c" for name in (SCOPE, CHARGE)]
    styles = {f"panorama/styles/{SCOPE}.vcss_c": "scope.css",
              f"panorama/styles/{CHARGE}.vcss_c": "charge.css",
              f"panorama/styles/{GUN}.vcss_c": "reticle.css"}

    with tempfile.TemporaryDirectory(prefix="vindicta-build-") as work:
        work = Path(work)
        base = [str(args.viewer), "-i", str(args.game_vpk)]
        subprocess.run(base + ["-o", str(work / "raw"), "-f",
                       ",".join(layout_inputs + list(styles) + [SCRIPT_TEMPLATE])], check=True)
        subprocess.run(base + ["-d", "-o", str(work / "xml"), "-f",
                       ",".join(layout_inputs)], check=True)
        raw = work / "raw"

        scope = ET.parse(work / "xml/panorama/layout" / (SCOPE + ".xml")).getroot()
        scripts = ET.Element("scripts")
        ET.SubElement(scripts, "include", {"src": "s2r://" + CONFIG_SCRIPT.removesuffix("_c")})
        ET.SubElement(scripts, "include", {"src": "s2r://" + SCRIPT.removesuffix("_c")})
        scope.insert(1, scripts)
        scope_root = scope.find("Panel")
        if scope_root is None or scope_root.find("Panel[@id='scope']") is None:
            raise ValueError("The stock scope layout changed.")
        scope_root.set("class", "CrygupScopeRoot")
        ET.SubElement(scope_root, "Citadel_AbilityHUDElement_Gun", {
            "id": "CrygupPlayerReticle", "is_reticle_preview": "true",
            "hittest": "false", "hittestchildren": "false",
        })

        charge = ET.parse(work / "xml/panorama/layout" / (CHARGE + ".xml")).getroot()
        element = charge.find("Citadel_AbilityHUDElement_Progress")
        ring = charge.find(".//Panel[@id='circular_progress']")
        container = charge.find(".//Panel[@id='circular_progress_container']")
        if element is None or container is None or ring is None or ring.get("context") != "progress":
            raise ValueError("The stock charge binding changed.")
        bar = ET.SubElement(container, "Panel", {"id": "CrygupChargeLine"})
        ET.SubElement(bar, "Panel", {"id": "CrygupChargeTrack"})
        ET.SubElement(bar, "Panel", {"id": "CrygupChargeFill", "context": ring.get("context"),
                                    "progress": "fill_right", "start_value": "0", "end_value": "1"})

        entries = {name: extend_styles((raw / name).read_bytes(), ROOT / css)
                   for name, css in styles.items()}
        for name, xml in zip(layout_inputs, (scope, charge), strict=True):
            entries[name] = compile_layout(args.compiler, xml, work / Path(name).name, (raw / name).read_bytes())
        version, script_blocks = resource_blocks((raw / SCRIPT_TEMPLATE).read_bytes())

        def script(source):
            return resource(version, {**script_blocks, b"DATA": source})

        entries[SCRIPT] = script((ROOT / "scope.js").read_text(encoding="utf-8-sig").encode())
        manifest = json.loads((ROOT / "mod.json").read_text(encoding="utf-8-sig"))
        entries["deadlock_local/settings.json"] = json.dumps(manifest, separators=(",", ":")).encode()

        output = ROOT / "crygup's vindicta crosshair.vpk"
        write_vpk(output, entries)
        print(output)


if __name__ == "__main__":
    main()
