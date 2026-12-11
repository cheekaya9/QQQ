package com.cheekaya.qqq;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    // الرابط الحي: أي تعديل يُرفع على المستودع يظهر هنا تلقائياً دون إعادة تثبيت
    static final String APP_URL = "https://cheekaya9.github.io/QQQ/";
    static final String CHANNEL = "qqq_alerts";
    static final String SUPABASE_URL = "https://ezplykexaagissypwltx.supabase.co";
    static final String SUPABASE_KEY = "sb_publishable__vHtWmCiLe3r93plldKS2A_hHwsY7_r";
    static volatile boolean foreground = false;

    WebView web;
    SharedPreferences prefs;

    static final String POLYFILL =
        "(function(){if(window.__qqqN)return;window.__qqqN=1;" +
        "function N(t,o){QQQ.notify(String(t),(o&&o.body)?String(o.body):'');}" +
        "N.permission=QQQ.permission();" +
        "N.requestPermission=function(cb){QQQ.requestPermission();return new Promise(function(res){var n=0;" +
        "(function chk(){var p=QQQ.permission();if(p!=='default'||++n>60){N.permission=p;if(cb)cb(p);res(p);}else setTimeout(chk,500);})();});};" +
        "try{Object.defineProperty(window,'Notification',{value:N,configurable:true,writable:true});}catch(e){}" +
        "if(window.ServiceWorkerRegistration){ServiceWorkerRegistration.prototype.showNotification=function(t,o){N(t,o);return Promise.resolve();};}" +
        "})();";

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("qqq", MODE_PRIVATE);
        createChannel();
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0f131a"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        // شبكة أولاً: يجلب أحدث نسخة دائماً عند وجود إنترنت، ويعمل من الكاش عند انقطاعه
        s.setCacheMode(online() ? WebSettings.LOAD_NO_CACHE : WebSettings.LOAD_CACHE_ELSE_NETWORK);

        web.addJavascriptInterface(new Bridge(), "QQQ");
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView v, String u, android.graphics.Bitmap f) { v.evaluateJavascript(POLYFILL, null); }
            @Override public void onPageFinished(WebView v, String u) { v.evaluateJavascript(POLYFILL, null); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, android.webkit.WebResourceRequest r) {
                Uri u = r.getUrl();
                String us = u.toString();
                if (us.startsWith(APP_URL) || "cheekaya9.github.io".equals(u.getHost())) return false;
                String host = u.getHost() == null ? "" : u.getHost();
                String path = u.getPath() == null ? "" : u.getPath();
                boolean isMaps = host.equals("maps.app.goo.gl") || host.equals("goo.gl") || host.equals("maps.google.com")
                        || (host.endsWith("google.com") && path.startsWith("/maps"));
                // البحث بنص العنوان: Chrome Custom Tab فوق التطبيق (بجلسة Chrome) ليحدد جوجل المكان
                if (isMaps && path.startsWith("/maps/search")) {
                    try {
                        Intent ci = new Intent(Intent.ACTION_VIEW, u);
                        Bundle ex = new Bundle();
                        ex.putBinder("android.support.customtabs.extra.SESSION", null);
                        ci.putExtras(ex);
                        String bp = defaultBrowser();
                        if (bp == null) throw new Exception("no default browser");
                        ci.setPackage(bp);
                        startActivity(ci);
                        android.widget.Toast.makeText(MainActivity.this, "تشخيص: تم إرسال الرابط إلى المتصفح", android.widget.Toast.LENGTH_LONG).show();
                        return true;
                    } catch (Exception e) {
                        new android.app.AlertDialog.Builder(MainActivity.this).setTitle("تشخيص: فشل فتح Chrome").setMessage(e.getClass().getName() + "\n" + e.getMessage()).setPositiveButton("حسناً", null).show();
                    }
                }
                if (isMaps) {
                    try {
                        Intent i = new Intent(Intent.ACTION_VIEW, u);
                        i.setPackage("com.google.android.apps.maps");
                        startActivity(i);
                    } catch (Exception e) {
                        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e2) {}
                    }
                    return true;
                }
                if (us.startsWith("intent:")) {
                    try { startActivity(Intent.parseUri(us, Intent.URI_INTENT_SCHEME)); } catch (Exception e) {}
                    return true;
                }
                if ("http".equals(u.getScheme()) || "https".equals(u.getScheme())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) {}
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION}, 2);
                }
                cb.invoke(origin, true, false);
            }
        });
        web.loadUrl(APP_URL);
        NotifyService.start(this);
        // أول تشغيل بعد التثبيت: اطلب إذن الإشعارات من النظام (Android 13+)
        if (Build.VERSION.SDK_INT >= 33 && !notifGranted() && !prefs.getBoolean("asked", false)) {
            prefs.edit().putBoolean("asked", true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
    }

    // المتصفح الافتراضي للهاتف (وليس تطبيق الخرائط)
    String defaultBrowser() {
        try {
            Intent p = new Intent(Intent.ACTION_VIEW, Uri.parse("http://www.example.com")).addCategory(Intent.CATEGORY_BROWSABLE);
            android.content.pm.ResolveInfo ri = getPackageManager().resolveActivity(p, PackageManager.MATCH_DEFAULT_ONLY);
            if (ri == null || ri.activityInfo == null) return null;
            String pk = ri.activityInfo.packageName;
            return (pk == null || pk.equals("android")) ? null : pk;
        } catch (Exception e) { return null; }
    }

    boolean online() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        NetworkInfo n = cm.getActiveNetworkInfo();
        return n != null && n.isConnected();
    }

    void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel c = new NotificationChannel(CHANNEL, "تنبيهات الشحنات", NotificationManager.IMPORTANCE_HIGH);
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(c);
        }
    }

    boolean notifGranted() {
        return Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    class Bridge {
        @JavascriptInterface public String permission() {
            if (notifGranted()) return "granted";
            return prefs.getBoolean("asked", false) ? "denied" : "default";
        }
        @JavascriptInterface public void requestPermission() {
            runOnUiThread(new Runnable() { public void run() {
                if (Build.VERSION.SDK_INT >= 33 && !notifGranted()) {
                    prefs.edit().putBoolean("asked", true).apply();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
                }
            }});
        }
        @JavascriptInterface public void startPush(String token) {
            if (token == null || token.length() < 32) return;
            prefs.edit().putString("push_token", token).apply();
            NotifyService.start(MainActivity.this);
        }
        @JavascriptInterface public void stopPush() { NotifyService.stopService(MainActivity.this); }
        @JavascriptInterface public boolean hasPush() { return prefs.getString("push_token", "").length() >= 32; }
        @JavascriptInterface public boolean batteryOk() {
            if (Build.VERSION.SDK_INT < 23) return true;
            android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
            return pm.isIgnoringBatteryOptimizations(getPackageName());
        }
        @JavascriptInterface public void requestBatteryExemption() {
            runOnUiThread(new Runnable() { public void run() {
                try {
                    Intent i = new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()));
                    startActivity(i);
                } catch (Exception e) {}
            }});
        }
        @JavascriptInterface public void notify(String title, String body) {
            if (!notifGranted()) return;
            Intent i = new Intent(MainActivity.this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            int fl = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
            PendingIntent pi = PendingIntent.getActivity(MainActivity.this, 0, i, fl);
            Notification.Builder nb = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(MainActivity.this, CHANNEL) : new Notification.Builder(MainActivity.this);
            nb.setSmallIcon(R.mipmap.ic_launcher).setContentTitle(title).setContentText(body)
              .setStyle(new Notification.BigTextStyle().bigText(body)).setContentIntent(pi).setAutoCancel(true);
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify((int) (System.currentTimeMillis() % 100000), nb.build());
        }
    }

    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onResume() { super.onResume(); foreground = true; web.onResume(); }
    @Override protected void onPause() { foreground = false; super.onPause(); }
}
