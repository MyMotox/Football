package com.penguinstudio.bigheadfootball;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.singular.sdk.Singular;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/**
 * Pont JS → Singular : le jeu (site chargé dans la WebView) envoie ses événements
 * (création de compte, achats intégrés, tuto, campagne…) via
 * window.Capacitor.Plugins.Singular. Voir js/singular.js.
 */
@CapacitorPlugin(name = "Singular")
public class SingularPlugin extends Plugin {

    // Singular n'accepte que des valeurs texte/nombre dans les attributs.
    private static Map<String, Object> cleanArgs(JSObject raw) {
        Map<String, Object> out = new HashMap<>();
        if (raw == null) return out;
        Iterator<String> keys = raw.keys();
        while (keys.hasNext()) {
            String k = keys.next();
            Object v = raw.opt(k);
            if (v instanceof String || v instanceof Number) out.put(k, v);
            else if (v instanceof Boolean) out.put(k, ((Boolean) v) ? "true" : "false");
        }
        return out;
    }

    @PluginMethod
    public void event(PluginCall call) {
        String name = call.getString("name");
        if (name == null || name.isEmpty()) { call.reject("name manquant"); return; }
        Map<String, Object> args = cleanArgs(call.getObject("args"));
        if (args.isEmpty()) Singular.event(name);
        else Singular.eventJSON(name, new org.json.JSONObject(args));
        call.resolve();
    }

    // Achat intégré validé par le serveur : événement de revenu standard Singular (__iap__).
    @PluginMethod
    public void revenue(PluginCall call) {
        String currency = call.getString("currency");
        Double amount = call.getDouble("amount");
        if (currency == null || currency.isEmpty() || amount == null || amount <= 0) { call.reject("montant invalide"); return; }
        Map<String, Object> args = cleanArgs(call.getObject("args"));
        if (args.isEmpty()) Singular.revenue(currency, amount);
        else Singular.revenue(currency, amount, args);
        call.resolve();
    }

    @PluginMethod
    public void setCustomUserId(PluginCall call) {
        String id = call.getString("id");
        if (id != null && !id.isEmpty()) Singular.setCustomUserId(id);
        call.resolve();
    }

    @PluginMethod
    public void unsetCustomUserId(PluginCall call) {
        Singular.unsetCustomUserId();
        call.resolve();
    }
}
