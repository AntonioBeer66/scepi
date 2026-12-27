package fr.scepi.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    static final String SITE = "https://www.scepinvaders.com/";

    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            // Liens hors du site (mailto, réseaux sociaux…) : appli dédiée.
            // Avec ou sans www : le site renvoie l'un vers l'autre.
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String host = r.getUrl().getHost();
                if ("www.scepinvaders.com".equals(host) || "scepinvaders.com".equals(host)) return false;
                Uri u = r.getUrl();
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
                return true;
            }
        });

        // Tout l'écran, encoche comprise, en portrait comme en paysage :
        // les pages gèrent elles-mêmes les bords (env(safe-area-inset-*)).
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= 30
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        frequenceMax();
        web.setBackgroundColor(0xff0c0914);
        setContentView(web);
        web.loadUrl(SITE);
    }

    // Sans demande de l'appli, beaucoup de téléphones brident une WebView à 60 Hz :
    // on prend le mode le plus rapide (120 Hz…) à la même définition d'écran.
    private void frequenceMax() {
        Display ecran = getWindowManager().getDefaultDisplay();
        Display.Mode mieux = ecran.getMode();
        for (Display.Mode m : ecran.getSupportedModes()) {
            if (m.getPhysicalWidth() == mieux.getPhysicalWidth()
                    && m.getPhysicalHeight() == mieux.getPhysicalHeight()
                    && m.getRefreshRate() > mieux.getRefreshRate()) mieux = m;
        }
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        lp.preferredDisplayModeId = mieux.getModeId();
        getWindow().setAttributes(lp);
        // Android 15 : la fréquence se demande aussi vue par vue, et le système
        // la baisse de lui-même quand peu de choses bougent (une seule carte).
        if (Build.VERSION.SDK_INT >= 35) {
            web.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_HIGH);
            getWindow().setFrameRatePowerSavingsBalanced(false);
        }
    }

    // Barres système cachées ; un glissement depuis le bord les montre un instant.
    private void pleinEcran() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            c.hide(WindowInsets.Type.systemBars());
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) pleinEcran();
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush(); // garde la connexion (mot de passe) entre deux lancements
    }
}
