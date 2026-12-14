package com.atmoshaper.app

import android.annotation.SuppressLint
import android.content.Context
import android.hardware.display.DisplayManager
import android.net.Uri
import android.os.Build
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.State
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.delay
import org.json.JSONObject
import java.io.ByteArrayInputStream
import kotlin.math.abs

internal enum class ClockEffectStatus { Starting, Ready, Failed }

private const val effectOrigin = "https://appassets.androidplatform.net"
private const val effectBase = "$effectOrigin/assets/core/"
private const val effectPage = "${effectBase}clock-effect.html"
private const val effectChannel = "AtmoShaperClockEffect"
private const val signalCometsId = "massage-lab-background-lines"
private const val skybreakId = "massage-lab-aerial-rays"
private const val descentId = "massage-lab-hole"
private const val prismaticBurstId = "massage-lab-prismatic-burst"
private const val constellationsId = "massage-lab-galaxy"
private const val convergenceId = "massage-lab-photon-beam"
private const val firefliesId = "massage-lab-sparkles"
private const val orbitsId = "massage-lab-vortex"

private fun isMeasuredNote8Android9(): Boolean =
    Build.MANUFACTURER.equals("samsung", ignoreCase = true) &&
        Build.MODEL == "SM-N950U1" && Build.VERSION.SDK_INT == Build.VERSION_CODES.P

private fun isMeasuredS22UltraAndroid16(): Boolean =
    Build.MANUFACTURER.equals("samsung", ignoreCase = true) &&
        Build.MODEL == "SM-S908U1" && Build.VERSION.SDK_INT == Build.VERSION_CODES.BAKLAVA

private fun orbitsFullscreenScript(enabled: Boolean) =
    "document.documentElement.toggleAttribute('data-note8-orbits-fullscreen',$enabled);"

/** A packaged effect is a decorative, disposable surface. Its bridge returns
 * readiness only and its web content cannot navigate or intercept Clock input. */
@Composable
internal fun PackagedClockEffect(
    id: String,
    style: ClockBackgroundStyle,
    status: State<ClockEffectStatus>,
    fullscreen: Boolean,
    note8StockKaleidoscope: Boolean,
    note8StockFireflies: Boolean,
    note8TwentyFourHourPacing: Boolean,
    onStatus: (ClockEffectStatus) -> Unit,
) {
    LaunchedEffect(id, style) {
        delay(8_000L)
        // Read this renderer's live state even if Ready has not recomposed yet.
        if (status.value == ClockEffectStatus.Starting) onStatus(ClockEffectStatus.Failed)
    }
    if (status.value == ClockEffectStatus.Failed) return
    key(id, style) {
        AndroidView(
            factory = { context ->
                try {
                    newClockEffectView(context, id, style, onStatus)
                } catch (_: RuntimeException) {
                    // Some systems cannot create a working WebView. Keep the
                    // native backdrop and let its startup timeout report it.
                    View(context)
                }
            },
            modifier = Modifier.fillMaxSize(),
            onRelease = { view ->
                if (view is WebView) {
                    try {
                        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                            WebViewCompat.removeWebMessageListener(view, effectChannel)
                        }
                    } finally {
                        view.destroy()
                    }
                }
            },
            update = { view ->
                if (view is DecorativeClockWebView && (id == signalCometsId || id == skybreakId || id == descentId || id == prismaticBurstId || id == constellationsId || id == convergenceId || id == firefliesId || id == orbitsId)) {
                    val enabled = fullscreen && style.motion && Build.MANUFACTURER.equals("samsung", ignoreCase = true)
                    when (id) {
                        signalCometsId -> view.updateSignalCometsFullscreen(enabled && Build.MODEL == "SM-S908U1")
                        skybreakId -> view.updateSkybreakFullscreen(enabled && Build.MODEL == "SM-N950U1")
                        descentId -> view.updateDescentFullscreen(
                            enabled && Build.MODEL == "SM-N950U1" && Build.VERSION.SDK_INT == Build.VERSION_CODES.P,
                        )
                        prismaticBurstId -> view.updatePrismaticBurstFullscreen(
                            enabled && view.supportsPrismaticBurstAcceleration &&
                                (isMeasuredS22UltraAndroid16() || note8StockKaleidoscope),
                            note8TwentyFourHourPacing,
                        )
                        constellationsId -> view.updateConstellationsFullscreen(
                            enabled && view.supportsConstellationsAcceleration,
                        )
                        convergenceId -> view.updateConvergenceFullscreen(
                            enabled && view.supportsConvergenceAcceleration,
                        )
                        orbitsId -> view.updateNote8OrbitsFullscreen(
                            fullscreen && Build.MANUFACTURER.equals("samsung", ignoreCase = true) &&
                                Build.MODEL == "SM-N950U1" && Build.VERSION.SDK_INT == Build.VERSION_CODES.P,
                        )
                        firefliesId -> {
                            view.updateFirefliesFullRefresh(enabled && view.supportsFirefliesFullRefresh)
                            view.updateFirefliesNote8Stock(
                                enabled && note8StockFireflies && view.supportsFirefliesNote8Stock,
                            )
                        }
                        else -> Unit
                    }
                }
            },
        )
    }
}

