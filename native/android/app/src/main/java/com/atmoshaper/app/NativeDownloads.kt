package com.atmoshaper.app

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlinx.coroutines.delay
import org.json.JSONObject

private enum class DownloadState(val wire: String, @get:StringRes val label: Int) {
    Checking("checking", R.string.native_download_checking),
    Missing("missing", R.string.native_download_missing),
    Ready("ready", R.string.native_download_ready),
    Damaged("damaged", R.string.native_download_damaged),
    StorageError("storage-error", R.string.native_download_storage_error),
    DownloadError("download-error", R.string.native_download_error),
    Preparing("preparing", R.string.native_download_preparing),
    Saving("saving", R.string.native_download_saving),
    Committing("committing", R.string.native_download_committing),
    CancelRequested("cancel-requested", R.string.native_download_cancel_requested),
    Cancelled("cancelled", R.string.native_download_cancelled);

    val cancellable: Boolean get() = this == Preparing || this == Saving
    val busy: Boolean get() = cancellable || this == Committing || this == CancelRequested
}

private data class DownloadChoice(val id: String, val title: String, val ambient: NativeMixSound?)
private data class DownloadStatus(
    val state: DownloadState,
    val percent: Int = 0,
    val savedReady: Boolean = false,
    val updateAvailable: Boolean = false,
)

@Composable
internal fun NativeDownloads() {
    var open by remember { mutableStateOf(false) }
    OutlinedButton(onClick = { open = true }, modifier = Modifier.heightIn(min = 48.dp)) {
        Text(stringResource(R.string.native_downloads))
    }
    if (open) DownloadDialog(onDismiss = { open = false })
}

