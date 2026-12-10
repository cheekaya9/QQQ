package com.cheekaya.qqq;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Scanner;

/** خدمة أمامية: تستعلم من الخادم كل ~45 ثانية عن شحنات المندوب الجديدة/المتغيّرة وتعرض إشعاراً حتى والتطبيق مغلق. */
public class NotifyService extends Service {
    static final String SVC_CHANNEL = "qqq_service";
    static final int SVC_ID = 7001;
    static volatile boolean running = false;
    volatile boolean stop = false;
    Thread worker;
    PowerManager.WakeLock wl;

    static void start(Context c) {
        SharedPreferences p = c.getSharedPreferences("qqq", Context.MODE_PRIVATE);
        if (p.getString("push_token", "").length() < 32) return;
        Intent i = new Intent(c, NotifyService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) { /* قد يُمنع من الخلفية؛ يُعاد التشغيل عند فتح التطبيق */ }
    }

    static void stopService(Context c) {
        c.getSharedPreferences("qqq", Context.MODE_PRIVATE).edit().remove("push_token").apply();
        c.stopService(new Intent(c, NotifyService.class));
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        createChannels();
        Notification.Builder nb = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, SVC_CHANNEL) : new Notification.Builder(this);
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        nb.setSmallIcon(R.mipmap.ic_launcher).setContentTitle("شحنات السيد").setContentText("جاهز لاستقبال تنبيهات الشحنات")
          .setContentIntent(pi).setOngoing(true);
        Notification n = nb.build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(SVC_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(SVC_ID, n);

        if (!running) {
            running = true;
            stop = false;
            try {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "qqq:poll");
            } catch (Exception e) { wl = null; }
            worker = new Thread(new Runnable() { public void run() { loop(); } });
            worker.start();
        }
        return START_STICKY;
    }

    void createChannels() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel(SVC_CHANNEL, "خدمة التنبيهات", NotificationManager.IMPORTANCE_MIN));
            nm.createNotificationChannel(new NotificationChannel(MainActivity.CHANNEL, "تنبيهات الشحنات", NotificationManager.IMPORTANCE_HIGH));
        }
    }

    void loop() {
        while (!stop) {
            SharedPreferences p = getSharedPreferences("qqq", MODE_PRIVATE);
            String token = p.getString("push_token", "");
            if (token.length() < 32) break;
            try {
                if (wl != null) wl.acquire(30000);
                int code = pollOnce(token);
                if (code == 401) { p.edit().remove("push_token").apply(); break; }
            } catch (Exception e) { /* لا إنترنت الآن؛ نعيد المحاولة */ }
            finally { try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception e) {} }
            try { Thread.sleep(45000); } catch (InterruptedException e) { break; }
        }
        running = false;
        stopSelf();
    }

    int pollOnce(String token) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(MainActivity.SUPABASE_URL + "/functions/v1/device-poll").openConnection();
        c.setRequestMethod("POST");
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/json");
        c.setRequestProperty("apikey", MainActivity.SUPABASE_KEY);
        OutputStream os = c.getOutputStream();
        os.write(("{\"token\":\"" + token + "\"}").getBytes("UTF-8"));
        os.close();
        int code = c.getResponseCode();
        if (code != 200) { c.disconnect(); return code; }
        InputStream is = c.getInputStream();
        Scanner sc = new Scanner(is, "UTF-8").useDelimiter("\\A");
        String body = sc.hasNext() ? sc.next() : "";
        is.close();
        c.disconnect();
        JSONArray arr = new JSONObject(body).optJSONArray("notifications");
        // أثناء فتح التطبيق يتولى التطبيق نفسه التنبيه (تجنباً للتكرار)
        if (arr != null && !MainActivity.foreground) {
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                show(o.optString("title"), o.optString("body"), i);
            }
        }
        return 200;
    }

    void show(String title, String body, int idx) {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        Notification.Builder nb = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, MainActivity.CHANNEL) : new Notification.Builder(this);
        nb.setSmallIcon(R.mipmap.ic_launcher).setContentTitle(title).setContentText(body)
          .setStyle(new Notification.BigTextStyle().bigText(body)).setContentIntent(pi).setAutoCancel(true);
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify((int) ((System.currentTimeMillis() + idx) % 1000000) + 10, nb.build());
    }

    @Override public void onDestroy() {
        stop = true;
        if (worker != null) worker.interrupt();
        running = false;
        super.onDestroy();
    }

    @Override public void onTaskRemoved(Intent rootIntent) {
        // إبقاء الخدمة عند سحب التطبيق من الأحدث
        super.onTaskRemoved(rootIntent);
    }
}