private class DecorativeClockWebView(context: Context) : WebView(context) {
    var released = false
        private set
    var signalCometsFullscreen = false
        private set
    var skybreakFullscreen = false
        private set
    var descentFullscreen = false
        private set
    var prismaticBurstFullscreen = false
        private set
    var note8TwentyFourHourPacing = false
        private set
    var constellationsFullscreen = false
        private set
    var convergenceFullscreen = false
        private set

    var note8OrbitsFullscreen = false
        private set

    var firefliesNote8Stock = false
        private set

    var firefliesFullRefresh = false
        private set

    private var firefliesFullRefreshRequested = false
    private var firefliesDisplayManager: DisplayManager? = null
    private val firefliesDisplayListener by lazy {
        object : DisplayManager.DisplayListener {
            override fun onDisplayAdded(displayId: Int) = Unit
            override fun onDisplayChanged(displayId: Int) = refreshFirefliesDisplayEligibility()
            override fun onDisplayRemoved(displayId: Int) = refreshFirefliesDisplayEligibility()
        }
    }

    /** The 62 fps limit was sustained only on this packaged S22 WebView. */
    val supportsFirefliesFullRefresh by lazy {
        isMeasuredS22UltraAndroid16() &&
            WebViewCompat.getCurrentWebViewPackage(context)?.versionName == "158.0.8127.92"
    }

    /** The inline Fireflies painter requires the exact measured installed WebView. */
    val supportsFirefliesNote8Stock by lazy {
        isMeasuredNote8Android9() &&
            WebViewCompat.getCurrentWebViewPackage(context)?.versionName == "119.0.6045.67"
    }

    /** The optional Convergence painter is calibrated to this installed WebView. */
    val supportsConvergenceAcceleration by lazy {
        isMeasuredNote8Android9() &&
            WebViewCompat.getCurrentWebViewPackage(context)?.versionName == "119.0.6045.67"
    }

    /** The Note 8 cube renderer was measured on this exact native WebView package. */
    val supportsPrismaticBurstAcceleration by lazy {
        isMeasuredS22UltraAndroid16() || (isMeasuredNote8Android9() &&
            WebViewCompat.getCurrentWebViewPackage(context)?.versionName == "119.0.6045.67")
    }

    /** The native fullscreen signal is provided only to the two measured WebViews. */
    val supportsConstellationsAcceleration by lazy {
        val expectedWebViewVersion = when {
            isMeasuredS22UltraAndroid16() -> "158.0.8127.92"
            isMeasuredNote8Android9() -> "119.0.6045.67"
            else -> null
        }
        expectedWebViewVersion != null &&
            WebViewCompat.getCurrentWebViewPackage(context)?.versionName == expectedWebViewVersion
    }

    /** Updates only the optional renderer; the authored WebView clock keeps its timeline. */
    fun updateSignalCometsFullscreen(enabled: Boolean) {
        if (released || enabled == signalCometsFullscreen) return
        signalCometsFullscreen = enabled
        if (url == effectPage) {
            evaluateJavascript("window.atmoSetSignalCometsFullscreen?.($enabled)", null)
        }
    }

    /** The measured Note 8 profile uses the authored renderer outside fullscreen. */
    fun updateSkybreakFullscreen(enabled: Boolean) {
        if (released || enabled == skybreakFullscreen) return
        skybreakFullscreen = enabled
        if (url == effectPage) {
            evaluateJavascript("window.atmoSetSkybreakFullscreen?.($enabled)", null)
        }
    }

    /** Pass fullscreen eligibility without recreating Descent's saved Canvas scene. */
    fun updateDescentFullscreen(enabled: Boolean) {
        if (released || enabled == descentFullscreen) return
        descentFullscreen = enabled
        if (url == effectPage) {
            evaluateJavascript("window.atmoSetDescentFullscreen?.($enabled)", null)
        }
    }

