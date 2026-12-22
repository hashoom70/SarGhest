package dev.margani.ghest;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Turns the report's HTML into a PDF through Android's print dialog ("Save as PDF"). */
@CapacitorPlugin(name = "Printer")
public class PrinterPlugin extends Plugin {

    private WebView page; // kept alive until the print dialog has read it

    @PluginMethod
    public void print(PluginCall call) {
        final String html = call.getString("html");
        final String name = call.getString("name", "report");
        if (html == null) {
            call.reject("html is required");
            return;
        }
        getActivity().runOnUiThread(() -> {
            final WebView view = new WebView(getActivity());
            page = view;
            view.setWebViewClient(new WebViewClient() {
                private boolean started;

                @Override
                public void onPageFinished(WebView v, String url) {
                    if (started) return;
                    started = true;
                    PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                    manager.print(name, v.createPrintDocumentAdapter(name), new PrintAttributes.Builder().build());
                    call.resolve();
                }
            });
            view.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
        });
    }
}
