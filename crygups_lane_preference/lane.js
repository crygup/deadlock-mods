(function () {
    "use strict";
    const id = "crygup_lane_preference";
    const config = typeof DeadlockLocalConfig !== "undefined" && DeadlockLocalConfig.mods.find(mod => mod.id === id);
    if (!config) return;
    const session = DeadlockLocalSession(id);
    const panel = $.GetContextPanel();
    let owner = panel;
    while (owner.GetParent()) owner = owner.GetParent();

    function preference() {
        return session.read(config.values).lane === 1 ? 1 : 0;
    }

    function apply(popup, joined) {
        const selector = popup.FindChildTraverse("LanePreferenceSelector");
        const target = "lanepreference_" + preference();
        if (!selector || !selector.GetSelected()) return;
        if (selector.GetSelected().id !== target) {
            selector.SetSelected(target);
        } else if (joined) {
            // A solo selection may already be visible before the party accepts updates.
            $.DispatchEvent("DropDownSelectionChanged", selector);
        }
    }

    if (panel.paneltype === "CitadelParty") {
        const event = "CitadelPartyJoined";
        const handle = $.RegisterForUnhandledEvent(event, function () {
            if (!panel.IsValid()) {
                $.UnregisterForUnhandledEvent(event, handle);
                return;
            }
            if (!preference()) return;
            $.Schedule(0, function () {
                if (!panel.IsValid()) return;
                const open = owner.FindChildrenWithClassTraverse("CrygupLanePopup").find(p => !p.BHasClass("Hidden"));
                if (open) {
                    apply(open, true);
                    return;
                }
                // Only the native Party Settings popup can apply this option to a party.
                owner.SetAttributeInt("crygup_lane_auto_popup", 1);
                $.DispatchEvent("CitadelShowJoinOrCreatePartyPopup");
                $.Schedule(0, () => owner.SetAttributeInt("crygup_lane_auto_popup", 0));
            });
        });
        return;
    }

    const automatic = owner.GetAttributeInt("crygup_lane_auto_popup", 0) === 1;
    owner.SetAttributeInt("crygup_lane_auto_popup", 0);
    panel.AddClass("CrygupLanePopup");
    if (automatic) panel.visible = false;
    $.Schedule(0, function () {
        if (!panel.IsValid()) return;
        apply(panel, automatic);
        if (automatic) {
            $.DispatchEvent("UIPopupButtonClicked", panel);
            return;
        }
        const selector = panel.FindChildTraverse("LanePreferenceSelector");
        if (!selector) return;
        for (const lane of [0, 1]) {
            const option = selector.FindDropDownMenuChild("lanepreference_" + lane);
            if (!option) continue;
            // Only a player's choice should replace the saved value.
            $.RegisterEventHandler("Activated", option, function () {
                if (preference() !== lane) {
                    const values = { lane: lane };
                    session.write(values);
                    $.Msg("DEADLOCK_LOCAL_CONFIG " + JSON.stringify({revision: DeadlockLocalConfig.revision, id: id, values: values}));
                }
                return false;
            });
        }
    });
})();
