package com.atmoshaper.app

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import androidx.annotation.StringRes
import androidx.core.content.ContextCompat
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow

internal enum class NativeAudioStatus(@get:StringRes val label: Int) {
    Idle(R.string.native_audio_idle),
    Loading(R.string.native_audio_loading),
    Playing(R.string.native_audio_playing),
    Paused(R.string.native_audio_paused),
    Interrupted(R.string.native_audio_interrupted),
    Failed(R.string.native_audio_failed),
}

internal data class NativeStationPlayback(val id: String, val status: NativeAudioStatus, val title: String? = null)
internal data class NativeStationPending(
    val id: String,
    val savedOnly: Boolean,
    val revision: Int,
    val progress: Int? = null,
    val failed: Boolean = false,
    val transitioning: Boolean = false,
    val cancelRequested: Boolean = false,
) {
    fun matchesRequest(stationId: String?, requestRevision: Int): Boolean =
        id == stationId && revision == requestRevision

    /** Preparation can be canceled until the service authorizes the fade.
     * The graph may already be audible while its commit reply is in flight. */
    fun matchesCancel(stationId: String?, requestRevision: Int): Boolean =
        !transitioning && matchesRequest(stationId, requestRevision)

    /** A saved row's station-wide Stop applies only to its authorized transition. */
    fun matchesTransitionStop(stationId: String?, requestRevision: Int): Boolean =
        transitioning && matchesRequest(stationId, requestRevision)

    /** A queued Retry can only act on the exact failed selection it displayed. */
    fun matchesFailedRetry(stationId: String?, requestRevision: Int): Boolean =
        failed && matchesRequest(stationId, requestRevision)
}

internal data class NativeStationSelection(val id: String, val savedOnly: Boolean)

/** A Play for either the incumbent or the authorized replacement can race
 * with its queued acknowledgment. Preserve that newest intent until the
 * document confirms which station actually owns playback. */
internal class NativeStationReselection {
    private var deferred: NativeStationSelection? = null

    fun defer(selection: NativeStationSelection, activeId: String?, authorizedId: String?): Boolean {
        deferred = selection.takeIf { authorizedId != null && (it.id == activeId || it.id == authorizedId) }
        return deferred != null
    }

    fun resolve(actual: NativeStationSelection?): NativeStationSelection? {
        val selection = deferred
        deferred = null
        return selection?.takeIf { it != actual }
    }

    val hasDeferred get() = deferred != null

    fun clear() { deferred = null }
}

/** Main-thread publication and transport commands for Compose. The foreground
 * service alone owns the media session, focus request and audible graph. */
internal object NativeAudio {
    const val STATION = "generative-fm-aisatsana"
    const val PLAY = "com.atmoshaper.app.nativeaudio.PLAY"
    const val RESUME = "com.atmoshaper.app.nativeaudio.RESUME"
    const val PAUSE = "com.atmoshaper.app.nativeaudio.PAUSE"
    const val STOP = "com.atmoshaper.app.nativeaudio.STOP"
    const val CANCEL_STATION = "com.atmoshaper.app.nativeaudio.CANCEL_STATION"
    const val STOP_STATION = "com.atmoshaper.app.nativeaudio.STOP_STATION"
    const val PLAY_LAYER = "com.atmoshaper.app.nativeaudio.PLAY_LAYER"
    const val STOP_LAYER = "com.atmoshaper.app.nativeaudio.STOP_LAYER"
    const val VOLUME_LAYER = "com.atmoshaper.app.nativeaudio.VOLUME_LAYER"
    const val EXTRA_SOUND = "sound"
    const val EXTRA_VOLUME = "volume"
    const val EXTRA_STATION = "stationId"
    const val EXTRA_REQUEST = "requestRevision"
    private const val EXTRA_SAVED_ONLY = "savedOnly"

    fun savedOnly(intent: Intent): Boolean = intent.getBooleanExtra(EXTRA_SAVED_ONLY, false)

    private val mutableStatus = MutableStateFlow(NativeAudioStatus.Idle)
    val status = mutableStatus.asStateFlow()
    private val mutableStation = MutableStateFlow(NativeStationPlayback(STATION, NativeAudioStatus.Idle))
    val station = mutableStation.asStateFlow()
    private val mutablePending = MutableStateFlow<NativeStationPending?>(null)
    val pending = mutablePending.asStateFlow()
    private val mutableLayers = MutableStateFlow<Map<NativeMixSound, NativeMixLayer>>(emptyMap())
    val layers = mutableLayers.asStateFlow()
    private val mutableSavedPlayFailures = MutableSharedFlow<String>(extraBufferCapacity = 1)
    val savedPlayFailures = mutableSavedPlayFailures.asSharedFlow()

    // Failed pending state can survive foreground service destruction. Keep
    // requests distinct across service instances while this process owns the UI.
    private var nextRequest = 0
    fun allocateRequestRevision(): Int = ++nextRequest