/** Keep the download transaction attached to the foreground dialog. The media
 * service runs separately and only receives verified-play UI commands. */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun DownloadDialog(onDismiss: () -> Unit) {
    val context = LocalContext.current
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    var engine by remember { mutableStateOf<NativeDownloadEngine?>(null) }
    var attempt by remember { mutableIntStateOf(0) }
    var request by remember { mutableIntStateOf(0) }
    var catalog by remember { mutableStateOf<List<DownloadChoice>?>(null) }
    var unavailable by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<DownloadChoice?>(null) }
    var query by remember { mutableStateOf("") }
    var status by remember { mutableStateOf(DownloadStatus(DownloadState.Checking)) }
    val control = Modifier.heightIn(min = 48.dp)
    val state = status.state
    val canDismiss = !state.busy || unavailable

    DisposableEffect(context, attempt) {
        val onReport: (String) -> Unit = { raw ->
            runCatching {
                val event = JSONObject(raw)
                if (event.has("catalog")) {
                    val entries = event.getJSONArray("catalog")
                    val ambient = NativeMixSound.entries.filter { it.kind == "ambient" }.associateBy { it.id }
                    catalog = (0 until entries.length()).mapNotNull { index ->
                        val row = entries.getJSONObject(index)
                        val id = row.getString("id")
                        val sound = ambient[id]
                        if (row.getString("kind") == "station" || sound != null) DownloadChoice(id, row.getString("title"), sound) else null
                    }
                } else if (event.optString("id") == selected?.id && event.optInt("request", -1) == request) {
                    val next = DownloadState.entries.find { it.wire == event.optString("state") }
                    if (next != null && !(status.state == DownloadState.CancelRequested && next.cancellable)) {
                        val total = event.optLong("total")
                        val percent = if (total > 0) (event.optLong("loaded") * 100 / total).coerceIn(0, 100).toInt() else 0
                        status = DownloadStatus(next, percent,
                            event.optBoolean("savedReady", status.savedReady),
                            event.optBoolean("updateAvailable", status.updateAvailable))
                    }
                }
            }.onFailure { unavailable = true }
        }
        var host: NativeDownloadEngine? = null
        try {
            host = NativeDownloadEngine(context, onReport, unavailable = { unavailable = true })
            host.open()
            engine = host
        } catch (_: RuntimeException) {
            host?.close()
            engine = null
            unavailable = true
        }
        onDispose {
            host?.close()
            engine = null
        }
    }
    LaunchedEffect(attempt) {
        delay(10_000)
        if (catalog == null) unavailable = true
    }

    fun check(item: DownloadChoice) {
        status = DownloadStatus(DownloadState.Checking)
        engine?.status(item.id, ++request)
    }

    // Previous Tools can change the shared pack while this dialog is covered.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        if (!unavailable && !status.state.busy && status.state != DownloadState.Checking) selected?.let(::check)
    }
    LaunchedEffect(Unit) {
        // A saved-only Play can discover a missing or damaged pack between
        // the last check and actual use. Refresh the shared store's status.
        NativeAudio.savedPlayFailures.collect { id ->
            if (!unavailable && !status.state.busy) selected?.takeIf { it.id == id }?.let(::check)
        }
    }

    AlertDialog(
        onDismissRequest = { if (canDismiss) onDismiss() },
        title = { Text(stringResource(R.string.native_downloads)) },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.semantics { testTagsAsResourceId = true },
            ) {
                val choice = selected
                val choices = catalog
                if (unavailable) {
                    Text(stringResource(R.string.native_download_unavailable))
                    OutlinedButton(onClick = {
                        unavailable = false
                        selected = null
                        catalog = null
                        status = DownloadStatus(DownloadState.Checking)
                        attempt++
                    }, modifier = control) { Text(stringResource(R.string.native_download_retry)) }
                } else if (choices == null) {
                    Text(stringResource(R.string.native_audio_loading))
                } else if (choice == null) {
                    OutlinedTextField(
                        value = query,
                        onValueChange = { query = it.take(120) },
                        label = { Text(stringResource(R.string.native_download_search)) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth().testTag("native_download_query"),
                    )
                    val matches = choices.filter { it.title.contains(query.trim(), ignoreCase = true) }
                    if (matches.isEmpty()) Text(stringResource(R.string.native_download_no_results))
                    LazyColumn(Modifier.heightIn(max = 250.dp)) {
                        items(matches, key = { it.id }) { item ->
                            TextButton(
                                onClick = {
                                    focus.clearFocus()
                                    keyboard?.hide()
                                    selected = item
                                    check(item)
                                },
                                modifier = control.fillMaxWidth().testTag("native_download_${item.id}"),
                            ) { Text(item.title) }
                        }
                    }
                    Text(stringResource(R.string.native_download_more_sounds))
                } else {
                    Text(choice.title)
                    Text(
                        if (state == DownloadState.Saving) stringResource(state.label, status.percent) else stringResource(state.label),
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                    if (state == DownloadState.Saving) LinearProgressIndicator(progress = { status.percent / 100f })
                    if (state.cancellable) {
                        OutlinedButton(onClick = {
                            status = status.copy(state = DownloadState.CancelRequested)
                            engine?.cancel()
                        }, modifier = control) { Text(stringResource(R.string.native_download_cancel)) }
                    }
                    if (status.savedReady || state == DownloadState.Ready) {
                        if (state != DownloadState.Ready) Text(stringResource(R.string.native_download_previous_ready))
                        DownloadPlayback(choice)
                        if (status.updateAvailable && !state.busy) {
                            Text(stringResource(R.string.native_download_update_available))
                            OutlinedButton(onClick = {
                                status = status.copy(state = DownloadState.Preparing, percent = 0)
                                engine?.update(choice.id, ++request)
                            }, modifier = control) {
                                Text(stringResource(if (state == DownloadState.Ready) R.string.native_download_update else R.string.native_download_update_retry))
                            }
                        }
                    } else if (state == DownloadState.StorageError) {
                        OutlinedButton(onClick = { check(choice) }, modifier = control) {
                            Text(stringResource(R.string.native_download_recheck))
                        }
                    } else if (!state.busy && state != DownloadState.Checking) {
                        Button(onClick = {
                            status = DownloadStatus(DownloadState.Preparing)
                            engine?.download(choice.id, ++request)
                        }, modifier = control) {
                            Text(stringResource(if (state == DownloadState.Missing) R.string.native_download_save else R.string.native_download_retry))
                        }
                    }
                }
            }
        },
        dismissButton = {
            if (selected != null && canDismiss && !unavailable) {
                TextButton(onClick = { selected = null }, modifier = control) {
                    Text(stringResource(R.string.native_download_back))
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss, enabled = canDismiss, modifier = control) {
                Text(stringResource(R.string.native_audio_station_close))
            }
        },
    )
}

