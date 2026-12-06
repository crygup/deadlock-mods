(function () {
    "use strict";

    const context = $.GetContextPanel();
    const id = "crygup_vindicta_crosshair";
    const config = typeof DeadlockLocalConfig === "undefined" ? { revision: "", mods: [] } : DeadlockLocalConfig;
    const manifest = config.mods.find(mod => mod.id === id);
    const session = typeof DeadlockLocalSession === "function" ? DeadlockLocalSession(id) : null;
    let values = manifest ? manifest.values : {};
    if (session) values = session.read(values);

    if ($.RegisterForUnhandledEvent) {
        $.RegisterForUnhandledEvent("ClientUI_FireOutput", function (message) {
            const prefix = "DEADLOCK_LOCAL_CONFIG ";
            if (typeof message !== "string" || !message.startsWith(prefix)) return;
            try {
                const event = JSON.parse(message.slice(prefix.length));
                if (event.id === id && event.revision === config.revision) {
                    values = event.values;
                    if (session && context.IsValid()) session.write(values);
                }
            } catch (_) {}
        });
    }

    function ancestor(start, id) {
        for (let panel = start; panel && panel.IsValid(); panel = panel.GetParent()) {
            if (panel.id === id) return panel;
        }
        return null;
    }

    function scopeActive(owner, gameplay) {
        for (let panel = owner.FindChildTraverse("scope") || context;
            panel && panel.IsValid(); panel = panel.GetParent()) {
            if (panel.BHasClass("scoped")) return true;
            if (panel === gameplay) break;
        }
        return false;
    }

    function setDisplay(gameplay, enabled, reticle, line) {
        gameplay.SetHasClass("CrygupReplaceCharge", enabled);
        gameplay.SetHasClass("CrygupChargeLine", enabled && line);
        gameplay.SetHasClass("CrygupOwnReticle", enabled && reticle === 0);
        gameplay.SetHasClass("CrygupHideScopeDot", enabled && reticle !== 1);
    }

    let heroShop;
    let hudCore;
    let ultimate;
    function syncCooldown(gameplay) {
        gameplay.SetHasClass("CrygupCooldown", !!(gameplay.BHasClass("CrygupChargeLine") &&
            ultimate && ultimate.IsValid() && ultimate.BHasClass("cooling_down")));
    }
    let previous = "";
    function tick() {
        if (!context || !context.IsValid()) return;
        const owner = ancestor(context, "scope_screen_effect");
        const gameplay = owner && ancestor(owner, "gameplay_hud_alive");
        if (gameplay) {
            if (!heroShop || !heroShop.IsValid()) {
                for (let panel = gameplay.GetParent(); panel && panel.IsValid(); panel = panel.GetParent()) {
                    if (!panel.BHasClass("HudCore")) continue;
                    heroShop = panel.FindChildTraverse("CitadelHudHeroShop");
                    hudCore = panel;
                    break;
                }
            }
            // Set the modes before the scope opens so native HUD classes can show them on the first frame.
            const enabled = (heroShop && heroShop.BHasClass("hero_hornet")) || scopeActive(owner, gameplay);
            const reticle = values.reticle === 1 || values.reticle === 2 ? values.reticle : 0;
            const line = values.charge !== 1;
            const state = enabled ? reticle + ":" + line : "inactive";
            if (state !== previous) {
                previous = state;
                setDisplay(gameplay, enabled, reticle, line);
                syncCooldown(gameplay);
            }
            if (enabled && line && (!ultimate || !ultimate.IsValid()) && hudCore && hudCore.IsValid()) {
                ultimate = hudCore.FindChildTraverse("slot_signature_4");
                if (ultimate) {
                    $.RegisterEventHandler("StyleClassesChanged", ultimate, () => {
                        if (gameplay.IsValid() && gameplay.BHasClass("CrygupChargeLine")) syncCooldown(gameplay);
                    });
                    syncCooldown(gameplay);
                }
            }
        }
        $.Schedule(0.05, tick);
    }

    $.Schedule(0, tick);
})();