    fun publish(value: NativeAudioStatus) { mutableStatus.value = value }
    fun publishStation(id: String, value: NativeAudioStatus, title: String? = null) { mutableStation.value = NativeStationPlayback(id, value, title) }
    fun publishPending(value: NativeStationPending?) { mutablePending.value = value }
    fun publishLayers(value: Map<NativeMixSound, NativeMixLayer>) { mutableLayers.value = value }
    fun reportSavedPlayFailure(id: String) { mutableSavedPlayFailures.tryEmit(id) }

    /** Serialize the service's transition authorization and the UI's accepted
     * cancellation on the main thread, before either crosses an IPC boundary. */
    fun beginStationTransition(stationId: String, requestRevision: Int): Boolean {
        val request = pending.value ?: return false
        if (!request.matchesCancel(stationId, requestRevision) || request.failed || request.cancelRequested) return false
        publishPending(request.copy(transitioning = true))
        return true
    }

    /** A committed graph supersedes any pending row for that exact revision.
     * A newer selection or failure belongs to its own request. */
    fun completeStationTransition(stationId: String, requestRevision: Int) {
        if (pending.value?.matchesRequest(stationId, requestRevision) == true) publishPending(null)
    }

    fun send(context: Context, command: String, stationId: String? = null, savedOnly: Boolean = false, requestRevision: Int? = null) {
        // A stale Retry must not reach the foreground-start failure handler
        // with its old station identity. The service checks again on delivery.
        if (command == PLAY && requestRevision != null &&
            pending.value?.matchesFailedRetry(stationId, requestRevision) != true) return
        // A Switching row may still be visible after its commit acknowledgment
        // clears pending. Let the service validate the now-active revision.
        if (command == STOP_STATION && requestRevision != null &&
            pending.value?.matchesTransitionStop(stationId, requestRevision) == false) return
        if (command == CANCEL_STATION) {
            val request = pending.value ?: return
            if (!request.matchesCancel(stationId, requestRevision ?: -1) || request.cancelRequested) return
            // Reserve this revision at the accepted click. Android may deliver
            // station-ready before it delivers the queued service command.
            publishPending(request.copy(cancelRequested = true))
        }
        val intent = Intent(context, NativeAudioService::class.java).setAction(command)
        if (stationId != null) intent.putExtra(EXTRA_STATION, stationId)
        if (requestRevision != null) intent.putExtra(EXTRA_REQUEST, requestRevision)
        var dispatched = false
        try {
            dispatched = send(context, intent.putExtra(EXTRA_SAVED_ONLY, savedOnly))
        } finally {
            if (command == CANCEL_STATION && !dispatched) {
                pending.value?.takeIf { it.matchesCancel(stationId, requestRevision ?: -1) && it.cancelRequested }?.let {
                    publishPending(it.copy(cancelRequested = false))
                }
            }
        }
    }

    fun sendLayer(context: Context, command: String, sound: NativeMixSound, volume: Float = 0.5f, savedOnly: Boolean = false) {
        send(context, Intent(context, NativeAudioService::class.java).setAction(command)
            .putExtra(EXTRA_SOUND, sound.id).putExtra(EXTRA_VOLUME, volume).putExtra(EXTRA_SAVED_ONLY, savedOnly))
    }

    private fun send(context: Context, intent: Intent): Boolean {
        try {
            if (intent.action == PLAY || intent.action == PLAY_LAYER) {
                ContextCompat.startForegroundService(context, intent)
                return true
            }
            return context.startService(intent) != null
        } catch (_: IllegalStateException) {
            // Android can reject a command while the existing service owns audio.
            // Report that command without changing the transport used by Pause/Stop.
            if (status.value != NativeAudioStatus.Idle && status.value != NativeAudioStatus.Failed) {
                Toast.makeText(context, R.string.native_audio_command_failed, Toast.LENGTH_SHORT).show()
            } else if (intent.action == PLAY || intent.action == PLAY_LAYER) {
                publish(NativeAudioStatus.Failed)
                if (intent.action == PLAY) {
                    publishStation(intent.getStringExtra(EXTRA_STATION) ?: station.value.id, NativeAudioStatus.Failed)
                } else {
                    val sound = NativeMixSound.entries.find { it.id == intent.getStringExtra(EXTRA_SOUND) }
                    if (sound != null) {
                        publishLayers(layers.value + (sound to NativeMixLayer(0, phase = NativeMixPhase.Failed)))
                    }
                }
            }
            return false
        }
    }
}

/** A started media playback service survives both Activity recreation and task
 * removal. It is never sticky after process death or Android Force stop. */
class NativeAudioService : Service() {
    private data class StationRequest(val revision: Int, val station: NativeStation, val savedOnly: Boolean) {
        val selection get() = NativeStationSelection(station.id, savedOnly)
    }