    /** Update the installed renderer's fullscreen and pacing flags on the current WebView. */
    fun updatePrismaticBurstFullscreen(enabled: Boolean, useNote8TwentyFourHourPacing: Boolean) {
        val paced = enabled && useNote8TwentyFourHourPacing
        if (released || (enabled == prismaticBurstFullscreen && paced == note8TwentyFourHourPacing)) return
        prismaticBurstFullscreen = enabled
        note8TwentyFourHourPacing = paced
        if (url == effectPage) {
            evaluateJavascript("window.atmoSetPrismaticBurstFullscreen?.($enabled,$paced)", null)
        }
    }

    /** Keep the same canvas and renderer clock across native fullscreen transitions. */
    fun updateConstellationsFullscreen(enabled: Boolean) {
        if (released || enabled == constellationsFullscreen) return
        constellationsFullscreen = enabled
        if (url == effectPage) {
            evaluateJavascript("window.atmoSetConstellationsFullscreen?.($enabled)", null)
        }
    }

    /** Keep the same signed effect mount through native fullscreen transitions. */
    fun updateConvergenceFullscreen(enabled: Boolean) {
        if (released || enabled == convergenceFullscreen) return
        convergenceFullscreen = enabled
        if (url == effectPage) {
            evaluateJavascript("window.atmoSetConvergenceFullscreen?.($enabled)", null)
        }
    }

    /** Full-size edge-to-edge geometry alone cannot distinguish the two native Clock modes. */
    fun updateNote8OrbitsFullscreen(enabled: Boolean) {
        if (released || enabled == note8OrbitsFullscreen) return
        note8OrbitsFullscreen = enabled
        if (url == effectPage) {
            evaluateJavascript(orbitsFullscreenScript(enabled), null)
        }
    }

    /** Keep one signed WebView and restore the authored painter on fullscreen exit. */
    fun updateFirefliesNote8Stock(enabled: Boolean) {
        if (released || enabled == firefliesNote8Stock) return
        firefliesNote8Stock = enabled
        if (url == effectPage) {
            evaluateJavascript("window.atmoSetFirefliesNote8Stock?.($enabled)", null)
        }
    }

    fun updateFirefliesFullRefresh(enabled: Boolean) {
        if (released || enabled == firefliesFullRefreshRequested) return
        firefliesFullRefreshRequested = enabled
        watchFirefliesDisplay()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        watchFirefliesDisplay()
    }

    override fun onDetachedFromWindow() {
        stopWatchingFirefliesDisplay()
        setFirefliesFullRefresh(false)
        super.onDetachedFromWindow()
    }

    /** Observe only this fullscreen effect and retire the cap whenever its attached display leaves 60 Hz. */
    private fun watchFirefliesDisplay() {
        if (released || !firefliesFullRefreshRequested || !isAttachedToWindow ||
            Build.VERSION.SDK_INT != Build.VERSION_CODES.BAKLAVA
        ) {
            stopWatchingFirefliesDisplay()
            setFirefliesFullRefresh(false)
            return
        }
        if (firefliesDisplayManager == null) {
            val manager = context.getSystemService(DisplayManager::class.java) ?: return
            manager.registerDisplayListener(
                context.mainExecutor,
                DisplayManager.EVENT_TYPE_DISPLAY_CHANGED or DisplayManager.EVENT_TYPE_DISPLAY_REFRESH_RATE or
                    DisplayManager.EVENT_TYPE_DISPLAY_REMOVED,
                firefliesDisplayListener,
            )
            firefliesDisplayManager = manager
        }
        refreshFirefliesDisplayEligibility()
    }

    private fun stopWatchingFirefliesDisplay() {
        val manager = firefliesDisplayManager ?: return
        firefliesDisplayManager = null
        manager.unregisterDisplayListener(firefliesDisplayListener)
    }

    private fun refreshFirefliesDisplayEligibility() {
        if (firefliesDisplayManager == null) return
        val current = display
        // The mode's nominal rate and this app's reported render rate can differ.
        val measuredMode = current != null && current.isValid &&
            abs(current.mode.refreshRate - 60f) < 0.01f && abs(current.refreshRate - 60f) < 0.01f
        setFirefliesFullRefresh(measuredMode)
    }

    private fun setFirefliesFullRefresh(enabled: Boolean) {
        if (released || enabled == firefliesFullRefresh) return
        firefliesFullRefresh = enabled
        if (url == effectPage) {
            evaluateJavascript("window.atmoSetFirefliesFullRefresh?.($enabled)", null)
        }
    }

    @SuppressLint("ClickableViewAccessibility") // Clock supplies the complete accessible UI.
    override fun onTouchEvent(event: MotionEvent): Boolean = false

