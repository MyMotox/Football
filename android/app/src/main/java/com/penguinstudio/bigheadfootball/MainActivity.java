package com.penguinstudio.bigheadfootball;

import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import com.singular.sdk.Singular;
import com.singular.sdk.SingularConfig;

public class MainActivity extends BridgeActivity {
    // --- Singular (attribution / MMP), mêmes clés que l'app iOS ---
    private static final String SINGULAR_API_KEY = "SINGULAR_API_KEY";
    private static final String SINGULAR_API_SECRET = "SINGULAR_API_SECRET";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Pont JS → Singular (plugin local, pas un paquet npm) : à enregistrer AVANT super.onCreate.
        registerPlugin(SingularPlugin.class);
        super.onCreate(savedInstanceState);

        // Démarre Singular : installation (Google Play Install Referrer), sessions,
        // puis les événements envoyés par le jeu via SingularPlugin.
        try {
            Singular.init(getApplicationContext(), new SingularConfig(SINGULAR_API_KEY, SINGULAR_API_SECRET));
        } catch (Exception e) {
            android.util.Log.w("Singular", "init failed", e);
        }
        // Pas de « clic » système d'Android à chaque appui (option « Sons des touches ») :
        // il sortait même volume du jeu à 0. Les sons du jeu suivent ses propres réglages.
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) webView.setSoundEffectsEnabled(false);
        getWindow().getDecorView().setSoundEffectsEnabled(false);

        // Si Android tue le moteur web pendant que l'app dort (mémoire), Capacitor ne
        // gère pas l'événement : l'app plante ou reste sur un écran vide au retour
        // (ex. tap sur une notif). On recrée l'activité pour recharger le jeu proprement.
        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    runOnUiThread(MainActivity.this::recreate);
                    return true;
                }
            });
        }
    }
}