    private val mainThread = Handler(Looper.getMainLooper())
    private lateinit var audio: AudioManager
    private lateinit var focus: AudioFocusRequest
    private lateinit var session: MediaSession
    private var ownsFocusRequest = false
    private var foreground = false
    private var resumeOnFocusGain = false
    private var resumePending = false
    private var transportRevision = 0
    private var engine: NativeAudioEngine? = null
    private var engineReady = false
    private var token = 0
    private var stationRequest: StationRequest? = null
    private var stationDispatched = false
    private var stationPrepared = false
    private var authorizedCommit: StationRequest? = null
    private val reselection = NativeStationReselection()
    private var activeStation: StationRequest? = null
    private var closingEngine: NativeAudioEngine? = null
    private val stationActive get() = activeStation != null
    private val ownsStationWork get() = stationActive || stationRequest != null || authorizedCommit != null || reselection.hasDeferred
    // Use sequential gain ramps on low-RAM devices or when Android currently
    // reports low memory. At most one candidate may prepare in either mode.
    private val sequentialHandoff: Boolean
        get() {
            val manager = getSystemService(ActivityManager::class.java)
            val memory = ActivityManager.MemoryInfo().also(manager::getMemoryInfo)
            // The preparation baseline saw >200 MiB decoded working sets
            // and renderer pressure in the synthetic 2.5 GiB guest. Treat
            // smaller devices or little headroom above Android's threshold
            // as constrained for active scheduler overlap.
            return manager.isLowRamDevice || memory.lowMemory || memory.totalMem < 3L * 1024 * 1024 * 1024 ||
                memory.availMem - memory.threshold < 256L * 1024 * 1024
        }
    private val noisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY && ownsFocusRequest) {
                interruptPlayback(transient = false)
            }
        }
    }
    private val dispatchedLayers = mutableSetOf<Int>()
    private val notifications get() = getSystemService(NotificationManager::class.java)
    private val status get() = NativeAudio.status.value
    private val layers get() = NativeAudio.layers.value
    private val title get() = (activeStation ?: stationRequest)?.station?.title ?: getString(R.string.native_audio_mix_title)

    override fun onCreate() {
        super.onCreate()
        audio = getSystemService(AudioManager::class.java)
        focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build(),
            )
            .setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener(::focusChanged, mainThread)
            .build()
        ContextCompat.registerReceiver(this, noisyReceiver, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
            ContextCompat.RECEIVER_NOT_EXPORTED)
        notifications.createNotificationChannel(
            NotificationChannel(CHANNEL, getString(R.string.native_audio_channel), NotificationManager.IMPORTANCE_LOW),
        )
        session = MediaSession(this, "AtmoShaper audio").apply {
            setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, title).build())
            setSessionActivity(openHome())
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = resume()
                override fun onPause() = pause(NativeAudioStatus.Paused)
                override fun onStop() = finish(NativeAudioStatus.Idle)
                override fun onCustomAction(action: String, extras: android.os.Bundle?) {
                    if (action == NativeAudio.STOP) finish(NativeAudioStatus.Idle)
                }
            }, mainThread)
        }
    }

    override fun onBind(intent: Intent?) = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            NativeAudio.PLAY -> {
                val id = intent.getStringExtra(NativeAudio.EXTRA_STATION)
                if (!intent.hasExtra(NativeAudio.EXTRA_REQUEST)) {
                    play(id, NativeAudio.savedOnly(intent))
                } else {
                    val pending = NativeAudio.pending.value
                    if (pending?.matchesFailedRetry(id, intent.getIntExtra(NativeAudio.EXTRA_REQUEST, -1)) == true) {
                        play(pending.id, pending.savedOnly)
                    } else if (!foreground && engine == null) {
                        // A stale foreground-start command can reach a newly
                        // created idle service. Do not leave it running.
                        stopSelf(startId)
                    }
                }
            }
            NativeAudio.RESUME -> resume()
            NativeAudio.PAUSE -> pause(NativeAudioStatus.Paused)
            NativeAudio.STOP -> finish(NativeAudioStatus.Idle)
            NativeAudio.STOP_STATION -> {
                if (!intent.hasExtra(NativeAudio.EXTRA_REQUEST) ||
                    canStopTransition(intent.getStringExtra(NativeAudio.EXTRA_STATION),
                        intent.getIntExtra(NativeAudio.EXTRA_REQUEST, -1))) {
                    stopStation()
                } else if (!foreground && engine == null && closingEngine == null && !ownsStationWork &&
                    layers.values.none { it.phase in ACTIVE_LAYER_PHASES }) {
                    // The stale row may have started an otherwise idle service.
                    stopSelf(startId)
                }
            }
            NativeAudio.CANCEL_STATION -> {
                val pending = NativeAudio.pending.value
                if (pending?.matchesCancel(intent.getStringExtra(NativeAudio.EXTRA_STATION),
                        intent.getIntExtra(NativeAudio.EXTRA_REQUEST, -1)) == true) {
                    cancelPending()
                    settleStatus()
                }
            }
            NativeAudio.PLAY_LAYER, NativeAudio.STOP_LAYER, NativeAudio.VOLUME_LAYER -> {
                val sound = NativeMixSound.entries.find { it.id == intent.getStringExtra(NativeAudio.EXTRA_SOUND) }
                if (sound != null) when (intent.action) {
                    NativeAudio.PLAY_LAYER -> playLayer(sound, NativeAudio.savedOnly(intent))
                    NativeAudio.STOP_LAYER -> stopLayer(sound)
                    NativeAudio.VOLUME_LAYER -> setLayerVolume(sound, intent.getFloatExtra(NativeAudio.EXTRA_VOLUME, 0.5f))
                }
                if (!foreground && engine == null) stopSelf()
            }
            else -> finish(NativeAudioStatus.Idle)
        }
        return START_NOT_STICKY
    }

    private fun play(stationId: String?, savedOnly: Boolean) {
        if (status == NativeAudioStatus.Interrupted) return
        val id = stationId ?: NativeAudio.station.value.id
        val selection = NativeStationSelection(id, savedOnly)
        if (stationRequest?.selection == selection) {
            // This exact preparation is already the newest selection.
            reselection.clear()
            return
        }
        val selectionDeferred = reselection.defer(
            selection, activeStation?.station?.id, authorizedCommit?.station?.id,
        )
        if (selectionDeferred) {
            cancelPending()
            settleStatus()
            return
        }
        if (activeStation?.selection == selection) {
            cancelPending()
            if (status == NativeAudioStatus.Paused) resume() else settleStatus()
            return
        }
        val choice = runCatching { NativeStationCatalog.read(this).find { it.id == id && it.playable } }.getOrNull()
        if (choice == null) {
            if (!foreground) {
                NativeAudio.publishStation(id, NativeAudioStatus.Failed)
                finish(NativeAudioStatus.Failed)
            }
            return
        }
        cancelPending()
        val request = NativeAudio.allocateRequestRevision()
        stationRequest = StationRequest(request, choice, savedOnly)
        NativeAudio.publishPending(NativeStationPending(id, savedOnly, request))
        if (!stationActive) publishStation(NativeAudioStatus.Loading)
        mainThread.postDelayed({
            if (stationRequest?.revision == request && !stationPrepared) failStation(request)
        }, STARTUP_TIMEOUT_MILLIS)
        ensurePlayback()
    }

    private fun playLayer(sound: NativeMixSound, savedOnly: Boolean) {
        if (status == NativeAudioStatus.Interrupted || layers[sound]?.phase in ACTIVE_LAYER_PHASES) return
        val request = NativeAudio.allocateRequestRevision()
        updateLayer(sound, NativeMixLayer(request, savedOnly = savedOnly))
        mainThread.postDelayed({
            val layer = layers[sound]
            if (layer?.request == request && layer.phase == NativeMixPhase.Loading) {
                engine?.stopLayer(sound, layer, token)
                failLayer(sound, layer)
            }
        }, STARTUP_TIMEOUT_MILLIS)
        ensurePlayback()
    }

    private fun ensurePlayback() {
        if (closingEngine != null) return
        if (!prepareForeground() || !requestFocus()) return
        if (status == NativeAudioStatus.Paused) {
            startOrResume()
            return
        }
        if (engine == null) openEngine()
        else dispatchPending()
        settleStatus()
    }

    private fun prepareForeground(): Boolean {
        if (!foreground) {
            publish(NativeAudioStatus.Loading)
            try {
                val notification = notification()
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
                } else {
                    startForeground(NOTIFICATION, notification)
                }
                foreground = true
                session.isActive = true
            } catch (_: RuntimeException) {
                finish(NativeAudioStatus.Failed)
                return false
            }
        }
        return true
    }

    private fun requestFocus(): Boolean {
        // Android 15 requires foreground service ownership before asking for focus.
        if (!ownsFocusRequest) {
            ownsFocusRequest = audio.requestAudioFocus(focus) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
            if (!ownsFocusRequest) {
                finish(NativeAudioStatus.Failed)
                return false
            }
        }
        return true
    }

    private fun resume() {
        if (status == NativeAudioStatus.Paused && requestFocus()) startOrResume()
        else if (!foreground && engine == null) stopSelf()
    }

    private fun startOrResume() {
        resumeOnFocusGain = false
        resumePending = engineReady
        publish(NativeAudioStatus.Loading)
        if (engineReady) {
            val revision = ++transportRevision
            engine?.setPaused(false, token, revision)
            mainThread.postDelayed({
                if (transportRevision == revision && resumePending) finish(NativeAudioStatus.Failed)
            }, STARTUP_TIMEOUT_MILLIS)
        }
    }

    private fun openEngine() {
        val request = ++token
        try {
            engine = NativeAudioEngine(this) { message -> handleEngineMessage(request, message) }
            engine?.open()
        } catch (_: RuntimeException) {
            finish(NativeAudioStatus.Failed)
        }
    }

    private fun handleEngineMessage(request: Int, message: String) {
        if (request != token) return
        when (message) {
            "ready" -> {
                engineReady = true
                if (status == NativeAudioStatus.Paused || status == NativeAudioStatus.Interrupted) {
                    engine?.setPaused(true, token, ++transportRevision)
                } else {
                    dispatchPending()
                }
            }
            // The document token scopes the engine; the revision scopes one
            // transition, including resume → pause → resume in the same engine.
            "playing:$request:$transportRevision" -> if (resumePending) {
                resumePending = false
                dispatchPending()
                settleStatus()
            }
            "transport-failed:$request:$transportRevision", "unavailable" -> finish(NativeAudioStatus.Failed)
            else -> handleLayerMessage(request, message)
        }
    }

    private fun handleLayerMessage(token: Int, message: String) {
        val parts = message.split(':')
        if (parts.size !in 3..4 || parts[1].toIntOrNull() != token) return
        val request = parts[2].toIntOrNull() ?: return
        val authorized = authorizedCommit
        if (authorized != null && authorized.revision == request) {
            when (parts[0]) {
                "station-committed" -> {
                    // A cross-process acknowledgment can arrive just after a
                    // new Play. It represents a graph that actually began
                    // playback, and must not overwrite that newer pending request.
                    authorizedCommit = null
                    engine?.completeStation(request)
                    activeStation = authorized
                    if (stationRequest?.revision == request) {
                        stationRequest = null
                        stationDispatched = false
                        stationPrepared = false
                    }
                    NativeAudio.completeStationTransition(authorized.station.id, request)
                    settleStatus()
                    resolveReselection()
                    return
                }
                "station-canceled", "station-failed" -> {
                    authorizedCommit = null
                    if (stationRequest?.revision == request) failStation(request)
                    else {
                        val failedReselection = resolveReselection()
                        settleStatus(if (failedReselection) NativeAudioStatus.Failed else NativeAudioStatus.Idle)
                    }
                    return
                }
                "station-recovery-failed" -> {
                    if (parts.size == 3 && stationActive) retireFailedStations(request)
                    else finish(NativeAudioStatus.Failed)
                    return
                }
                "station-ownership-failed" -> {
                    finish(NativeAudioStatus.Failed)
                    return
                }
            }
        }
        val candidate = stationRequest
        if (candidate != null && request == candidate.revision) {
            when (parts[0]) {
                "station-progress" -> {
                    val progress = parts.getOrNull(3)?.toIntOrNull()?.takeIf { it in 0..99 } ?: return
                    NativeAudio.pending.value?.let { NativeAudio.publishPending(it.copy(progress = progress)) }
                }
                "station-ready" -> {
                    // Activation alone cannot publish a station. In constrained
                    // mode the incumbent retains identity until its schedule
                    // ends and the candidate begins its own gain ramp.
                    stationPrepared = true
                    authorizePreparedStation()
                }
                "station-already-active" -> {
                    // The document independently protects its audible graph
                    // from duplicate station activation.
                    if (activeStation?.selection == candidate.selection ||
                        authorizedCommit?.selection == candidate.selection) {
                        cancelPending()
                        settleStatus()
                    } else failStation(request)
                }
                "station-failed", "station-unreadable" -> {
                    if (parts[0] == "station-unreadable") NativeAudio.reportSavedPlayFailure(candidate.station.id)
                    failStation(request)
                }
            }
            return
        }
        if (parts.size != 3) return
        val (sound, layer) = layers.entries.find { it.value.request == request } ?: return
        when (parts[0]) {
            "layer-playing" -> if (layer.phase == NativeMixPhase.Loading) {
                updateLayer(sound, layer.copy(phase = NativeMixPhase.Playing))
                settleStatus()
            }
            "layer-failed", "layer-unreadable" -> if (layer.phase == NativeMixPhase.Loading || layer.phase == NativeMixPhase.Playing) {
                if (parts[0] == "layer-unreadable") NativeAudio.reportSavedPlayFailure(sound.id)
                failLayer(sound, layer)
            }
            "layer-stopped" -> if (layer.phase == NativeMixPhase.Stopping) {
                dispatchedLayers.remove(layer.request)
                updateLayer(sound, null)
                settleStatus()
            }
        }
    }

    /** Both station graphs are gone. Keep the shared document for independent
     * layers and resolve only the failed revision or a newer selection. */
    private fun retireFailedStations(request: Int) {
        authorizedCommit = null
        engine?.retireStationRequests(request)
        publishStation(NativeAudioStatus.Failed)
        activeStation = null
        if (stationRequest?.revision == request) {
            cancelPending(failed = true)
        } else {
            if (stationRequest != null) publishStation(NativeAudioStatus.Loading)
            resolveReselection()
        }
        settleStatus(NativeAudioStatus.Failed)
        // During resume the status is already Loading, but the session must
        // immediately drop the retired station's media identity.
        if (resumePending) publish(status)
    }

    /** Resolve an accepted Play against the acknowledged graph. A focus loss
     * can interrupt the wait, but must not discard the user's newer selection
     * or launch it while the transport remains suspended. */
    private fun resolveReselection(): Boolean {
        val requested = reselection.resolve(activeStation?.selection)
        if (requested == null) {
            authorizePreparedStation()
        } else if (status == NativeAudioStatus.Interrupted || status == NativeAudioStatus.Paused) {
            publishReselectionFailure(requested)
            return true
        } else {
            play(requested.id, requested.savedOnly)
        }
        return false
    }

    private fun publishReselectionFailure(selection: NativeStationSelection) {
        NativeAudio.publishPending(NativeStationPending(selection.id, selection.savedOnly,
            NativeAudio.allocateRequestRevision(), failed = true))
    }

    private fun authorizePreparedStation() {
        val candidate = stationRequest ?: return
        if (!stationPrepared || authorizedCommit != null || !ownsFocusRequest || resumePending ||
            status == NativeAudioStatus.Paused || status == NativeAudioStatus.Interrupted) return
        // A cancellation already accepted by the UI must win even if its
        // service delivery is delayed. Otherwise publish Switching before
        // authorizing the document to change the audible graph.
        if (!NativeAudio.beginStationTransition(candidate.station.id, candidate.revision)) return
        authorizedCommit = candidate
        engine?.commitStation(token, candidate.revision, sequentialHandoff)
        // An authorization must yield a terminal reply even if superseded.
        // If the document stops acknowledging its ownership, it cannot safely
        // remain the service's audible graph.
        mainThread.postDelayed({
            if (authorizedCommit?.revision == candidate.revision) finish(NativeAudioStatus.Failed)
        }, COMMIT_TIMEOUT_MILLIS)
    }

    /** Dispatch only into a live, focus-owned document. Async replies identify
     * both the WebView lifetime and the specific station/layer request. */
    private fun dispatchPending() {
        if (!engineReady || !ownsFocusRequest || resumePending ||
            status == NativeAudioStatus.Paused || status == NativeAudioStatus.Interrupted) return
        stationRequest?.let { request ->
            if (!stationDispatched) {
                stationDispatched = true
                engine?.play(request.station.id, token, request.revision, request.savedOnly)
            }
        }
        for ((sound, layer) in layers) {
            if (layer.phase == NativeMixPhase.Loading && dispatchedLayers.add(layer.request)) {
                engine?.playLayer(sound, layer, token)
            }
        }
    }

    private fun failStation(request: Int) {
        if (stationRequest?.revision != request) return
        if (!stationActive) publishStation(NativeAudioStatus.Failed)
        cancelPending(failed = true)
        settleStatus(NativeAudioStatus.Failed)
    }

    private fun cancelPending(failed: Boolean = false) {
        val candidate = stationRequest
        if (candidate != null && stationDispatched) engine?.cancelStation(token, candidate.revision)
        if (!failed && candidate != null && !stationActive) publishStation(NativeAudioStatus.Idle)
        stationRequest = null
        stationDispatched = false
        stationPrepared = false
        NativeAudio.publishPending(if (failed && candidate != null) NativeStationPending(candidate.station.id, candidate.savedOnly, candidate.revision, failed = true) else null)
    }

    /** A queued Stop from Downloads may arrive after the graph committed.
     * It can stop that same selection, provided nothing newer owns the player. */
    private fun canStopTransition(stationId: String?, requestRevision: Int): Boolean {
        if (reselection.hasDeferred) return false
        val pending = NativeAudio.pending.value
        val candidate = stationRequest
        if (pending?.matchesTransitionStop(stationId, requestRevision) == true &&
            candidate?.revision == requestRevision && authorizedCommit?.revision == requestRevision) return true
        // Pause can clear the pending row before an already-authorized commit
        // acknowledges. Until then that exact revision owns the Stop authority.
        val owner = authorizedCommit ?: activeStation
        return pending == null && candidate == null && owner != null && owner.revision == requestRevision && owner.station.id == stationId
    }

    private fun stopStation() {
        reselection.clear()
        publishStation(NativeAudioStatus.Idle)
        val retiring = stationActive || authorizedCommit != null
        authorizedCommit = null
        cancelPending()
        if (retiring) engine?.stopStation(token)
        activeStation = null
        settleStatus()
    }

    private fun failLayer(sound: NativeMixSound, layer: NativeMixLayer) {
        dispatchedLayers.remove(layer.request)
        updateLayer(sound, layer.copy(phase = NativeMixPhase.Failed))
        settleStatus(NativeAudioStatus.Failed)
    }

    private fun stopLayer(sound: NativeMixSound) {
        val layer = layers[sound] ?: return
        if (layer.phase == NativeMixPhase.Stopping || layer.phase == NativeMixPhase.Failed) return
        if (layer.request in dispatchedLayers) {
            updateLayer(sound, layer.copy(phase = NativeMixPhase.Stopping))
            engine?.stopLayer(sound, layer, token)
        } else {
            updateLayer(sound, null)
            settleStatus()
        }
    }

    private fun setLayerVolume(sound: NativeMixSound, volume: Float) {
        val layer = layers[sound] ?: return
        if (!volume.isFinite() || layer.phase != NativeMixPhase.Playing) return
        val level = volume.coerceIn(0f, 1f)
        updateLayer(sound, layer.copy(volume = level))
        engine?.setLayerVolume(sound, level, token)
    }

    private fun updateLayer(sound: NativeMixSound, layer: NativeMixLayer?) {
        NativeAudio.publishLayers(if (layer == null) layers - sound else layers + (sound to layer))
    }

    private fun settleStatus(emptyStatus: NativeAudioStatus = NativeAudioStatus.Idle) {
        // A commit acknowledgment may still own the very first station.
        // Do not tear down its document while resolving a deferred Play.
        if (!ownsStationWork && layers.values.none { it.phase in ACTIVE_LAYER_PHASES }) {
            finish(emptyStatus)
        } else if (status == NativeAudioStatus.Paused || status == NativeAudioStatus.Interrupted) {
            if (stationActive) publishStation(status)
            publish(status)
        } else if (!resumePending) {
            if (stationActive) publishStation(NativeAudioStatus.Playing)
            val active = stationActive || layers.values.any { it.phase == NativeMixPhase.Playing || it.phase == NativeMixPhase.Stopping }
            publish(if (active) NativeAudioStatus.Playing else NativeAudioStatus.Loading)
        }
    }

    private fun pause(nextStatus: NativeAudioStatus, failPreparation: Boolean = false) {
        when (status) {
            NativeAudioStatus.Playing, NativeAudioStatus.Interrupted, NativeAudioStatus.Paused, NativeAudioStatus.Loading -> {
                // A direct Pause cancels unconfirmed Play intent. Focus loss
                // retains deferred intent until the authorized graph replies.
                if (!failPreparation) reselection.clear()
                val candidate = stationRequest
                if (candidate != null) {
                    if (failPreparation && authorizedCommit?.revision == candidate.revision) {
                        // Focus loss requests cancellation before pausing the
                        // graph. A commit reply already in flight determines
                        // which station actually survived; keep Switching
                        // until the document acknowledges commit or failure.
                        engine?.cancelStation(token, candidate.revision)
                    } else {
                        if (!stationActive) publishStation(if (failPreparation) NativeAudioStatus.Failed else NativeAudioStatus.Idle)
                        cancelPending(failed = failPreparation)
                        if (!stationActive && layers.values.none { it.phase in ACTIVE_LAYER_PHASES }) {
                            finish(if (failPreparation) NativeAudioStatus.Failed else NativeAudioStatus.Idle)
                            return
                        }
                    }
                }
                resumePending = false
                resumeOnFocusGain = nextStatus == NativeAudioStatus.Interrupted
                engine?.setPaused(true, token, ++transportRevision)
                if (!resumeOnFocusGain) abandonFocus()
                if (stationActive) publishStation(nextStatus)
                publish(nextStatus)
            }
            else -> if (engine == null) stopSelf()
        }
    }

    /** Only confirmed output may survive system interruption. Abort in-flight
     * preparation and let a previously authorized transition acknowledge which
     * graph actually survived an interrupted handoff. */
    private fun interruptPlayback(transient: Boolean) {
        for ((sound, layer) in layers) {
            if (layer.phase == NativeMixPhase.Loading) {
                if (dispatchedLayers.remove(layer.request)) engine?.stopLayer(sound, layer, token)
                updateLayer(sound, layer.copy(phase = NativeMixPhase.Failed))
            }
        }
        val hasOutput = stationActive || layers.values.any { it.phase == NativeMixPhase.Playing }
        if (hasOutput) {
            pause(if (transient) NativeAudioStatus.Interrupted else NativeAudioStatus.Paused, failPreparation = true)
        } else {
            finish(NativeAudioStatus.Failed)
        }
    }

    private fun focusChanged(change: Int) {
        if (!ownsFocusRequest) return
        when (change) {
            AudioManager.AUDIOFOCUS_GAIN -> if (resumeOnFocusGain) startOrResume()
            AudioManager.AUDIOFOCUS_LOSS -> interruptPlayback(transient = false)
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK ->
                if (status == NativeAudioStatus.Playing || status == NativeAudioStatus.Loading) {
                    interruptPlayback(transient = true)
                }
        }
    }

    private fun abandonFocus() {
        if (!ownsFocusRequest) return
        ownsFocusRequest = false
        audio.abandonAudioFocusRequest(focus)
    }

    private fun finish(nextStatus: NativeAudioStatus) {
        if (nextStatus == NativeAudioStatus.Failed) {
            if (stationActive || stationRequest != null) publishStation(nextStatus)
            if (stationRequest != null) cancelPending(failed = true)
            // A terminal document loss cannot fulfill a deferred Play.
            reselection.resolve(null)?.let(::publishReselectionFailure)
            NativeAudio.publishLayers(layers.mapValues { (_, layer) -> layer.copy(phase = NativeMixPhase.Failed) })
        } else {
            publishStation(NativeAudioStatus.Idle)
            NativeAudio.publishPending(null)
            NativeAudio.publishLayers(emptyMap())
        }
        // Revoke document ownership synchronously. On an ordinary Stop,
        // however, allow the outgoing graph's short gain ramp to finish.
        closingEngine?.close()
        closingEngine = null
        val closing = if (nextStatus == NativeAudioStatus.Idle && engineReady) engine else null
        if (closing != null) {
            closing.stopAll(token)
            engine = null
        }
        releaseEngine()
        publish(nextStatus)
        if (closing == null) {
            finishService()
        } else {
            closingEngine = closing
            mainThread.postDelayed({
                closingEngine?.close()
                closingEngine = null
                if (stationRequest != null || layers.values.any { it.phase in ACTIVE_LAYER_PHASES }) ensurePlayback()
                else finishService()
            }, STOP_FADE_MILLIS)
        }
    }

    private fun finishService() {
        if (foreground) {
            stopForeground(STOP_FOREGROUND_REMOVE)
            foreground = false
        }
        session.isActive = false
        stopSelf()
    }

    private fun releaseEngine() {
        reselection.clear()
        token++
        resumeOnFocusGain = false
        resumePending = false
        stationRequest = null
        stationDispatched = false
        stationPrepared = false
        authorizedCommit = null
        activeStation = null
        dispatchedLayers.clear()
        engineReady = false
        mainThread.removeCallbacksAndMessages(null)
        engine?.close()
        engine = null
        abandonFocus()
    }

    override fun onDestroy() {
        unregisterReceiver(noisyReceiver)
        closingEngine?.close()
        closingEngine = null
        releaseEngine()
        if (foreground) {
            stopForeground(STOP_FOREGROUND_REMOVE)
            NativeAudio.publish(NativeAudioStatus.Idle)
            publishStation(NativeAudioStatus.Idle)
            NativeAudio.publishLayers(emptyMap())
            NativeAudio.publishPending(null)
        }
        session.release()
        super.onDestroy()
    }

    private fun publishStation(nextStatus: NativeAudioStatus) {
        val station = (activeStation ?: stationRequest)?.station
        NativeAudio.publishStation(station?.id ?: NativeAudio.station.value.id, nextStatus, station?.title)
    }

    private fun publish(nextStatus: NativeAudioStatus) {
        NativeAudio.publish(nextStatus)
        session.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, title).apply {
            (activeStation ?: stationRequest)?.station?.let { station ->
                putString(MediaMetadata.METADATA_KEY_MEDIA_ID, station.id)
                putString(MediaMetadata.METADATA_KEY_ARTIST, station.artist)
            }
        }.build())
        val state = when (nextStatus) {
            NativeAudioStatus.Loading -> PlaybackState.STATE_BUFFERING
            NativeAudioStatus.Playing -> PlaybackState.STATE_PLAYING
            NativeAudioStatus.Paused, NativeAudioStatus.Interrupted -> PlaybackState.STATE_PAUSED
            NativeAudioStatus.Failed -> PlaybackState.STATE_ERROR
            NativeAudioStatus.Idle -> PlaybackState.STATE_STOPPED
        }
        val actions = PlaybackState.ACTION_STOP or when (nextStatus) {
            NativeAudioStatus.Playing, NativeAudioStatus.Interrupted -> PlaybackState.ACTION_PAUSE
            NativeAudioStatus.Paused -> PlaybackState.ACTION_PLAY
            else -> 0L
        }
        val builder = PlaybackState.Builder().setActions(actions).setState(
            state, PlaybackState.PLAYBACK_POSITION_UNKNOWN, if (state == PlaybackState.STATE_PLAYING) 1f else 0f,
        )
        if (nextStatus in setOf(NativeAudioStatus.Loading, NativeAudioStatus.Playing, NativeAudioStatus.Paused, NativeAudioStatus.Interrupted)) {
            // Android 13+ uses PlaybackState actions for its system media controls.
            builder.addCustomAction(NativeAudio.STOP, getString(R.string.native_audio_stop), android.R.drawable.ic_menu_close_clear_cancel)
        }
        session.setPlaybackState(builder.build())
        if (foreground) updateMediaNotification()
    }

    // Android's notification runtime permission exempts notifications attached
    // to a media session. This method can only send this service's media card.
    @SuppressLint("NotificationPermission")
    private fun updateMediaNotification() {
        notifications.notify(NOTIFICATION, notification())
    }

    private fun openHome(): PendingIntent = PendingIntent.getActivity(
        this, 0, Intent(this, HomeActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE,
    )

    private fun notification(): Notification {
        val builder = Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(getString(status.label))
            .setContentIntent(openHome())
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
        when (status) {
            NativeAudioStatus.Playing, NativeAudioStatus.Interrupted ->
                builder.addAction(action(android.R.drawable.ic_media_pause, R.string.native_audio_pause, NativeAudio.PAUSE))
            NativeAudioStatus.Paused ->
                builder.addAction(action(android.R.drawable.ic_media_play, R.string.native_audio_play, NativeAudio.RESUME))
            else -> Unit
        }
        builder.addAction(action(android.R.drawable.ic_menu_close_clear_cancel, R.string.native_audio_stop, NativeAudio.STOP))
        return builder.setStyle(
            Notification.MediaStyle().setMediaSession(session.sessionToken).setShowActionsInCompactView(0),
        ).build()
    }

    private fun action(icon: Int, @StringRes label: Int, command: String): Notification.Action =
        Notification.Action.Builder(
            android.graphics.drawable.Icon.createWithResource(this, icon), getString(label),
            PendingIntent.getService(
                this, 0, Intent(this, NativeAudioService::class.java).setAction(command), PendingIntent.FLAG_IMMUTABLE,
            ),
        ).build()

    private companion object {
        const val CHANNEL = "native_audio"
        const val NOTIFICATION = 303
        const val STARTUP_TIMEOUT_MILLIS = 60_000L
        const val STOP_FADE_MILLIS = 250L
        const val COMMIT_TIMEOUT_MILLIS = 10_000L
        val ACTIVE_LAYER_PHASES = setOf(NativeMixPhase.Loading, NativeMixPhase.Playing, NativeMixPhase.Stopping)
    }
}
