package com.atulchahar.syntropy;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Starts and stops the GPS for a run, and hands over the readings taken since the last call. */
@CapacitorPlugin(
    name = "RunTracker",
    permissions = @Permission(
        alias = "location",
        strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }
    )
)
public class RunPlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("location") == PermissionState.GRANTED) begin(call);
        else requestPermissionForAlias("location", call, "answered");
    }

    @PermissionCallback
    private void answered(PluginCall call) {
        if (getPermissionState("location") == PermissionState.GRANTED) begin(call);
        else done(call, "denied");
    }

    private void begin(PluginCall call) {
        LocationManager gps = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        if (!gps.getAllProviders().contains(LocationManager.GPS_PROVIDER)) {
            done(call, "unavailable");
            return;
        }
        if (!gps.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            done(call, "off");
            return;
        }
        try {
            ContextCompat.startForegroundService(getContext(), new Intent(getContext(), RunService.class));
            done(call, "ok");
        } catch (RuntimeException e) {
            done(call, "unavailable");
        }
    }

    private void done(PluginCall call, String state) {
        JSObject out = new JSObject();
        out.put("state", state);
        call.resolve(out);
    }

    @PluginMethod
    public void take(PluginCall call) {
        JSArray fixes = new JSArray();
        for (RunService.Fix f : RunService.take()) {
            JSObject o = new JSObject();
            o.put("lat", f.lat);
            o.put("lng", f.lng);
            o.put("accuracy", (double) f.accuracy);
            o.put("time", f.time);
            fixes.put(o);
        }
        JSObject out = new JSObject();
        out.put("fixes", fixes);
        out.put("running", RunService.running);
        call.resolve(out);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), RunService.class));
        call.resolve();
    }
}
