package com.daylo.app

import android.content.Intent
import android.content.res.Configuration
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : TauriActivity() {
  // What the system bars cover of the page, in CSS pixels (dp, which is what a CSS pixel is
  // in a WebView at device width): top, bottom, left, right. Written on the UI thread, read
  // on the JavaBridge thread, so the array is replaced, never changed in place.
  @Volatile private var covered = floatArrayOf(0f, 0f, 0f, 0f)

  // The page, for the text size and the screen size. Set and read on the UI thread only.
  private var page: WebView? = null

  // The screen density the page was last laid out for.
  private var densityDpi = 0

  // The system's text size, and whether the page applies it itself (TextSize below). Read
  // on the JavaBridge thread, so both are volatile.
  @Volatile private var fontScale = 1f
  @Volatile private var pageSizesText = false

  override fun onCreate(savedInstanceState: Bundle?) {
    // Before super.onCreate, which makes the WebView and starts loading the page: the page
    // asks for the text size from the JavaBridge thread, and could ask before the line after.
    fontScale = resources.configuration.fontScale
    super.onCreate(savedInstanceState)
    densityDpi = resources.configuration.densityDpi

    // Dark icons on light status bar background (like Instagram)
    val controller = WindowInsetsControllerCompat(window, window.decorView)
    controller.isAppearanceLightStatusBars = true
  }

  // The intent the activity is asked for is the latest one, not the first (#357). Daylo is
  // singleTask, so a tap on the reminder, or on Daylo's icon, while its task is in the
  // recent apps comes here and not to onCreate. When Android had ended the process in the
  // background, it first makes the activity again with the intent the task started with,
  // and then hands the new one here: getIntent kept the old one, and the page, which asks
  // for it as it loads (launch_notification_id in android.rs), read that. A tap on the
  // reminder after a launch from the icon did not open today, and a launch from the icon
  // after Daylo had been started by a tap opened today's sheet by itself.
  //
  // Set before super, which passes the intent on to the plugins, so nothing they do reads
  // the old one. A tap with Daylo in memory reaches the page through the notification
  // plugin's event as before; launch_notification answers once a process, so this changes
  // nothing for it.
  override fun onNewIntent(intent: Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
  }

  // Called before the first page is loaded, so the bridge is there for the page's first
  // script.
  //
  // From Android 15 the app is drawn edge to edge (targetSdk 36), so the status bar and the
  // navigation bar lie on top of the WebView. An older WebView does not pass them to the
  // page: env(safe-area-inset-*) is 0 there, and with three buttons the 48 dp bar covered
  // the day sheet's Done (#198). Measured on Android 15's own WebView 124. So the sizes are
  // read here and handed to the page, which takes the larger of these and env(); a WebView
  // that does report them gets the same number from both and nothing is counted twice.
  //
  // On the WebView and not on the window: what reaches the WebView is only what lies over
  // it. Below Android 15 the window is not edge to edge, the bars sit beside the page and
  // nothing reaches here; read from the window instead, they would be added as empty space
  // on every phone that is not on Android 15. The same holds for split screen, where only
  // the bar that touches Daylo's half lies over it. In landscape with three buttons the bar
  // is on a side, which is why left and right are passed too.
  //
  // The insets are passed on untouched, which is how a newer WebView still fills env().
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    page = webView
    webView.addJavascriptInterface(SystemBars(), "DayloSystemBars")
    webView.addJavascriptInterface(TextSize(), "DayloTextZoom")
    ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
      val density = resources.displayMetrics.density
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
      val next = floatArrayOf(
        bars.top / density,
        bars.bottom / density,
        bars.left / density,
        bars.right / density,
      )
      // Insets are applied again for many reasons that change nothing here, the keyboard
      // among them. Only a real change is announced; the page reads the numbers again when
      // it hears it.
      if (!next.contentEquals(covered)) {
        covered = next
        view.post {
          (view as WebView).evaluateJavascript(
            "window.dispatchEvent(new Event('daylo-insets'))",
            null,
          )
        }
      }
      ViewCompat.onApplyWindowInsets(view, insets)
    }
    ViewCompat.requestApplyInsets(webView)
  }

  // fontScale is in the manifest's configChanges, so the activity is not recreated when the
  // text size changes in Android's settings (recreating it closes Daylo). A page that
  // applies the text size itself (TextSize below) is told, and reads it again. Otherwise
  // the WebView's text zoom is set: the WebView takes the text size from the system only
  // when it is created, so without this the page would keep the old size until Daylo was
  // opened again. This is the same number the WebView would have started with, so nothing
  // is counted twice.
  //
  // density is in configChanges for the same reason. The WebView takes the new density, so
  // everything is drawn larger or smaller, but it lays the page out again only when its own
  // size changes, which a new density does not do: on the smoke test's emulator the page
  // kept the old width in CSS pixels and was cut off at the right until Daylo was opened
  // again. So its width is changed by a pixel and given back, which has it lay the page
  // out for the new size. The width and not the height: a change of height alone is read
  // as the keyboard or a toolbar coming and going, and on the emulator it brought the width
  // back but left the page's height at the old one, so the day sheet, which sits at the
  // foot of the page, opened below the screen. The bars are measured again too: what they
  // cover is kept in dp, divided by the density, and Android need not apply the insets again
  // when the density changes, which would leave the page's margins at the old measure.
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    val scaleChanged = newConfig.fontScale != fontScale
    fontScale = newConfig.fontScale
    page?.let {
      if (pageSizesText) {
        if (scaleChanged) {
          it.evaluateJavascript("window.dispatchEvent(new Event('daylo-text-zoom'))", null)
        }
      } else {
        val zoom = Math.round(fontScale * 100)
        if (it.settings.textZoom != zoom) it.settings.textZoom = zoom
      }
    }
    if (newConfig.densityDpi != densityDpi) {
      densityDpi = newConfig.densityDpi
      page?.let { view ->
        view.post {
          view.layout(view.left, view.top, view.right - 1, view.bottom)
          view.requestLayout()
          ViewCompat.requestApplyInsets(view)
        }
      }
    }
  }

  // The WebView applies the text size as a text zoom, which enlarges every computed font
  // size and leaves em at the size before it: on WebView 113 and 124 with text at 200%,
  // text computed to 32px where 16px was declared and a box 1em wide measured 16px, and a
  // container query in em was read at the old size. What Daylo sizes in em to make room for
  // large text (the day's circle, the month's title, the statistics) did not move. So the
  // page asks for the zoom, sets it on itself and multiplies its own font sizes by it
  // (src/lib/textSize.ts, scripts/text-zoom-css.js), and the WebView's goes to 100%.
  //
  // Asked for by the page and not set here when the WebView is made: a page that never asks,
  // one that failed to load, keeps the WebView's zoom and stays readable.
  inner class TextSize {
    @JavascriptInterface fun takeOver(): Float {
      pageSizesText = true
      runOnUiThread { page?.let { if (it.settings.textZoom != 100) it.settings.textZoom = 100 } }
      return fontScale
    }

    @JavascriptInterface fun scale(): Float = fontScale
  }

  /** Four numbers and nothing else: nothing on this object takes an argument or acts. */
  inner class SystemBars {
    @JavascriptInterface fun statusTop(): Float = covered[0]
    @JavascriptInterface fun navigationBottom(): Float = covered[1]
    @JavascriptInterface fun navigationLeft(): Float = covered[2]
    @JavascriptInterface fun navigationRight(): Float = covered[3]
  }
}
