"""Change only the Mid Boss roar label in the installed HUD layout."""
from pathlib import Path
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from panorama import compile_layout, write_vpk

LAYOUT = "panorama/layout/hud_objective_health.vxml_c"


def main(game_vpk, viewer, compiler):
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        command = [viewer, "-i", game_vpk, "-f", LAYOUT, "-o", tmp]
        subprocess.run(command, check=True)
        subprocess.run(command + ["-d"], check=True)
        raw = work / LAYOUT
        doc = ET.parse(raw.with_suffix(".xml")).getroot()
        label, = doc.findall(".//Panel[@id='roar_threshold_marker']/Label[@id='roar_threshold_label']")
        if label.get("text") != "#Objective_Message_MidBoss_RoarThreshold":
            raise ValueError("Deadlock's roar label has changed.")
        label.set("text", "rawr")
        data = compile_layout(compiler, doc, work / raw.name, raw.read_bytes())
        write_vpk(HERE / "crygup's midboss.vpk", {LAYOUT: data})


if __name__ == "__main__":
    main(*sys.argv[1:])
