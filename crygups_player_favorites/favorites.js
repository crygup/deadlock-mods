(function () {
    "use strict";

    const root = $.GetContextPanel();
    const modId = "deadlock_friend_favorites";
    const prefix = "DEADLOCK_LOCAL_CONFIG ";
    const menuPrefix = "DEADLOCK_FAVORITES_MENU ";
    const config = typeof DeadlockLocalConfig === "undefined" ? { revision: 0 } : DeadlockLocalConfig;
    const categories = ["InGame", "Online", "Offline"];
    const actions = {
        brazilian: ["Adicionar aos favoritos", "Remover dos favoritos"],
        bulgarian: ["Добавяне към любими", "Премахване от любими"],
        czech: ["Přidat k oblíbeným", "Odebrat z oblíbených"],
        danish: ["Føj til favoritter", "Fjern fra favoritter"],
        dutch: ["Toevoegen aan favorieten", "Verwijderen uit favorieten"],
        english: ["Add to Favorites", "Remove from Favorites"],
        finnish: ["Lisää suosikkeihin", "Poista suosikeista"],
        french: ["Ajouter aux favoris", "Retirer des favoris"],
        german: ["Zu Favoriten hinzufügen", "Aus Favoriten entfernen"],
        greek: ["Προσθήκη στα αγαπημένα", "Αφαίρεση από τα αγαπημένα"],
        hungarian: ["Hozzáadás a kedvencekhez", "Eltávolítás a kedvencekből"],
        indonesian: ["Tambahkan ke favorit", "Hapus dari favorit"],
        italian: ["Aggiungi ai preferiti", "Rimuovi dai preferiti"],
        japanese: ["お気に入りに追加", "お気に入りから削除"],
        koreana: ["즐겨찾기에 추가", "즐겨찾기에서 제거"],
        latam: ["Añadir a favoritos", "Quitar de favoritos"],
        norwegian: ["Legg til i favoritter", "Fjern fra favoritter"],
        polish: ["Dodaj do ulubionych", "Usuń z ulubionych"],
        portuguese: ["Adicionar aos favoritos", "Remover dos favoritos"],
        romanian: ["Adaugă la favorite", "Elimină din favorite"],
        russian: ["Добавить в избранное", "Удалить из избранного"],
        schinese: ["添加到收藏", "取消收藏"],
        spanish: ["Añadir a favoritos", "Quitar de favoritos"],
        swedish: ["Lägg till i favoriter", "Ta bort från favoriter"],
        tchinese: ["加入最愛", "從最愛移除"],
        thai: ["เพิ่มในรายการโปรด", "นำออกจากรายการโปรด"],
        turkish: ["Favorilere ekle", "Favorilerden kaldır"],
        ukrainian: ["Додати до улюблених", "Видалити з улюблених"],
        vietnamese: ["Thêm vào mục yêu thích", "Xóa khỏi mục yêu thích"],
    };
    const translations = {
        bulgarian: "Любими",
        czech: "Oblíbení",
        danish: "Favoritter",
        dutch: "Favorieten",
        finnish: "Suosikit",
        greek: "Αγαπημένα",
        hungarian: "Kedvencek",
        italian: "Preferiti",
        koreana: "즐겨찾기",
        norwegian: "Favoritter",
        portuguese: "Favoritos",
        romanian: "Favorite",
        spanish: "Favoritos",
        swedish: "Favoriter",
        tchinese: "最愛",
        vietnamese: "Yêu thích",
    };
    const token = "#Citadel_HeroBuilds_Tab_Favorites";
    const words = actions[$.Language()] || actions.english;
    const copies = new Map();
    const friends = new Map();
    let favorites = new Set(config.friendFavorites || []);
    let section;
    const lastCategory = new Map();
    const settingsId = "crygup_player_favorites";
    const manifest = (config.mods || []).find(mod => mod.id === settingsId);
    const session = typeof DeadlockLocalSession === "function" ? DeadlockLocalSession(settingsId) : null;
    const initial = manifest ? manifest.values : {position: 0};
    let position = (session ? session.read(initial) : initial).position;

    function title() {
        return translations[$.Language()] || ($.CanLocalize(token) ? $.Localize(token) : "Favorites");
    }

    function listen(channel, callback) {
        const event = "ClientUI_FireOutput";
        const handle = $.RegisterForUnhandledEvent(event, message => {
            if (!root.IsValid()) {
                $.UnregisterForUnhandledEvent(event, handle);
                return;
            }
            if (typeof message !== "string" || !message.startsWith(channel)) return;
            let data;
            try { data = JSON.parse(message.slice(channel.length)); } catch (_) { return; }
            callback(data);
        });
    }

    function sendMenu(data) {
        $.DispatchEvent("ClientUI_FireOutput", menuPrefix + JSON.stringify(data));
    }

    function accountId(row) {
        const avatar = row.FindChildTraverse("AvatarImage");
        return avatar && /^\d+$/.test(avatar.accountid) && String(avatar.accountid) !== "0" ? String(avatar.accountid) : "";
    }

    function setFavorite(id, enabled) {
        if (favorites.has(id) === enabled) return;
        if (enabled) favorites.add(id);
        else favorites.delete(id);
        const values = Object.fromEntries([...favorites].map(id => [id, 1]));
        const message = prefix + JSON.stringify({ revision: config.revision, id: modId, values });
        $.Msg(message);
        $.DispatchEvent("ClientUI_FireOutput", message);
        refresh();
    }

    function configureMenu() {
        const action = root.FindChildTraverse("FriendFavoritesAction");
        if (!action) return;
        const profile = root.FindChildTraverse("ProfileCard");
        const label = action.FindChildTraverse("FriendFavoritesLabel");
        let target = "";
        let known = false;
        let selected = false;
        listen(menuPrefix, data => {
            if (data.type !== "state" || data.id !== target) return;
            known = true;
            selected = data.favorite;
            action.style.visibility = data.friend ? "visible" : "collapse";
            label.text = words[data.favorite ? 1 : 0];
        });
        action.FindChildTraverse("FriendFavoritesButton").SetPanelEvent("onactivate", () => {
            if (!known || !target) return;
            sendMenu({ type: "set", id: target, enabled: !selected });
            $.DispatchEvent("DismissAllContextMenus");
        });
        function query() {
            if (!root.IsValid()) return;
            const id = profile && accountId(profile);
            if (id !== target) {
                target = id;
                known = false;
                action.style.visibility = "collapse";
            }
            if (target && !known) sendMenu({ type: "get", id: target });
            $.Schedule(0.25, query);
        }
        query();
    }

    function nativeInvite(id) {
        const source = friends.get(id);
        if (!source || !source.IsValid() || accountId(source) !== id) return null;
        const buttons = source.FindChildTraverse("Buttons");
        const invite = buttons && buttons.FindChildrenWithClassTraverse("InviteToParty")[0];
        return invite && invite.visible && invite.enabled ? invite : null;
    }

    function copyFriend(entries, id, category) {
        let row = copies.get(id);
        if (!row || !row.IsValid()) {
            row = $.CreatePanel("Panel", entries, "");
            row.BLoadLayoutSnippet("FavoriteFriend");
            row.FindChildTraverse("FavoriteInvite").SetPanelEvent("onactivate", () => {
                const invite = nativeInvite(id);
                if (invite) $.DispatchEvent("Activated", invite, "mouse");
            });
            for (const name of ["AvatarImage", "UserName", "RichPresence"]) {
                row.FindChildTraverse(name).accountid = id;
            }
            const body = row.FindChildTraverse("MainContents");
            // Give the native event parser the exact 64-bit Steam ID.
            const steamId = (76561197960265728n + BigInt(id)).toString();
            $.CreatePanelWithProperties("Panel", body, "FavoriteMenuTarget", {
                style: "width: 100%; height: 100%;",
                oncontextmenu: "CitadelShowPlayerContextMenu(" + steamId + ")",
            });
            copies.set(id, row);
        } else if (row.GetParent() !== entries) {
            row.SetParent(entries);
        }
        row.SetHasClass("InGame", category === "InGame");
        row.SetHasClass("Online", category === "Online");
        row.SetHasClass("FriendFavoriteOffline", category === "Offline");
        row.FindChildTraverse("FavoriteInvite").visible = !!nativeInvite(id);
        return row;
    }

    function refresh() {
        const list = root.FindChildTraverse("FriendsCategories");
        if (!list) return;
        const stock = list.Children().filter(panel => panel.BHasClass("FriendsCategory") &&
            !panel.BHasClass("FriendFavorites"));
        const playing = stock.find(panel => panel.BHasClass("InGame"));
        const online = stock.find(panel => panel.BHasClass("Online"));
        const offline = stock.find(panel => panel.BHasClass("Offline"));
        if (!playing) return;
        const host = position === 2 && offline ? offline : playing;
        const current = host.FindChildTraverse("FavoriteSection");
        if (!current) return;
        if (section !== current) {
            section = current;
            section.FindChildTraverse("FavoriteTitle").text = title();
        }
        const first = host.Children()[0];
        if (position === 1 && first !== section) {
            host.MoveChildBefore(section, first);
        } else if (position !== 1 && first === section) {
            host.MoveChildAfter(section, host.FindChildTraverse("FriendEntries"));
        }

        friends.clear();
        for (const [index, group] of [playing, online, offline].entries()) {
            const nativeEntries = group && group.FindChildTraverse("FriendEntries");
            if (!nativeEntries) continue;
            const rows = nativeEntries.Children();
            let hidden = 0;
            for (const source of rows) {
                const id = accountId(source);
                const favorite = favorites.has(id);
                source.SetHasClass("FavoriteShownElsewhere", favorite);
                if (favorite) ++hidden;
                if (!id || friends.has(id)) continue;
                friends.set(id, source);
                if (favorite) lastCategory.set(id, categories[index]);
            }
            group.SetHasClass("OnlyFavoriteRows", group !== playing && hidden > 0 && hidden === rows.length);
        }
        const entries = section.FindChildTraverse("FavoriteEntries");
        const playingEntries = playing.FindChildTraverse("PlayingFavoriteEntries");
        let hasNonPlaying = false;
        for (const id of favorites) {
            const category = lastCategory.get(id) || "Offline";
            const isPlaying = category === "InGame" && friends.has(id);
            copyFriend(isPlaying ? playingEntries : entries, id, isPlaying ? "InGame" :
                (category === "InGame" ? "Offline" : category));
            if (!isPlaying) hasNonPlaying = true;
        }
        for (const [id, row] of copies) {
            if (favorites.has(id)) continue;
            lastCategory.delete(id);
            if (row.IsValid()) row.DeleteAsync(0);
            copies.delete(id);
        }
        playing.SetHasClass("HasFavoriteSection", host === playing && hasNonPlaying);
        playing.SetHasClass("FavoritesAbove", position === 1);
        if (offline) offline.SetHasClass("HasFavoriteSection", host === offline && hasNonPlaying);
    }

    function update() {
        if (!root.IsValid()) return;
        if (root.visible || (favorites.size && (!section || !section.IsValid()))) refresh();
        $.Schedule(0.75, update);
    }

    $.Schedule(0, () => {
        if (root.FindChildTraverse("FriendFavoritesAction")) {
            configureMenu();
            return;
        }
        listen(prefix, change => {
            if (change.revision !== config.revision) return;
            if (change.id === settingsId) {
                position = change.values.position;
                if (session) session.write(change.values);
                refresh();
            } else if (change.id === modId) {
                favorites = new Set(Object.keys(change.values));
            }
        });
        listen(menuPrefix, data => {
            if (data.type !== "get" && data.type !== "set") return;
            refresh();
            if (!friends.has(data.id) && !favorites.has(data.id)) return;
            if (data.type === "set") setFavorite(data.id, data.enabled === true);
            sendMenu({ type: "state", id: data.id, friend: true, favorite: favorites.has(data.id) });
        });
        let opening = 0;
        $.RegisterEventHandler("ReadyForDisplay", root, () => {
            const generation = ++opening;
            // The game can create the Playing category just after showing the list.
            function prepare(framesLeft) {
                if (!root.IsValid() || generation !== opening) return;
                refresh();
                if (favorites.size && (!section || !section.IsValid()) && framesLeft > 0) {
                    $.Schedule(0.016, () => prepare(framesLeft - 1));
                }
            }
            prepare(12);
        });
        $.RegisterEventHandler("UnreadyForDisplay", root, () => { ++opening; });
        update();
    });
})();
