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
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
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
    // طلب الكاميرا المعلّق من الصفحة (ماسح QR) واختيار صورة من الجهاز
    private PermissionRequest pendingCamera;
    private ValueCallback<Uri[]> pendingFile;
    private static final int REQ_CAMERA = 3, REQ_FILE = 4;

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
            // الكاميرا لصفحة التطبيق فقط، وبدون ميكروفون
            @Override public void onPermissionRequest(final PermissionRequest request) {
                boolean wantsCamera = false;
                for (String res : request.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) wantsCamera = true;
                Uri origin = request.getOrigin();
                if (!wantsCamera || !"https".equals(origin.getScheme()) || !"cheekaya9.github.io".equals(origin.getHost())) { request.deny(); return; }
                if (Build.VERSION.SDK_INT < 23 || checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    return;
                }
                if (pendingCamera != null) pendingCamera.deny();
                pendingCamera = request;
                requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingCamera == request) pendingCamera = null;
            }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingFile != null) pendingFile.onReceiveValue(null);
                pendingFile = callback;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                } catch (Exception e) {
                    pendingFile = null;
                    return false;
                }
                return true;
            }
        });
        web.loadUrl(APP_URL);
        NotifyService.start(this);
        // أول تشغيل بعد التثبيت (بغض النظر عن حالة الحساب): اطلب إذن الإشعارات والموقع (GPS) من النظام مرة واحدة
        if (!prefs.getBoolean("asked_sys", false)) {
            prefs.edit().putBoolean("asked_sys", true).apply();
            java.util.ArrayList<String> need = new java.util.ArrayList<>();
            if (Build.VERSION.SDK_INT >= 33 && !notifGranted()) { need.add(Manifest.permission.POST_NOTIFICATIONS); prefs.edit().putBoolean("asked", true).apply(); }
            if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.ACCESS_FINE_LOCATION);
            if (!need.isEmpty()) requestPermissions(need.toArray(new String[0]), 1);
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

    void openInstaller(File apk) {
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
            web.evaluateJavascript("window.__apkProgress && window.__apkProgress(-2)", null);
            return;
        }
        Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", apk);
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(i);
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
                // قائمة المشاركة دائماً حتى يختار المستخدم حساب واتساب (العادي أو Business) والمحادثة
                final Intent chooser = Intent.createChooser(send, "مشاركة إلى واتساب");
                runOnUiThread(new Runnable() { public void run() { startActivity(chooser); } });
                return true;
            } catch (Exception e) { return false; }
        }
        @JavascriptInterface public int appVersionCode() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception e) { return 0; }
        }

        // يقرأ رقم أحدث نسخة من وصف الإصدار apk-latest (الصيغة code=N) ويخبر الصفحة إن كانت أحدث
        @JavascriptInterface public void checkApkUpdate() {
            new Thread(new Runnable() { public void run() {
                try {
                    java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL("https://api.github.com/repos/cheekaya9/QQQ/releases/tags/apk-latest").openConnection();
                    c.setConnectTimeout(15000); c.setReadTimeout(15000);
                    c.setRequestProperty("Accept", "application/vnd.github+json");
                    java.io.InputStream in = c.getInputStream();
                    java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                    byte[] buf = new byte[4096]; int n;
                    while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                    in.close();
                    String body = new org.json.JSONObject(bo.toString("UTF-8")).optString("body", "");
                    java.util.regex.Matcher m = java.util.regex.Pattern.compile("code=(\\d+)").matcher(body);
                    final int remote = m.find() ? Integer.parseInt(m.group(1)) : 0;
                    final int local = appVersionCode();
                    if (remote > local) {
                        runOnUiThread(new Runnable() { public void run() {
                            web.evaluateJavascript("window.__apkUpdateAvailable && window.__apkUpdateAvailable(" + remote + ")", null);
                        }});
                    }
                } catch (Exception e) { }
            }}).start();
        }

        // ينزّل أحدث APK مع إرسال النسبة للصفحة، ثم يفتح مُثبّت أندرويد لتحديث النسخة الحالية
        @JavascriptInterface public void installUpdate() {
            new Thread(new Runnable() { public void run() {
                try {
                    File dir = new File(getCacheDir(), "updates"); dir.mkdirs();
                    File out = new File(dir, "QQQ-update.apk");
                    java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL("https://github.com/cheekaya9/QQQ/releases/download/apk-latest/QQQ.apk").openConnection();
                    c.setInstanceFollowRedirects(true); c.setConnectTimeout(20000); c.setReadTimeout(30000);
                    final long total = c.getContentLength();
                    java.io.InputStream in = c.getInputStream();
                    FileOutputStream fo = new FileOutputStream(out);
                    byte[] buf = new byte[8192]; long got = 0; int n; int lastPct = -1;
                    while ((n = in.read(buf)) > 0) {
                        fo.write(buf, 0, n); got += n;
                        if (total > 0) {
                            final int pct = (int) (got * 100 / total);
                            if (pct != lastPct) {
                                lastPct = pct;
                                runOnUiThread(new Runnable() { public void run() {
                                    web.evaluateJavascript("window.__apkProgress && window.__apkProgress(" + pct + ")", null);
                                }});
                            }
                        }
                    }
                    fo.close(); in.close();
                    runOnUiThread(new Runnable() { public void run() { openInstaller(out); } });
                } catch (Exception e) {
                    runOnUiThread(new Runnable() { public void run() {
                        web.evaluateJavascript("window.__apkProgress && window.__apkProgress(-1)", null);
                    }});
                }
            }}).start();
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

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != REQ_CAMERA || pendingCamera == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
            pendingCamera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        } else {
            pendingCamera.deny();
        }
        pendingCamera = null;
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != REQ_FILE || pendingFile == null) return;
        pendingFile.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        pendingFile = null;
    }

    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onResume() { super.onResume(); foreground = true; web.onResume(); }
    @Override protected void onPause() { foreground = false; super.onPause(); }
}
