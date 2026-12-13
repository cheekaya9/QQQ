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
import android.util.Base64;
import android.os.Build;
import android.os.Bundle;
import android.content.ActivityNotFoundException;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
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
        // مشاركة ملف الإكسل (base64) إلى واتساب مع نص الرسالة؛ يرجع true عند فتح المشاركة
        @JavascriptInterface public boolean shareXlsx(String base64, String fileName, String text) {
            try {
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                File dir = new File(getCacheDir(), "shares");
                if (!dir.exists()) dir.mkdirs();
                String safe = (fileName == null || fileName.trim().isEmpty()) ? "shipments.xlsx" : fileName.replaceAll("[\\/:*?\"<>|]", "_");
                File f = new File(dir, safe);
                FileOutputStream out = new FileOutputStream(f);
                out.write(data);
                out.close();
                Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", f);
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                final Intent toWa = new Intent(send).setPackage("com.whatsapp");
                final Intent chooser = Intent.createChooser(send, "مشاركة إلى واتساب");
                runOnUiThread(new Runnable() { public void run() {
                    try { startActivity(toWa); }
                    catch (ActivityNotFoundException e) { startActivity(chooser); }
                } });
                return true;
            } catch (Exception e) { return false; }
        }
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
