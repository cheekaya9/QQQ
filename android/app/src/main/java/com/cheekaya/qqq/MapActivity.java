package com.cheekaya.qqq;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.Toast;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// خريطة داخل التطبيق بنسخة الكمبيوتر، وزر الاتجاهات يفتح تطبيق خرائط جوجل
public class MapActivity extends Activity {
    static final String DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
    // إحداثيات الدبوس داخل رابط maps/place
    static final Pattern PIN = Pattern.compile("!3d(-?\\d+\\.\\d+)!4d(-?\\d+\\.\\d+)");

    WebView web;
    Button go;
    String searchUrl;
    String pin;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        searchUrl = getIntent().getStringExtra("url");
        if (searchUrl == null) { finish(); return; }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        web = new WebView(this);
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        go = new Button(this);
        go.setText("جاري تحديد العنوان… (فتح في خرائط جوجل)");
        go.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { openDirections(); }
        });
        root.addView(go, new LinearLayout.LayoutParams(-1, -2));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUserAgentString(DESKTOP_UA);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String scheme = r.getUrl().getScheme();
                // نتجاهل محاولات فتح تطبيقات أخرى من داخل الصفحة
                return !("http".equals(scheme) || "https".equals(scheme));
            }
            @Override public void doUpdateVisitedHistory(WebView v, String url, boolean reload) {
                readPin(url);
            }
        });
        web.loadUrl(searchUrl);
    }

    void readPin(String url) {
        if (url == null || !url.contains("/maps/place/")) return;
        Matcher m = PIN.matcher(url);
        String found = null;
        while (m.find()) found = m.group(1) + "," + m.group(2);
        if (found == null) return;
        pin = found;
        go.setText("✓ تم تحديد العنوان — الاتجاهات");
    }

    void openDirections() {
        String url = searchUrl;
        if (pin != null) {
            url = "https://www.google.com/maps/dir/?api=1&destination=" + pin + "&travelmode=driving";
        } else {
            Toast.makeText(this, "لم يتم تحديد دبوس، سيتم البحث بنص العنوان", Toast.LENGTH_LONG).show();
        }
        Uri u = Uri.parse(url);
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, u);
            i.setPackage("com.google.android.apps.maps");
            startActivity(i);
        } catch (Exception e) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e2) {}
        }
    }

    @Override protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
