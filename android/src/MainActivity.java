package in.biterush.mobile;

import android.Manifest;
import android.app.Activity;

import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.*;

public final class MainActivity extends Activity {
    private static final String DEMO = "https://appassets.androidplatform.net";
    private WebView web;
    private static final String CLOUD = "https://tmhuesccclltoygaqlbf.supabase.co";
    private GeolocationPermissions.Callback pending;
    private String requester;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        if (Build.VERSION.SDK_INT >= 35) {
            frame.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets safe = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return insets;
            });
        }
        web = new WebView(this);
        frame.addView(web);
        setContentView(frame);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString()+" BiteRushAndroid/1");
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (same(url,CLOUD) && "/functions/v1/biterush".equals(url.getPath())) return null;
                if (same(url,DEMO)) {
                    String path = url.getPath();
                    if ("/".equals(path)) path="/index.html";
                    if (path != null && path.matches("/(assets/)?[a-zA-Z0-9_.-]+") && !path.contains("..")) {
                        String ext = path.substring(path.lastIndexOf('.')+1);
                        String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                        if (ext.equals("js")) mime="application/javascript";
                        if (ext.equals("woff2")) mime="font/woff2";
                        try {
                            return new WebResourceResponse(mime, "UTF-8", getAssets().open(path.substring(1)));
                        } catch (IOException ignored) {}
                    }
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Unavailable",null,new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri=request.getUrl();
                if (same(uri,DEMO)) return !"/".equals(uri.getPath());
                if (request.hasGesture() && "https".equals(uri.getScheme()) &&
                    ("maps.google.com".equals(uri.getHost()) || "www.google.com".equals(uri.getHost()))) {
                    try {startActivity(new Intent(Intent.ACTION_VIEW,uri));}
                    catch (ActivityNotFoundException ex){Toast.makeText(MainActivity.this,"No maps app available",Toast.LENGTH_SHORT).show();}
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onGeolocationPermissionsShowPrompt(String site, GeolocationPermissions.Callback callback) {
                if (!same(Uri.parse(site),DEMO) || pending!=null) {
                    callback.invoke(site,false,false);
                    return;
                }
                if (hasLocation()) callback.invoke(site,true,false);
                else {
                    pending=callback;
                    requester=site;
                    requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION},1);
                }
            }
        });
        web.loadUrl(DEMO+"/");
    }

    private boolean hasLocation(){
        return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
        super.onRequestPermissionsResult(code,permissions,results);
        if(code==1 && pending!=null) {
            pending.invoke(requester,hasLocation(),false);
            pending=null;
        }
    }
    private static boolean same(Uri url,String site){
        return (url.getScheme()+"://"+url.getEncodedAuthority()).equals(site);
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("window.biteBack ? window.biteBack() : false", result->{
            if(!"true".equals(result)){
                finish();
            }
        });
    }
    @Override protected void onPause(){web.onPause();CookieManager.getInstance().flush();super.onPause();}
    @Override protected void onResume(){super.onResume();web.onResume();}
    @Override protected void onDestroy(){web.destroy();super.onDestroy();}
}
