package com.atmoshaper.app

import android.net.Uri
import android.util.Log
import java.io.InputStream
import java.net.HttpURLConnection
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit

/** Station fetches carry a service-document revision only inside the local
 * interceptor. Canonical media URLs, upstream requests and stored data never
 * include that marker. No other query parameter is accepted. */
internal data class NativeStationMediaRequest(val uri: Uri, val revision: Int) {
    companion object {
        private val marker = Regex("atmoStationRequest=([1-9][0-9]{0,9})")

        fun isStationPath(uri: Uri): Boolean =
            uri.encodedPath?.let { it.startsWith("/atmosphere/generative-fm/") ||
                it.startsWith("/atmosphere/observable-streams-vsco-adaptation/") } == true

        fun parse(uri: Uri): NativeStationMediaRequest? {
            if (!isStationPath(uri)) return null
            val revision = marker.matchEntire(uri.encodedQuery ?: "")?.groupValues?.get(1)?.toIntOrNull() ?: return null
            val canonical = uri.buildUpon().clearQuery().build()
            return if (MainActivity.isMedia(canonical)) NativeStationMediaRequest(canonical, revision) else null
        }
    }
}

/** Bound physical station HTTP reads independently of WebView cancellation.
 * A canceled setup/read holds its permit until connection failure or stream
 * closure. Disconnect on worker threads so cancellation never blocks Compose
 * or Android's focus owner. */
internal class NativeStationMediaRequests {
    private class Request {
        var valid = true
        val connections = mutableMapOf<HttpURLConnection, InputStream?>()
    }

    private val lock = Any()
    private val requests = mutableMapOf<Int, Request>()
    fun open(revision: Int) {
        synchronized(lock) { requests[revision] = Request() }
    }

    fun owner(revision: Int): MainActivity.MediaConnectionOwner? {
        val request = synchronized(lock) { requests[revision] } ?: return null
        return object : MainActivity.MediaConnectionOwner {
            override fun register(connection: HttpURLConnection): Boolean {
                while (synchronized(lock) { request.valid }) {
                    try {
                        if (!permits.tryAcquire(100, TimeUnit.MILLISECONDS)) continue
                    } catch (_: InterruptedException) {
                        Thread.currentThread().interrupt()
                        return false
                    }
                    synchronized(lock) {
                        if (request.valid) {
                            request.connections[connection] = null
                            return true
                        }
                    }
                    permits.release()
                    return false
                }
                return false
            }

            override fun isCurrent(connection: HttpURLConnection): Boolean = synchronized(lock) {
                request.valid && request.connections.containsKey(connection)
            }

            override fun opened(connection: HttpURLConnection, stream: InputStream): Boolean = synchronized(lock) {
                if (!request.valid || !request.connections.containsKey(connection)) return@synchronized false
                request.connections[connection] = stream
                true
            }

            override fun released(connection: HttpURLConnection) {
                val admitted = synchronized(lock) {
                    if (!request.connections.containsKey(connection)) false
                    else {
                        request.connections.remove(connection)
                        true
                    }
                }
                if (admitted) permits.release()
            }
        }
    }

    fun cancel(revision: Int) {
        val retiring = synchronized(lock) {
            val request = requests.remove(revision) ?: return
            request.valid = false
            request.connections.toMap()
        }
        if (BuildConfig.DEBUG && retiring.isNotEmpty()) {
            val setup = retiring.values.count { it == null }
            Log.d("AtmoNativeStationReads", "Canceled station request $revision: setup=$setup body=${retiring.size - setup}")
        }
        for ((connection, stream) in retiring) {
            disconnects.execute {
                val disconnected = runCatching { connection.disconnect() }.isSuccess
                val bodyClosed = stream?.let { runCatching { it.close() }.isSuccess }
                if (BuildConfig.DEBUG) {
                    Log.d("AtmoNativeStationReads", "Station request $revision disconnectReturned=$disconnected bodyCloseReturned=$bodyClosed")
                }
            }
        }
    }

    fun cancelAll() {
        val revisions = synchronized(lock) { requests.keys.toList() }
        revisions.forEach(::cancel)
    }

    fun close() = cancelAll()

    // Outgoing WebViews may still have blocked Java reads after Stop. Admission
    // and disconnect workers therefore belong to the process, while request
    // ownership remains confined to the exact service document.
    private companion object {
        val permits = Semaphore(2, true)
        val disconnects = Executors.newFixedThreadPool(2)
    }
}
