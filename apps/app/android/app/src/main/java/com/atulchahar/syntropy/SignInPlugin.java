package com.atulchahar.syntropy;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/**
 * Sign-in through the phone's own browser. A listener on 127.0.0.1 waits for the browser to come
 * back with the answer; nothing outside this phone can reach it, and it closes right after.
 */
@CapacitorPlugin(name = "SignIn")
public class SignInPlugin extends Plugin {

    private static final String PATH = "/auth/callback";
    private static final String PAGE =
        "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>" +
        "<title>Syntropy</title><style>body{font:17px system-ui;display:grid;place-items:center;" +
        "min-height:90vh;margin:0;text-align:center;color-scheme:light dark}a{color:inherit}</style>" +
        "<p>You can go back to Syntropy.<br><br><a href='syntropy://signin'>Open Syntropy</a></p>";

    private final Handler main = new Handler(Looper.getMainLooper());
    private ServerSocket server;
    private PluginCall waiting;
    private boolean away;

    @PluginMethod
    public void start(PluginCall call) {
        close();
        try {
            ServerSocket s = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"));
            server = s;
            new Thread(() -> serve(s), "sign-in").start();
            JSObject out = new JSObject();
            out.put("port", s.getLocalPort());
            call.resolve(out);
        } catch (IOException e) {
            call.reject("Could not start the sign-in listener", e);
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        Uri url = Uri.parse(call.getString("url", ""));
        if (!"https".equals(url.getScheme()) || server == null) {
            call.reject("Nothing to open");
            return;
        }
        synchronized (this) {
            waiting = call;
            away = false;
        }
        // An empty session is all a browser needs to open this as a Custom Tab over the app.
        Bundle session = new Bundle();
        session.putBinder("android.support.customtabs.extra.SESSION", null);
        Intent i = new Intent(Intent.ACTION_VIEW, url).putExtras(session);
        main.post(() -> {
            try {
                getActivity().startActivity(i);
            } catch (Exception e) {
                PluginCall c = take();
                if (c != null) c.reject("No browser on this phone", e);
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        close();
        call.resolve();
    }

    @Override
    protected void handleOnPause() {
        away = true;
    }

    /** Back in the app without an answer: the browser was closed. */
    @Override
    protected void handleOnResume() {
        if (!away || waiting == null) return;
        main.postDelayed(() -> finish(null), 1500);
    }

    @Override
    protected void handleOnDestroy() {
        close();
    }

    private void serve(ServerSocket s) {
        while (!s.isClosed()) {
            try (Socket c = s.accept()) {
                c.setSoTimeout(4000);
                BufferedReader in = new BufferedReader(
                    new InputStreamReader(c.getInputStream(), StandardCharsets.US_ASCII)
                );
                String line = in.readLine();
                String[] parts = line == null ? new String[0] : line.split(" ");
                boolean ours =
                    parts.length > 1 && "GET".equals(parts[0]) && parts[1].startsWith(PATH + "?");
                byte[] body = (ours ? PAGE : "").getBytes(StandardCharsets.UTF_8);
                OutputStream out = c.getOutputStream();
                String head =
                    "HTTP/1.1 " + (ours ? "200 OK" : "404 Not Found") +
                    "\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store" +
                    "\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Length: " +
                    body.length + "\r\n\r\n";
                out.write(head.getBytes(StandardCharsets.US_ASCII));
                out.write(body);
                out.flush();
                if (ours) {
                    finish("http://127.0.0.1:" + s.getLocalPort() + parts[1]);
                    comeBack();
                }
            } catch (IOException e) {
                // A closed listener ends the loop; a broken request is ignored.
            }
        }
    }

    /** Puts the app in front again, which also closes the browser tab above it. */
    private void comeBack() {
        main.post(() -> {
            Intent i = new Intent(getContext(), MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            try {
                getActivity().startActivity(i);
            } catch (Exception ignored) {
                // The page in the browser has a link back.
            }
        });
    }

    private synchronized PluginCall take() {
        PluginCall c = waiting;
        waiting = null;
        return c;
    }

    private void finish(String url) {
        PluginCall c = take();
        if (c == null) return;
        JSObject out = new JSObject();
        if (url != null) out.put("url", url);
        c.resolve(out);
    }

    private synchronized void close() {
        finish(null);
        try {
            if (server != null) server.close();
        } catch (IOException ignored) {
            // Already closed.
        }
        server = null;
    }
}
