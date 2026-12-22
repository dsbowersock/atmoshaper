package com.atmoshaper.app

import android.app.ActivityManager
import android.content.ComponentName
import android.content.Intent
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.BySelector
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class HomeJourneyTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val webView = By.pkg(context.packageName).clazz("android.webkit.WebView")
    private val nativeHome = By.pkg(context.packageName).text("Your tools")

    @Before
    fun closeExistingAppTasks() {
        // Hosted emulators can report boot complete before their launcher
        // accepts touch and key events. Start each journey with an awake screen.
        device.wakeUp()
        device.executeShellCommand("wm dismiss-keyguard")
        // Start each journey with an empty app back stack while retaining saved data.
        val activities = checkNotNull(context.getSystemService(ActivityManager::class.java))
        activities.appTasks.forEach { it.finishAndRemoveTask() }
        returnToLauncher()
    }

    @Test
    fun launcherOpensEachNativeCategoryAndReturnsHome() {
        launchFromAppIcon()
        assertNativeHome()
        val categories = listOf("Music", "Clock & timer", "Wellness", "My Calendar", "Study & play", "Practice tools")
        for ((index, category) in categories.withIndex()) {
            scrollToText(category).click()
            assertFalse(device.hasObject(webView))
            if (category == "Clock & timer") {
                waitForText("Close Clock").click()
            } else {
                waitForText(when (category) {
                    "Music" -> "Downloads"
                    "Wellness" -> "Open breathing guide"
                    else -> "Coming to the native app"
                })
                waitForText(category)
                if (index % 2 == 0) device.pressBack() else waitForText("Back to Home").click()
            }
            assertTrue(device.wait(Until.gone(By.text("Back to Home")), 10_000))
            waitForText(category)
        }
    }

    @Test
    fun legacyLinkAllowsLauncherEntryAndBackFromPreviousTools() {
        startInstalledActivity(
            "am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE " +
                "-d atmoshaper://tool?path=%2F -p ${context.packageName}",
            webView,
            "Expected the legacy link to open the packaged tools",
        )
        returnToLauncher()

        launchFromAppIcon()
        assertNativeHome()
        scrollToText("Music").click()
        waitForText("Downloads")
        scrollToText("Open previous tools").click()
        assertTrue("Expected previous tools to reopen the existing WebView", device.wait(Until.hasObject(webView), 10_000))

        device.pressBack()
        // The WebView can disappear before the resumed native window has an
        // accessibility root. Wait for the retained native control as well.
        val previousTools = By.pkg(context.packageName).text("Open previous tools")
        assertTrue("Expected Back to resume the native panel", device.wait(Until.hasObject(previousTools), 10_000))
        assertTrue("Expected Back to close previous tools", device.wait(Until.gone(webView), 10_000))
        // The native Music panel retains its scroll position across this round trip.
        scrollToText("Downloads", Direction.UP)
        device.pressBack()
        assertNativeHome()
    }

    private fun launchFromAppIcon() {
        val component = checkNotNull(context.packageManager.getLaunchIntentForPackage(context.packageName)?.component)
        // The platform launcher starts the resolved component with both task flags.
        val flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED
        startInstalledActivity(
            "am start -W -f 0x${flags.toString(16)} -a android.intent.action.MAIN " +
                "-c android.intent.category.LAUNCHER -n ${component.flattenToShortString()}",
            nativeHome,
            "Expected the app icon to open native Home",
        )
    }

    private fun returnToLauncher() {
        // Query HOME through the shell so instrumentation package visibility cannot hide the actual launcher.
        val homeComponents = device.executeShellCommand(
            "cmd package query-activities --components --user current " +
                "-a android.intent.action.MAIN -c android.intent.category.HOME",
        )
        val launchers = homeComponents.lineSequence()
            .mapNotNull { ComponentName.unflattenFromString(it.trim())?.packageName }
            .toSet()
        check(launchers.isNotEmpty()) { "No HOME handlers resolved: $homeComponents" }

        device.pressHome()
        val deadline = SystemClock.elapsedRealtime() + 15_000
        while (device.currentPackageName !in launchers && SystemClock.elapsedRealtime() < deadline) {
            SystemClock.sleep(100)
        }
        if (device.currentPackageName !in launchers) failDestination("Expected a HOME handler from $launchers")
        device.waitForIdle()
    }

    private fun startInstalledActivity(command: String, destination: BySelector, description: String) {
        val launch = device.executeShellCommand(command)
        assertFalse(launch, launch.lineSequence().any { it.startsWith("Error") })
        waitForDestination(destination, description, launch)
    }

    private fun waitForDestination(destination: BySelector, description: String, launch: String) {
        if (!device.wait(Until.hasObject(destination), 15_000)) failDestination(description, launch)
    }

    private fun failDestination(description: String, launch: String? = null): Nothing {
        // Capture the window state after the timeout. It may change immediately after am start.
        val foreground = device.currentPackageName
        val resumed = readDiagnostic("dumpsys activity activities", "ResumedActivity")
        val focused = readDiagnostic("dumpsys window displays", "mCurrentFocus", "mFocusedApp")
        val keyguard = readDiagnostic("dumpsys window policy", "keyguard")
        val crashes = readDiagnostic("logcat -d -b crash -t 30")
        throw AssertionError(buildString {
            appendLine(description)
            appendLine("Foreground package after waiting: $foreground")
            launch?.let { appendLine("Launch output: $it") }
            appendLine("Resumed activity: $resumed")
            appendLine("Focused window: $focused")
            appendLine("Keyguard: $keyguard")
            appendLine("Recent crash log: $crashes")
        })
    }

    private fun readDiagnostic(command: String, vararg markers: String): String = runCatching {
        device.executeShellCommand(command).lineSequence()
            .filter { line -> line.isNotBlank() && (markers.isEmpty() || markers.any { line.contains(it, ignoreCase = true) }) }
            .take(30)
            .joinToString("\n") { it.trim() }
            .ifEmpty { "(none)" }
    }.getOrElse { "(unavailable: ${it.message})" }

    private fun assertNativeHome() {
        assertTrue("Expected Compose Home without a WebView", device.wait(Until.gone(webView), 10_000))
        waitForText("Your tools")
        assertTrue("Expected an accessible public wordmark", device.wait(Until.hasObject(By.desc("AtmoShaper")), 10_000))
    }

    /** Find a control from the current scroll position, including after returning from another activity. */
    private fun scrollToText(label: String, direction: Direction = Direction.DOWN): UiObject2 {
        val selector = By.pkg(context.packageName).text(label)
        val scrollablePanel = By.pkg(context.packageName).scrollable(true)
        repeat(6) {
            device.findObject(selector)?.let { return it }
            val container = checkNotNull(device.wait(Until.findObject(scrollablePanel), 10_000)) {
                "Expected a scrollable app panel"
            }
            // The target may have appeared while waiting for the window.
            device.findObject(selector)?.let { return it }
            container.scroll(direction, 0.65f)
        }
        return checkNotNull(device.wait(Until.findObject(selector), 10_000)) {
            "Expected the installed app to show '$label'"
        }
    }

    private fun waitForText(label: String): UiObject2 =
        checkNotNull(device.wait(Until.findObject(By.text(label)), 10_000)) { "Expected the installed app to show '$label'" }
}
