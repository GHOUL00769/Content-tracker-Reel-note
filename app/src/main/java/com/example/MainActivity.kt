package com.example

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.viewinterop.AndroidView
import java.io.IOException
import java.nio.charset.StandardCharsets

/**
 * Ultra-lightweight Android host for the offline-first ReelNote PWA.
 * Serves assets/www/ over virtual HTTPS origin (https://reelnote.local/) so
 * IndexedDB, localStorage, and Service Worker operate natively offline.
 */
class MainActivity : ComponentActivity() {

  companion object {
    private const val APP_HOST = "reelnote.local"
    private const val START_URL = "https://$APP_HOST/index.html"
    private const val BG_COLOR_INT = 0xFF0F141C.toInt()
  }

  private var webView: WebView? = null
  private var pendingFileCallback: ValueCallback<Array<Uri>>? = null
  private var pendingExportJson: String? = null

  private val importFileLauncher =
    registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
      val callback = pendingFileCallback
      pendingFileCallback = null
      if (callback != null) {
        if (uri != null) {
          callback.onReceiveValue(arrayOf(uri))
        } else {
          callback.onReceiveValue(null)
        }
      }
    }

  private val exportFileLauncher =
    registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
      val json = pendingExportJson
      pendingExportJson = null
      if (uri != null && json != null) {
        try {
          contentResolver.openOutputStream(uri)?.use { stream ->
            stream.write(json.toByteArray(StandardCharsets.UTF_8))
            stream.flush()
          }
          Toast.makeText(this, "Backup saved", Toast.LENGTH_SHORT).show()
        } catch (e: IOException) {
          Toast.makeText(this, "Could not save backup file", Toast.LENGTH_LONG).show()
        }
      }
    }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(BG_COLOR_INT),
      navigationBarStyle = SystemBarStyle.dark(0xFF121822.toInt())
    )

    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          val wv = webView
          if (wv == null) {
            isEnabled = false
            onBackPressedDispatcher.onBackPressed()
            return
          }
          wv.evaluateJavascript(
            "(window.handleAndroidBack && window.handleAndroidBack()) ? '1' : '0'"
          ) { result ->
            if (result != "\"1\"" && result != "1") {
              if (wv.canGoBack()) {
                wv.goBack()
              } else {
                isEnabled = false
                onBackPressedDispatcher.onBackPressed()
              }
            }
          }
        }
      }
    )

    setContent {
      Box(
        modifier =
          Modifier
            .fillMaxSize()
            .background(Color(0xFF0F141C))
            .windowInsetsPadding(WindowInsets.safeDrawing)
      ) {
        AndroidView(
          modifier = Modifier.fillMaxSize(),
          factory = { context ->
            createConfiguredWebView(context).also { wv ->
              webView = wv
              if (savedInstanceState != null) {
                wv.restoreState(savedInstanceState)
              } else {
                wv.loadUrl(START_URL)
              }
            }
          }
        )
      }

      DisposableEffect(Unit) {
        onDispose {
          pendingFileCallback?.onReceiveValue(null)
          pendingFileCallback = null
          webView?.destroy()
          webView = null
        }
      }
    }
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    webView?.saveState(outState)
  }

  override fun onPause() {
    super.onPause()
    webView?.onPause()
  }

  override fun onResume() {
    super.onResume()
    webView?.onResume()
  }

  @SuppressLint("SetJavaScriptEnabled")
  private fun createConfiguredWebView(context: android.content.Context): WebView {
    return WebView(context).apply {
      layoutParams =
        ViewGroup.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT
        )
      setBackgroundColor(BG_COLOR_INT)
      isVerticalScrollBarEnabled = false
      isHorizontalScrollBarEnabled = false
      overScrollMode = WebView.OVER_SCROLL_NEVER

      settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true
        databaseEnabled = true
        cacheMode = WebSettings.LOAD_DEFAULT
        allowFileAccess = false
        allowContentAccess = false
        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        setSupportMultipleWindows(true)
        javaScriptCanOpenWindowsAutomatically = false
        mediaPlaybackRequiresUserGesture = true
        useWideViewPort = true
        loadWithOverviewMode = true
      }

      addJavascriptInterface(AndroidExportBridge(), "AndroidBridge")

      webViewClient =
        object : WebViewClient() {
          override fun shouldInterceptRequest(
            view: WebView?,
            request: WebResourceRequest?
          ): WebResourceResponse? {
            val uri = request?.url ?: return null
            if (uri.scheme != "https" || uri.host != APP_HOST) {
              return null
            }
            return serveAsset(uri.path ?: "/index.html")
          }

          override fun shouldOverrideUrlLoading(
            view: WebView?,
            request: WebResourceRequest?
          ): Boolean {
            val uri = request?.url ?: return false
            if (uri.scheme == "https" && uri.host == APP_HOST) {
              return false
            }
            openExternalUrl(uri)
            return true
          }
        }

      webChromeClient =
        object : WebChromeClient() {
          override fun onShowFileChooser(
            webView: WebView?,
            filePathCallback: ValueCallback<Array<Uri>>?,
            fileChooserParams: FileChooserParams?
          ): Boolean {
            pendingFileCallback?.onReceiveValue(null)
            pendingFileCallback = filePathCallback
            return try {
              importFileLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
              true
            } catch (e: ActivityNotFoundException) {
              pendingFileCallback = null
              Toast.makeText(
                this@MainActivity,
                "No file picker available on this device",
                Toast.LENGTH_SHORT
              ).show()
              false
            }
          }

          override fun onCreateWindow(
            view: WebView?,
            isDialog: Boolean,
            isUserGesture: Boolean,
            resultMsg: Message?
          ): Boolean {
            val hitResult = view?.hitTestResult
            val urlStr = hitResult?.extra
            if (!urlStr.isNullOrBlank()) {
              openExternalUrl(Uri.parse(urlStr))
            }
            return false
          }
        }
    }
  }

  private fun serveAsset(rawPath: String): WebResourceResponse {
    var relPath = rawPath.trimStart('/')
    if (relPath.isEmpty()) relPath = "index.html"

    // Prevent path traversal outside assets/www
    if (relPath.contains("..") || relPath.contains("\\")) {
      return WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", emptyMap(), null)
    }

    val mimeType =
      when {
        relPath.endsWith(".html") -> "text/html"
        relPath.endsWith(".css") -> "text/css"
        relPath.endsWith(".js") -> "application/javascript"
        relPath.endsWith(".json") -> "application/json"
        relPath.endsWith(".svg") -> "image/svg+xml"
        relPath.endsWith(".png") -> "image/png"
        else -> "application/octet-stream"
      }

    return try {
      val stream = assets.open("www/$relPath")
      WebResourceResponse(
        mimeType,
        "UTF-8",
        200,
        "OK",
        mapOf(
          "Cache-Control" to "no-cache",
          "Service-Worker-Allowed" to "/"
        ),
        stream
      )
    } catch (e: IOException) {
      WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
    }
  }

  private fun openExternalUrl(uri: Uri) {
    val scheme = uri.scheme?.lowercase()
    if (scheme != "http" && scheme != "https") return
    try {
      val intent = Intent(Intent.ACTION_VIEW, uri).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      startActivity(intent)
    } catch (e: ActivityNotFoundException) {
      Toast.makeText(this, "No browser found to open link", Toast.LENGTH_SHORT).show()
    }
  }

  inner class AndroidExportBridge {
    @JavascriptInterface
    fun exportJson(fileName: String, jsonContent: String) {
      val safeName = fileName
        .replace(Regex("[^A-Za-z0-9._-]"), "_")
        .ifBlank { "reelnote-backup.json" }
      runOnUiThread {
        pendingExportJson = jsonContent
        try {
          exportFileLauncher.launch(safeName)
        } catch (e: ActivityNotFoundException) {
          pendingExportJson = null
          Toast.makeText(
            this@MainActivity,
            "No file saver available on this device",
            Toast.LENGTH_SHORT
          ).show()
        }
      }
    }
  }
}
