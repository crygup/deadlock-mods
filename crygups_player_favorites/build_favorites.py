"""Package the friends list mod using the installed Deadlock files."""

import argparse
from pathlib import Path
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from panorama import compile_layout, extend_styles, resource, resource_blocks, write_vpk

LAYOUT = "panorama/layout/friends_list.vxml_c"
MENU = "panorama/layout/citadel_ui_context_menu_player.vxml_c"
STYLE = "panorama/styles/friends_list.vcss_c"
TEMPLATE = "panorama/scripts/async.vts_c"
SCRIPT = "panorama/scripts/deadlock_friend_favorites.vts_c"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game_vpk", type=Path)
    parser.add_argument("viewer", type=Path)
    parser.add_argument("compiler", type=Path)
    parser.add_argument("--script", type=Path, default=ROOT / "favorites.js")
    parser.add_argument("--output", type=Path, default=ROOT / "crygup's player favorites.vpk")
    args = parser.parse_args()

    with tempfile.TemporaryDirectory(prefix="deadlock-favorites-") as directory:
        work = Path(directory)
        viewer = [str(args.viewer), "-i", str(args.game_vpk)]
        raw = work / "raw"
        subprocess.run(viewer + ["-o", str(raw), "-f", ",".join((LAYOUT, MENU, STYLE, TEMPLATE))], check=True)
        subprocess.run(viewer + ["-d", "-o", str(work), "-f", ",".join((LAYOUT, MENU))], check=True)
        layout = ET.parse(work / "panorama/layout/friends_list.xml").getroot()
        if layout.find(".//Panel[@id='FriendsCategories']") is None or layout.find(
            ".//snippet[@name='FriendsCategory']/Panel/Panel[@id='FriendEntries']"
        ) is None:
            raise ValueError("The stock friends list layout changed.")
        ET.SubElement(layout.find("styles"), "include", {
            "src": "s2r://panorama/styles/friends_list_entry.vcss",
        })
        layout.find("CitadelFriendsList").set("registerforreadyevents", "true")
        category = layout.find(".//snippet[@name='FriendsCategory']/Panel")
        native_entries = category.find("Panel[@id='FriendEntries']")
        category.insert(list(category).index(native_entries), ET.Element("Panel", {
            "id": "PlayingFavoriteEntries", "class": "FavoriteRows", "hittest": "false",
        }))
        group = ET.SubElement(category, "Panel", {"id": "FavoriteSection", "hittest": "false"})
        ET.SubElement(group, "Label", {"id": "FavoriteTitle", "class": "CategoryTitle"})
        ET.SubElement(group, "Panel", {"id": "FavoriteEntries", "class": "FavoriteRows", "hittest": "false"})
        snippet = ET.SubElement(layout.find("snippets"), "snippet", {"name": "FavoriteFriend"})
        row = ET.SubElement(snippet, "Panel", {"class": "ListEntry"})
        buttons = ET.SubElement(row, "Panel", {"id": "Buttons"})
        ET.SubElement(buttons, "Button", {
            "id": "FavoriteInvite", "class": "InviteToParty", "visible": "false",
            "onmouseover": "UIShowTextTooltip( #Citadel_Party_InviteFriendTooltip )",
            "onmouseout": "UIHideTextTooltip()",
        })
        entry = ET.SubElement(row, "Panel", {"id": "EntryContainer"})
        ET.SubElement(entry, "Panel", {"id": "MainBackground"})
        body = ET.SubElement(entry, "Panel", {"id": "MainContents", "hittest": "true"})
        account = ET.SubElement(body, "Panel", {"class": "AccountContents", "hittest": "false",
                                                "hittestchildren": "false"})
        ET.SubElement(account, "CitadelAvatarImage", {"id": "AvatarImage"})
        details = ET.SubElement(account, "Panel", {"class": "Details"})
        ET.SubElement(details, "CitadelUserName", {"id": "UserName"})
        ET.SubElement(details, "CitadelUserRichPresence", {"id": "RichPresence"})
        ET.SubElement(details, "Label", {"id": "FavoriteFriendOffline",
                                         "text": "#Citadel_FriendsCategory_Offline"})
        menu = ET.parse(work / "panorama/layout/citadel_ui_context_menu_player.xml").getroot()
        options = menu.find(".//Panel[@id='MenuOptionsContainer']")
        if options is None or menu.find(".//CitadelProfileCard[@id='ProfileCard']") is None:
            raise ValueError("The stock player menu layout changed.")
        native_rows = options.find("Panel[@id='MenuOptionsPanel']")
        if native_rows is None:
            raise ValueError("The stock player menu rows changed.")
        native_rows.set("style", "transform: translateX(0px); transition-duration: 0s;")
        action = ET.SubElement(options, "Panel", {"id": "FriendFavoritesAction", "class": "MenuRow",
                                                 "style": "visibility: collapse;"})
        button = ET.SubElement(action, "Button", {"id": "FriendFavoritesButton", "class": "MenuButton"})
        ET.SubElement(button, "Label", {"id": "FriendFavoritesLabel"})
        for document in (layout, menu):
            scripts = ET.Element("scripts")
            ET.SubElement(scripts, "include", {"src": "s2r://panorama/scripts/deadlock_local_config.vts"})
            ET.SubElement(scripts, "include", {"src": "s2r://" + SCRIPT.removesuffix("_c")})
            document.insert(1, scripts)
        version, blocks = resource_blocks((raw / TEMPLATE).read_bytes())
        blocks[b"DATA"] = args.script.read_bytes()
        write_vpk(args.output, {
            "deadlock_local/settings.json": (ROOT / "mod.json").read_bytes(),
            LAYOUT: compile_layout(args.compiler, layout, work / "friends_list.vxml_c", (raw / LAYOUT).read_bytes()),
            MENU: compile_layout(args.compiler, menu, work / "player_menu.vxml_c", (raw / MENU).read_bytes()),
            STYLE: extend_styles((raw / STYLE).read_bytes(), ROOT / "favorites.css"),
            SCRIPT: resource(version, blocks),
        })


if __name__ == "__main__":
    main()
