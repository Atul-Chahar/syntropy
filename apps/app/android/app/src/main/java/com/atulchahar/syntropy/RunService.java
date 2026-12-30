package com.atulchahar.syntropy;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import java.util.ArrayList;
import java.util.List;

/**
 * Keeps the GPS on during a run, also with the screen off. Readings wait here until the app asks
 * for them, because the page may be asleep. They stay in memory on this phone and are never sent.
 */
public class RunService extends Service implements LocationListener {

    static final class Fix {

        final double lat;
        final double lng;
        final float accuracy;
        final long time;

        Fix(double lat, double lng, float accuracy, long time) {
            this.lat = lat;
            this.lng = lng;
            this.accuracy = accuracy;
            this.time = time;
        }
    }

    private static final String CHANNEL = "run";
    private static final int ID = 7301;
    /** Four hours at one reading a second. */
    private static final int MOST = 4 * 3600;
    private static final List<Fix> waiting = new ArrayList<>();
    static volatile boolean running;

    static List<Fix> take() {
        synchronized (waiting) {
            List<Fix> out = new ArrayList<>(waiting);
            waiting.clear();
            return out;
        }
    }

    @Override
    @SuppressLint("MissingPermission")
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (running) return START_NOT_STICKY;
        try {
            ServiceCompat.startForeground(
                this,
                ID,
                notification(),
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0
            );
            LocationManager gps = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            take();
            gps.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper());
            running = true;
        } catch (RuntimeException e) {
            // No permission, or no GPS in this phone.
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private Notification notification() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel c = new NotificationChannel(CHANNEL, "Runs", NotificationManager.IMPORTANCE_LOW);
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(c);
        }
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("syntropy://run"), this, MainActivity.class);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("Your run is being tracked")
            .setContentText("Tap to see distance and pace")
            .setContentIntent(
                PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)
            )
            .setOngoing(true)
            .setUsesChronometer(false)
            .build();
    }

    @Override
    public void onLocationChanged(Location l) {
        if (!l.hasAccuracy()) return;
        long age = (SystemClock.elapsedRealtimeNanos() - l.getElapsedRealtimeNanos()) / 1_000_000L;
        Fix f = new Fix(l.getLatitude(), l.getLongitude(), l.getAccuracy(), System.currentTimeMillis() - age);
        synchronized (waiting) {
            if (waiting.size() < MOST) waiting.add(f);
        }
    }

    // Phones before Android 11 have no default versions of these.
    @Override
    public void onProviderEnabled(String provider) {}

    @Override
    public void onProviderDisabled(String provider) {}

    @Override
    @SuppressWarnings("deprecation")
    public void onStatusChanged(String provider, int status, Bundle extras) {}

    @Override
    public void onDestroy() {
        running = false;
        ((LocationManager) getSystemService(Context.LOCATION_SERVICE)).removeUpdates(this);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
