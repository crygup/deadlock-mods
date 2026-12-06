"""Package the mod from the installed Deadlock layouts."""
import argparse
from pathlib import Path
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from panorama import compile_layout, resource, resource_blocks, write_vpk

LAYOUTS = ("citadel_party", "popups/popup_join_or_create_party")
SCRIPT = "panorama/scripts/crygup_lane_preference.vts_c"
TEMPLATE = "panorama/scripts/async.vts_c"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("game_vpk", "viewer", "compiler"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "crygup's lane preference.vpk")
    parser.add_argument("--script", type=Path, default=ROOT / "lane.js")
    args = parser.parse_args()
    files = ["panorama/layout/" + name + ".vxml_c" for name in LAYOUTS]
    with tempfile.TemporaryDirectory(prefix="lane-build-") as tmp:
        work = Path(tmp)
        viewer = [str(args.viewer), "-i", str(args.game_vpk)]
        subprocess.run(viewer + ["-o", str(work / "raw"), "-f", ",".join(files + [TEMPLATE])], check=True)
        subprocess.run(viewer + ["-d", "-o", tmp, "-f", ",".join(files)], check=True)
        ver, blocks = resource_blocks((work / "raw" / TEMPLATE).read_bytes())
        blocks[b"DATA"] = args.script.read_bytes()
        entries = {SCRIPT: resource(ver, blocks), "deadlock_local/settings.json": (ROOT / "mod.json").read_bytes()}
        for name, filename in zip(LAYOUTS, files):
            tree = ET.parse(work / ("panorama/layout/" + name + ".xml")).getroot()
            expected = "JoinCreateParty" if name == "citadel_party" else "LanePreferenceSelector"
            if tree.find(f".//*[@id='{expected}']") is None:
                raise ValueError(f"Missing {expected} in {name}")
            scripts = ET.Element("scripts")
            ET.SubElement(scripts, "include", {"src": "s2r://panorama/scripts/deadlock_local_config.vts"})
            ET.SubElement(scripts, "include", {"src": "s2r://" + SCRIPT.removesuffix("_c")})
            tree.insert(1, scripts)
            entries[filename] = compile_layout(args.compiler, tree, work / Path(filename).name,
                                               (work / "raw" / filename).read_bytes())
        write_vpk(args.output, entries)


if __name__ == "__main__":
    main()