    override fun destroy() {
        released = true
        stopWatchingFirefliesDisplay()
        super.destroy()
    }
}

@SuppressLint("SetJavaScriptEnabled")
private fun newClockEffectView(
    context: Context,
    id: String,
    style: ClockBackgroundStyle,
    onStatus: (ClockEffectStatus) -> Unit,
): WebView {
    val view = DecorativeClockWebView(context).apply {
        // A wrap-content WebView reports a zero layout viewport height to CSS
        // media queries, even when Compose gives it a full-size surface.
        layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        )
    }
    try {
        configureClockEffectView(view, context, id, style, onStatus)
        return view
    } catch (error: RuntimeException) {
        runCatching { view.destroy() }.exceptionOrNull()?.let(error::addSuppressed)
        throw error
    }
}

@SuppressLint("SetJavaScriptEnabled")
private fun configureClockEffectView(
    view: DecorativeClockWebView,
    context: Context,
    id: String,
    style: ClockBackgroundStyle,
    onStatus: (ClockEffectStatus) -> Unit,
) {
    fun report(status: ClockEffectStatus) {
        if (!view.released) onStatus(status)
    }
    view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    view.isFocusable = false
    view.isLongClickable = false
    view.setBackgroundColor(android.graphics.Color.TRANSPARENT)
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
        view.post { report(ClockEffectStatus.Failed) }
        return
    }
    val loader = WebViewAssetLoader.Builder()
        .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
        .build()
    view.settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true
        allowFileAccess = false
        allowContentAccess = false
        blockNetworkLoads = true
    }
    val chunk = Regex("chunks/[a-zA-Z0-9_.~-]+\\.js")
    val textures = setOf("textures/earth-blue-marble.jpg", "textures/earth-topology.png")
    view.webViewClient = object : WebViewClientCompat() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
            val address = request.url.toString()
            val relative = address.removePrefix(effectBase)
            val allowed = if (request.isForMainFrame) address == effectPage else address.startsWith(effectBase) &&
                (relative == "clock-effect.js" || relative == "app.css" || relative in textures || chunk.matches(relative))
            if (allowed && request.method == "GET") {
                loader.shouldInterceptRequest(request.url)?.let { return it }
            }
            return WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), ByteArrayInputStream(byteArrayOf()))
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (url != effectPage || view.url != effectPage) return
            val arguments = listOf(id, style.firstColor, style.secondColor).joinToString(",") { JSONObject.quote(it) }
            val clock = view as? DecorativeClockWebView
            val signalCometsFullscreen = clock?.signalCometsFullscreen == true
            val skybreakFullscreen = clock?.skybreakFullscreen == true
            val descentFullscreen = clock?.descentFullscreen == true
            val prismaticBurstFullscreen = if (id == prismaticBurstId && clock?.supportsPrismaticBurstAcceleration == true) {
                clock.prismaticBurstFullscreen
            } else null
            val constellationsFullscreen = if (id == constellationsId && clock?.supportsConstellationsAcceleration == true) {
                clock.constellationsFullscreen
            } else null
            val convergenceFullscreen = if (id == convergenceId && clock?.supportsConvergenceAcceleration == true) {
                clock.convergenceFullscreen
            } else null
            val firefliesFullRefresh = id == firefliesId && clock?.firefliesFullRefresh == true
            val firefliesNote8Stock = id == firefliesId && clock?.firefliesNote8Stock == true
            val note8TwentyFourHourPacing = prismaticBurstFullscreen == true && clock?.note8TwentyFourHourPacing == true
            val orbitsAdmission = if (id == orbitsId) orbitsFullscreenScript(clock?.note8OrbitsFullscreen == true) else ""
            view.evaluateJavascript(
                "${orbitsAdmission}window.atmoShowClockEffect?.($arguments,${style.motion},$signalCometsFullscreen,$skybreakFullscreen,$descentFullscreen,$prismaticBurstFullscreen,$constellationsFullscreen,$convergenceFullscreen,$firefliesFullRefresh,$firefliesNote8Stock,$note8TwentyFourHourPacing)",
                null,
            )
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            report(ClockEffectStatus.Failed)
            return true
        }
    }
    WebViewCompat.addWebMessageListener(view, effectChannel, setOf(effectOrigin)) { originView, message, source, mainFrame, _ ->
        if (mainFrame && source == Uri.parse(effectOrigin) && originView.url == effectPage) {
            when (message.data) {
                "ready" -> report(ClockEffectStatus.Ready)
                "failed" -> report(ClockEffectStatus.Failed)
            }
        }
    }
    view.loadUrl(effectPage)
}
