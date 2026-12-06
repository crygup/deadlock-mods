(function () {
    "use strict";
    const root = $.GetContextPanel();
    $.Schedule(0, function () {
        let popup = root;
        while (popup && popup.paneltype !== "PopupBuildBrowser") popup = popup.GetParent();
        if (!popup && root.id !== "HeroBuildSelector") return;

        const find = id => root.FindChildTraverse(id);
        const nativeList = find("HeroBuildList");
        const list = find("BuildToolsList");
        const eye = find("BuildToolsEye");
        const overlay = find("BuildToolsOverlay");
        const menu = find("BuildToolsMenu");
        const session = DeadlockLocalSession("crygup_build_tools");
        const initial = DeadlockLocalConfig.buildTools || {builds: {}, players: []};
        let rules = session.read(initial);
        let players = new Set(rules.players);
        let rows = new Map();
        let hero = "";
        let tab = "";
        let expanded = 0;
        let signature = "";
        let pending;
        let listener;
        let returnToMyBuilds = false;
        let returnToGem = false;
        let lookup;
        const fields = new WeakMap();

        function change(rule) {
            if (rule.kind === "build") {
                if (rule.value) rules.builds[rule.id] = rule.value;
                else delete rules.builds[rule.id];
            } else {
                if (rule.hidden) players.add(rule.id);
                else players.delete(rule.id);
                rules.players = Array.from(players);
            }
            session.write(rules);
            $.Msg("DEADLOCK_BUILD_RULE " + JSON.stringify(Object.assign({revision: DeadlockLocalConfig.revision}, rule)));
        }

        function rowInfo(row) {
            if (row.GetParent().id === "GemList") {
                const id = Number(row.GetAttributeString("tools_id", ""));
                const name = row.FindChildTraverse("GemName");
                if (!Number.isSafeInteger(id) || id <= 0 || !name) return null;
                return {id, name: name.text, author: Number(row.GetAttributeString("tools_author", "")) >>> 0,
                    favorite: row.BHasClass("GemFavourite"), row, gem: true};
            }
            // Deadlock puts the build ID in Value when it populates the row snippet.
            const id = row.GetAttributeInt("Value", -2147483648);
            if (id === -2147483648) return null;
            let field = fields.get(row);
            if (!field) {
                field = {avatar: row.FindChildTraverse("AuthorAvatar"),
                    name: row.FindChildrenWithClassTraverse("BuildName")[0]};
                if (field.avatar && field.name) fields.set(row, field);
            }
            const author = Number(field.avatar && field.avatar.accountid) >>> 0;
            return {id: id, name: field.name ? field.name.text : String(id), author: author,
                favorite: row.BHasClass("Favorite"), row: row};
        }

        function closeMenu() {
            if (!overlay.visible) return;
            overlay.visible = false;
            // A hidden menu can still receive Esc. Return focus to the browser.
            eye.SetFocus();
        }

        function action(text, handler) {
            const button = $.CreatePanel("Button", menu, "");
            $.CreatePanel("Label", button, "").text = text;
            button.SetPanelEvent("onactivate", () => {
                closeMenu();
                handler();
                refresh();
            });
            return button;
        }

        function openMenu(anchor) {
            menu.RemoveAndDeleteChildren();
            overlay.visible = true;
            const origin = root.GetPositionWithinWindow();
            const pos = anchor.GetPositionWithinWindow();
            const sx = root.actualuiscale_x || 1, sy = root.actualuiscale_y || 1;
            let x = pos.x + 20 * sx, y = pos.y + anchor.actuallayoutheight;
            if (typeof GameUI !== "undefined" && typeof GameUI.GetCursorPosition === "function") {
                const mouse = GameUI.GetCursorPosition();
                if (mouse) { x = mouse[0]; y = mouse[1]; }
            }
            x = Math.max(0, Math.min((x - origin.x) / sx, root.actuallayoutwidth / sx - 330));
            y = Math.max(0, Math.min((y - origin.y) / sy, root.actuallayoutheight / sy - 146));
            menu.style.position = Math.round(x) + "px " + Math.round(y) + "px 0px";
            overlay.SetFocus();
        }

        function playerAction(author) {
            const blocked = players.has(author);
            const button = action(blocked ? "Allow this user's builds to show up" : "Prevent this user's builds from showing up", () => {
                change({kind: "player", id: author, hidden: !blocked});
                if (expanded === author) expanded = 0;
            });
            button.enabled = author !== 0;
        }

        function buildMenu(anchor, build) {
            openMenu(anchor);
            const live = rows.get(build.id);
            const favorite = live ? live.favorite : build.favorite;
            const label = favorite ? "Unfavorite build" : "Favorite build";
            action(label, () => {
                finishLookup("");
                const current = rows.get(build.id);
                if (current && current.row.IsValid()) {
                    const icon = current.row.FindChildTraverse(current.gem ? "GemStar" : "FavoriteIcon");
                    if (icon) $.DispatchEvent("Activated", icon, "mouse");
                    return;
                }
                // A saved build can fall off the public results. Fetch it before using its native star.
                const search = find("SearchTextEntry");
                lookup = {id: build.id, favorite: !favorite, previous: search.text};
                lookup.timeout = $.Schedule(10, () => {
                    lookup.timeout = undefined;
                    if (root.IsValid()) refresh();
                });
                search.text = String(build.id);
                notice("Looking up build");
                $.DispatchEvent("Activated", find("RefreshButton"), "mouse");
            });
            const saved = rules.builds[build.id];
            action(saved ? "Unhide build" : "Hide build", () => {
                change({kind: "build", id: build.id, value: saved ? null :
                    {hero: hero, author: build.author, name: build.name, favorite: favorite}});
            });
            playerAction(build.author);
        }

        function notice(text) {
            const label = find("BuildToolsNotice");
            label.text = text;
            label.visible = !!text;
        }

        function finishLookup(message) {
            const pending = lookup;
            lookup = null;
            if (pending && pending.timeout !== undefined) $.CancelScheduled(pending.timeout);
            if (pending && find("SearchTextEntry").text === String(pending.id)) {
                find("SearchTextEntry").text = pending.previous;
                $.DispatchEvent("Activated", find("RefreshButton"), "mouse");
            }
            notice(message);
        }

        function entry(build, nested) {
            const row = $.CreatePanel("Button", list, "");
            row.AddClass("ToolsEntry");
            if (nested) row.AddClass("ToolsNested");
            $.CreatePanel("Label", row, "").text = build.name;
            row.SetPanelEvent("oncontextmenu", () => buildMenu(row, build));
            row.SetPanelEvent("onactivate", () => buildMenu(row, build));
        }

        function draw() {
            if (!tab) return;
            const builds = new Map();
            for (const key of Object.keys(rules.builds)) {
                const saved = rules.builds[key], id = Number(key);
                if (!rows.has(id) && hero && saved.hero === hero && !saved.favorite)
                    builds.set(id, Object.assign({id: id}, saved));
            }
            for (const build of rows.values()) {
                if (!build.favorite && (rules.builds[build.id] || players.has(build.author)))
                    builds.set(build.id, build);
            }
            const shown = Array.from(builds.values()).filter(b => tab === "builds" || b.author === expanded);
            const ids = tab === "players" ? Array.from(players) : [];
            const next = JSON.stringify([tab, expanded, ids, shown.map(b => [b.id, b.name, b.author])]);
            if (next === signature) return;
            signature = next;
            list.RemoveAndDeleteChildren();
            if (tab === "builds") shown.forEach(b => entry(b, false));
            else for (const author of ids) {
                const row = $.CreatePanel("Button", list, "");
                row.AddClass("ToolsEntry");
                $.CreatePanel("CitadelAvatarImage", row, "").accountid = String(author);
                $.CreatePanel("CitadelUserName", row, "").accountid = String(author);
                row.SetPanelEvent("oncontextmenu", () => { openMenu(row); playerAction(author); });
                row.SetPanelEvent("onactivate", () => { expanded = expanded === author ? 0 : author; draw(); });
                if (expanded === author) shown.forEach(b => entry(b, true));
            }
            if (!list.GetChildCount()) {
                const empty = $.CreatePanel("Label", list, "");
                empty.AddClass("ToolsEmpty");
                empty.text = tab === "players" ? "No hidden players." : "No hidden builds for this hero.";
            }
        }

        function refresh() {
            rows = new Map();
            for (let i = 0; i < nativeList.GetChildCount(); i++) {
                const row = nativeList.GetChild(i);
                const build = rowInfo(row);
                if (!build) continue;
                rows.set(build.id, build);
                if (row.BHasClass("DefaultBuild")) hero = String(build.id);
                row.SetHasClass("ToolsFiltered", !!rules.builds[build.id] || players.has(build.author));
            }
            const gem = find("GemList");
            if (gem) for (let i = 0; i < gem.GetChildCount(); i++) {
                const build = rowInfo(gem.GetChild(i));
                if (!build) continue;
                const native = rows.get(build.id);
                if (native) build.favorite = native.favorite || build.favorite;
                build.row.visible = build.favorite || !(rules.builds[build.id] || players.has(build.author));
                if (!native) rows.set(build.id, build);
            }
            for (const build of rows.values()) {
                const saved = rules.builds[build.id];
                if (saved && (saved.favorite !== build.favorite || (!saved.hero && hero)))
                    change({kind: "build", id: build.id, value: Object.assign({}, saved,
                        {favorite: build.favorite, hero: saved.hero || hero})});
            }
            if (lookup) {
                const build = rows.get(lookup.id);
                if (find("SearchTextEntry").text !== String(lookup.id)) finishLookup("");
                else if (build && build.favorite === lookup.favorite) finishLookup("");
                else if (lookup.timeout === undefined) finishLookup("Deadlock could not confirm the favorite change.");
                else if (build && !build.gem && !lookup.sent) {
                    lookup.sent = true;
                    $.DispatchEvent("Activated", build.row.FindChildTraverse("FavoriteIcon"), "mouse");
                    queueRefresh();
                }
            }
            draw();
        }

        function setTab(value) {
            closeMenu();
            finishLookup("");
            const gem = root.FindChildrenWithClassTraverse("GemTab")[0];
            if (!tab && value) {
                returnToGem = !!gem && gem.BHasClass("GemTabOn");
                returnToMyBuilds = root.BHasClass("ShowMyBuilds");
                if (returnToMyBuilds || returnToGem) $.DispatchEvent("Activated", root.FindChildrenWithClassTraverse("PublicBuilds")[0], "mouse");
            }
            if (gem) gem.visible = !value;
            if (!value && returnToGem && gem) {
                $.DispatchEvent("Activated", gem, "mouse");
            } else if (!value && returnToMyBuilds) {
                $.DispatchEvent("Activated", root.FindChildrenWithClassTraverse("MyBuilds")[0], "mouse");
            }
            tab = value;
            signature = "";
            expanded = 0;
            root.SetHasClass("ToolsHidden", !!tab);
            find("BuildToolsBuilds").SetHasClass("ToolsSelected", tab === "builds");
            find("BuildToolsPlayers").SetHasClass("ToolsSelected", tab === "players");
            refresh();
        }

        // Deadlock loads many row snippets together. Read their populated values once.
        function queueRefresh() {
            if (pending !== undefined) return;
            pending = $.Schedule(0, () => {
                pending = undefined;
                if (root.IsValid() && (lookup || players.size || Object.keys(rules.builds).length)) refresh();
            });
        }
        const event = "ClientUI_FireOutput";
        function handle(message) {
            if (!root.IsValid()) {
                $.UnregisterForUnhandledEvent(event, listener);
                return;
            }
            if (message === "crygup_build_rows") return queueRefresh();
            if (message !== "crygup_build_menu") return;
            const row = root.FindChildrenWithClassTraverse("ToolsContextRow")[0];
            if (!row) return;
            row.SetHasClass("ToolsContextRow", false);
            refresh();
            const build = rowInfo(row);
            if (build) buildMenu(row, build);
        }
        function stop() {
            if (listener !== undefined) $.UnregisterForUnhandledEvent(event, listener);
            if (pending !== undefined) $.CancelScheduled(pending);
            listener = pending = undefined;
            closeMenu();
            finishLookup("");
        }
        function start() {
            stop();
            rules = session.read(initial);
            players = new Set(rules.players);
            listener = $.RegisterForUnhandledEvent(event, handle);
            refresh();
        }
        eye.visible = true;
        eye.SetPanelEvent("onactivate", () => setTab(tab ? "" : "builds"));
        eye.SetPanelEvent("onmouseover", () => $.DispatchEvent("UIShowTextTooltip", eye, tab ? "Browse builds" : "Show hidden builds and players"));
        eye.SetPanelEvent("onmouseout", () => $.DispatchEvent("UIHideTextTooltip", eye));
        find("BuildToolsBuilds").SetPanelEvent("onactivate", () => setTab("builds"));
        find("BuildToolsPlayers").SetPanelEvent("onactivate", () => setTab("players"));
        find("BuildToolsDismiss").SetPanelEvent("onactivate", closeMenu);
        overlay.SetPanelEvent("oncancel", closeMenu);
        $.RegisterEventHandler("ReadyForDisplay", root, start);
        $.RegisterEventHandler("UnreadyForDisplay", root, stop);
        if (root.BReadyForDisplay()) start();
    });
})();