internal data class NativeSavedPlaybackControl(val stop: Boolean, val enabled: Boolean, val transitionRevision: Int? = null)

/** A saved station can be stopped during its authorized transition, when
 * preparation cancellation has already closed and the incumbent may still play. */
internal fun savedPlaybackControl(
    playing: Boolean,
    stationPending: NativeStationPending?,
    transport: NativeAudioStatus,
): NativeSavedPlaybackControl {
    val transitionRevision = stationPending?.takeIf { it.transitioning }?.revision
    return NativeSavedPlaybackControl(
        stop = playing || transitionRevision != null,
        enabled = transitionRevision != null || (stationPending?.failed != false && (playing || transport != NativeAudioStatus.Interrupted)),
        transitionRevision = transitionRevision,
    )
}

@Composable
private fun DownloadPlayback(choice: DownloadChoice) {
    val context = LocalContext.current
    val station by NativeAudio.station.collectAsState()
    val pending by NativeAudio.pending.collectAsState()
    val layers by NativeAudio.layers.collectAsState()
    val transport by NativeAudio.status.collectAsState()
    val ambient = choice.ambient
    val layer = ambient?.let(layers::get)
    val status = if (ambient == null) station.takeIf { it.id == choice.id }?.status else when (layer?.phase) {
        NativeMixPhase.Loading, NativeMixPhase.Stopping -> NativeAudioStatus.Loading
        NativeMixPhase.Playing -> transport
        NativeMixPhase.Failed -> NativeAudioStatus.Failed
        null -> null
    }
    val stationPending = pending?.takeIf { ambient == null && it.id == choice.id }
    if (ambient == null && station.id != choice.id && station.status in setOf(NativeAudioStatus.Playing, NativeAudioStatus.Paused, NativeAudioStatus.Interrupted)) {
        station.title?.let { Text(stringResource(R.string.native_audio_station_active, it)) }
    }
    if (stationPending != null) PendingStationControls(stationPending, choice.title)
    val playing = status != null && status != NativeAudioStatus.Idle && status != NativeAudioStatus.Failed
    val control = savedPlaybackControl(playing, stationPending, transport)
    if (status != null && status != NativeAudioStatus.Idle) {
        Text(
            stringResource(if (status == NativeAudioStatus.Failed) R.string.native_download_play_failed else status.label),
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
    Button(
        onClick = {
            if (ambient == null) {
                if (control.stop) {
                    // This is a station-wide action, including during a handoff.
                    // Only the Switching row needs its exact authorization.
                    NativeAudio.send(context, NativeAudio.STOP_STATION,
                        stationId = choice.id.takeIf { control.transitionRevision != null }, requestRevision = control.transitionRevision)
                } else {
                    NativeAudio.send(context, NativeAudio.PLAY, choice.id, savedOnly = true)
                }
            } else {
                NativeAudio.sendLayer(context, if (control.stop) NativeAudio.STOP_LAYER else NativeAudio.PLAY_LAYER, ambient, savedOnly = true)
            }
        },
        enabled = control.enabled,
        modifier = Modifier.heightIn(min = 48.dp),
    ) {
        Text(stringResource(when {
            control.stop && ambient == null -> R.string.native_audio_stop_music
            control.stop -> R.string.native_audio_stop
            else -> R.string.native_download_play
        }))
    }
}
