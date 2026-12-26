package com.atmoshaper.app

import android.content.ComponentName
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.session.MediaSession
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeStationReselectionTest {
    @Test
    fun retryOnlyMatchesTheCurrentFailedSelection() {
        val failed = NativeStationPending("B", savedOnly = true, revision = 2, failed = true)
        assertTrue(failed.matchesFailedRetry("B", 2))
        assertFalse(failed.matchesFailedRetry(null, 2))
        assertFalse(failed.matchesFailedRetry("C", 2))
        assertFalse(failed.matchesFailedRetry("B", -1))
        assertFalse(failed.copy(id = "C", revision = 3).matchesFailedRetry("B", 2))
        assertFalse(failed.copy(revision = 3).matchesFailedRetry("B", 2))
        assertFalse(failed.copy(failed = false).matchesFailedRetry("B", 2))
    }

    @Test
    fun staleRetryCannotLaunchOrReplaceNewerFailedStation() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.runOnMainSync {
            val priorStatus = NativeAudio.status.value
            val priorStation = NativeAudio.station.value
            val priorPending = NativeAudio.pending.value
            var launches = 0
            val context = object : ContextWrapper(instrumentation.targetContext) {
                override fun startForegroundService(service: Intent): ComponentName? {
                    launches++
                    throw IllegalStateException("Foreground start rejected by test context")
                }
            }
            val current = NativeStationPending("C", savedOnly = true, revision = 3, failed = true)
            try {
                NativeAudio.publish(NativeAudioStatus.Failed)
                NativeAudio.publishStation(current.id, NativeAudioStatus.Failed)
                NativeAudio.publishPending(current)

                NativeAudio.send(context, NativeAudio.PLAY, "B", requestRevision = 2)
                assertEquals(0, launches)
                assertEquals(current, NativeAudio.pending.value)
                assertEquals("C", NativeAudio.station.value.id)

                NativeAudio.send(context, NativeAudio.PLAY, current.id, current.savedOnly, current.revision)
                assertEquals(1, launches)
                assertEquals("C", NativeAudio.station.value.id)

                NativeAudio.send(context, NativeAudio.PLAY, "D")
                assertEquals(2, launches)
                assertEquals("D", NativeAudio.station.value.id)
            } finally {
                NativeAudio.publish(priorStatus)
                NativeAudio.publishStation(priorStation.id, priorStation.status, priorStation.title)
                NativeAudio.publishPending(priorPending)
            }
        }
    }

    @Test
    fun acceptedPreparationCancelPreventsAuthorizationUntilDelivery() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.runOnMainSync {
            val priorPending = NativeAudio.pending.value
            val commands = mutableListOf<Intent>()
            val context = object : ContextWrapper(instrumentation.targetContext) {
                override fun startService(service: Intent): ComponentName? {
                    commands.add(service)
                    return service.component
                }
            }
            val preparing = NativeStationPending("B", savedOnly = true, revision = 2, progress = 99)
            try {
                NativeAudio.publishPending(preparing)
                assertTrue(preparing.matchesCancel("B", 2))
                NativeAudio.send(context, NativeAudio.CANCEL_STATION, preparing.id, preparing.savedOnly, preparing.revision)
                assertEquals(1, commands.size)
                assertEquals(preparing.copy(cancelRequested = true), NativeAudio.pending.value)

                // A ready message can arrive before Android delivers the
                // service command, so the accepted click owns this revision now.
                assertFalse(NativeAudio.beginStationTransition("B", 2))
                assertTrue(checkNotNull(NativeAudio.pending.value).matchesCancel("B", 2))
                NativeAudio.send(context, NativeAudio.CANCEL_STATION, preparing.id, preparing.savedOnly, preparing.revision)
                assertEquals(1, commands.size)

                // A new selection supersedes the old cancellation reservation.
                val newer = NativeStationPending("C", savedOnly = false, revision = 3)
                NativeAudio.publishPending(newer)
                val service = NativeAudioService()
                assertFalse(newer.matchesCancel("B", 2))
                assertTrue(newer.matchesCancel("C", 3))
                service.onStartCommand(commands.single(), 0, 2)
                assertEquals(newer, NativeAudio.pending.value)
                assertFalse(NativeAudio.beginStationTransition("B", 2))
                assertTrue(NativeAudio.beginStationTransition("C", 3))
                val newerTransitioning = newer.copy(transitioning = true)
                assertEquals(newerTransitioning, NativeAudio.pending.value)
                assertFalse(newerTransitioning.matchesCancel("C", 3))
                NativeAudio.send(context, NativeAudio.CANCEL_STATION, newer.id, newer.savedOnly, newer.revision)
                assertEquals(1, commands.size)
                val staleCancel = Intent(context, NativeAudioService::class.java).setAction(NativeAudio.CANCEL_STATION)
                    .putExtra(NativeAudio.EXTRA_STATION, "C")
                    .putExtra(NativeAudio.EXTRA_REQUEST, 3)
                service.onStartCommand(staleCancel, 0, 3)
                assertEquals(newerTransitioning, NativeAudio.pending.value)
            } finally {
                NativeAudio.publishPending(priorPending)
            }
        }
    }

    @Test
    fun failedCancelDispatchReleasesTheExactReservation() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.runOnMainSync {
            val priorPending = NativeAudio.pending.value
            val priorStatus = NativeAudio.status.value
            val preparing = NativeStationPending("B", savedOnly = true, revision = 2, progress = 99)
            val context = object : ContextWrapper(instrumentation.targetContext) {
                override fun startService(service: Intent): ComponentName? {
                    assertEquals(preparing.copy(cancelRequested = true), NativeAudio.pending.value)
                    throw IllegalStateException("Service command rejected by test context")
                }
            }
            try {
                NativeAudio.publish(NativeAudioStatus.Idle)
                NativeAudio.publishPending(preparing)
                NativeAudio.send(context, NativeAudio.CANCEL_STATION, preparing.id, preparing.savedOnly, preparing.revision)
                assertEquals(preparing, NativeAudio.pending.value)
                assertTrue(NativeAudio.beginStationTransition("B", 2))
            } finally {
                NativeAudio.publishPending(priorPending)
                NativeAudio.publish(priorStatus)
            }
        }
    }

    @Test
    fun savedPlaybackCanStopAStationDuringItsAuthorizedTransition() {
        val preparing = NativeStationPending("B", savedOnly = true, revision = 2)
        assertEquals(NativeSavedPlaybackControl(stop = false, enabled = false),
            savedPlaybackControl(false, preparing, NativeAudioStatus.Playing))
        val transitioning = preparing.copy(transitioning = true)
        // B may still have no confirmed output, both on first Play and while A plays.
        for (transport in listOf(NativeAudioStatus.Loading, NativeAudioStatus.Playing)) {
            assertEquals(NativeSavedPlaybackControl(stop = true, enabled = true, transitionRevision = 2),
                savedPlaybackControl(false, transitioning, transport))
        }
        assertEquals(NativeSavedPlaybackControl(stop = true, enabled = true, transitionRevision = 2),
            savedPlaybackControl(true, transitioning, NativeAudioStatus.Playing))
        assertEquals(NativeSavedPlaybackControl(stop = true, enabled = true),
            savedPlaybackControl(true, null, NativeAudioStatus.Playing))
        assertEquals(NativeSavedPlaybackControl(stop = false, enabled = true),
            savedPlaybackControl(false, null, NativeAudioStatus.Idle))
    }

    @Test
    fun commitAcknowledgmentClearsOnlyItsOwnPendingRowDuringInterruption() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.runOnMainSync {
            val priorPending = NativeAudio.pending.value
            val priorStatus = NativeAudio.status.value
            val transition = NativeStationPending("B", savedOnly = true, revision = 2, transitioning = true)
            try {
                NativeAudio.publish(NativeAudioStatus.Interrupted)
                NativeAudio.publishPending(transition)
                // The transition remains visible until its actual commit.
                NativeAudio.completeStationTransition("B", 2)
                assertNull(NativeAudio.pending.value)
                assertEquals(NativeAudioStatus.Interrupted, NativeAudio.status.value)

                // The service may already have retired its pending request
                // when the document confirms that this exact graph committed.
                NativeAudio.publishPending(transition.copy(transitioning = false, failed = true))
                NativeAudio.completeStationTransition("B", 2)
                assertNull(NativeAudio.pending.value)

                val newerFailed = NativeStationPending("C", savedOnly = true, revision = 3, failed = true)
                NativeAudio.publishPending(newerFailed)
                NativeAudio.completeStationTransition("B", 2)
                assertEquals(newerFailed, NativeAudio.pending.value)
                assertTrue(newerFailed.matchesFailedRetry("C", 3))
                val newerSameStation = NativeStationPending("B", savedOnly = false, revision = 4)
                NativeAudio.publishPending(newerSameStation)
                NativeAudio.completeStationTransition("B", 2)
                assertEquals(newerSameStation, NativeAudio.pending.value)
            } finally {
                NativeAudio.publishPending(priorPending)
                NativeAudio.publish(priorStatus)
            }
        }
    }

    @Test
    fun switchingStopRejectsStaleRowsAtDispatchAndServiceDelivery() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.runOnMainSync {
            val priorPending = NativeAudio.pending.value
            val priorStation = NativeAudio.station.value
            val commands = mutableListOf<Intent>()
            val context = object : ContextWrapper(instrumentation.targetContext) {
                override fun startService(service: Intent): ComponentName? {
                    commands.add(service)
                    return service.component
                }
            }
            val transition = NativeStationPending("B", savedOnly = true, revision = 2, transitioning = true)
            try {
                NativeAudio.publishPending(transition)
                NativeAudio.publishStation("A", NativeAudioStatus.Playing)
                NativeAudio.send(context, NativeAudio.STOP_STATION, "A", requestRevision = 2)
                NativeAudio.send(context, NativeAudio.STOP_STATION, "B", requestRevision = 1)
                assertTrue(commands.isEmpty())
                NativeAudio.send(context, NativeAudio.STOP_STATION, "B", requestRevision = 2)
                assertEquals(1, commands.size)
                assertEquals("B", commands.single().getStringExtra(NativeAudio.EXTRA_STATION))
                assertEquals(2, commands.single().getIntExtra(NativeAudio.EXTRA_REQUEST, -1))

                val newer = transition.copy(id = "C", revision = 3)
                NativeAudio.publishPending(newer)
                NativeAudioService().onStartCommand(commands.single(), 0, 1)
                assertEquals(newer, NativeAudio.pending.value)
                assertEquals("A", NativeAudio.station.value.id)
                NativeAudio.send(context, NativeAudio.STOP_STATION, "B", requestRevision = 2)
                assertEquals(1, commands.size)

                // Ordinary station Stop deliberately remains unscoped.
                NativeAudio.send(context, NativeAudio.STOP_STATION)
                assertEquals(2, commands.size)
                assertFalse(commands.last().hasExtra(NativeAudio.EXTRA_REQUEST))
            } finally {
                NativeAudio.publishPending(priorPending)
                NativeAudio.publishStation(priorStation.id, priorStation.status, priorStation.title)
            }
        }
    }

    @Test
    fun switchingStopStillReachesTheServiceWhenCommitPrecedesRedraw() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.runOnMainSync {
            val priorPending = NativeAudio.pending.value
            val priorStation = NativeAudio.station.value
            val priorStatus = NativeAudio.status.value
            val priorLayers = NativeAudio.layers.value
            val commands = mutableListOf<Intent>()
            val context = object : ContextWrapper(instrumentation.targetContext) {
                override fun startService(service: Intent): ComponentName? {
                    commands.add(service)
                    return service.component
                }
            }
            val station = NativeStationCatalog.read(instrumentation.targetContext).first { it.playable }
            val transition = NativeStationPending(station.id, savedOnly = true, revision = 2, transitioning = true)
            // Seed only the service's real commit state and MediaSession. No
            // foreground service, focus or audio engine is started by this test.
            val service = NativeAudioService()
            ContextWrapper::class.java.getDeclaredMethod("attachBaseContext", Context::class.java).apply {
                isAccessible = true
            }.invoke(service, instrumentation.targetContext)
            val session = MediaSession(instrumentation.targetContext, "Station transition regression")
            fun setServiceField(name: String, value: Any) {
                NativeAudioService::class.java.getDeclaredField(name).apply { isAccessible = true }.set(service, value)
            }
            try {
                val requestType = NativeAudioService::class.java.declaredClasses.single { it.simpleName == "StationRequest" }
                val request = requestType.getDeclaredConstructor(Int::class.javaPrimitiveType!!, NativeStation::class.java,
                    Boolean::class.javaPrimitiveType!!).apply { isAccessible = true }.newInstance(2, station, true)
                setServiceField("session", session)
                setServiceField("stationRequest", request)
                setServiceField("authorizedCommit", request)
                NativeAudio.publish(NativeAudioStatus.Playing)
                NativeAudio.publishStation("A", NativeAudioStatus.Playing)
                NativeAudio.publishPending(transition)
                NativeAudio.publishLayers(emptyMap())

                NativeAudioService::class.java.getDeclaredMethod("handleLayerMessage", Int::class.javaPrimitiveType!!,
                    String::class.java).apply { isAccessible = true }.invoke(service, 0, "station-committed:0:2")
                assertNull(NativeAudio.pending.value)
                assertEquals(station.id, NativeAudio.station.value.id)
                assertEquals(NativeAudioStatus.Playing, NativeAudio.station.value.status)

                // Compose may still show its original Switching row. Both
                // revisions reach the authoritative service once pending clears.
                NativeAudio.send(context, NativeAudio.STOP_STATION, station.id, requestRevision = 1)
                NativeAudio.send(context, NativeAudio.STOP_STATION, station.id, requestRevision = transition.revision)
                assertEquals(2, commands.size)
                assertEquals(2, commands.last().getIntExtra(NativeAudio.EXTRA_REQUEST, -1))
                service.onStartCommand(commands.first(), 0, 1)
                assertEquals(NativeAudioStatus.Playing, NativeAudio.station.value.status)

                val newer = NativeStationPending("C", savedOnly = true, revision = 3)
                NativeAudio.publishPending(newer)
                service.onStartCommand(commands.last(), 0, 2)
                assertEquals(newer, NativeAudio.pending.value)
                assertEquals(NativeAudioStatus.Playing, NativeAudio.station.value.status)

                NativeAudio.publishPending(null)
                service.onStartCommand(commands.last(), 0, 3)
                assertEquals(NativeAudioStatus.Idle, NativeAudio.station.value.status)
                assertEquals(NativeAudioStatus.Idle, NativeAudio.status.value)

                // An idle stale delivery cannot erase another request's Retry.
                val failed = newer.copy(failed = true)
                NativeAudio.publishPending(failed)
                service.onStartCommand(commands.last(), 0, 4)
                assertEquals(failed, NativeAudio.pending.value)
                assertEquals(NativeAudioStatus.Idle, NativeAudio.station.value.status)
            } finally {
                session.release()
                NativeAudio.publishPending(priorPending)
                NativeAudio.publishStation(priorStation.id, priorStation.status, priorStation.title)
                NativeAudio.publish(priorStatus)
                NativeAudio.publishLayers(priorLayers)
            }
        }
    }

    @Test
    fun switchingStopSurvivesPauseBeforeCommitAckButNotNewerReselection() = withDetachedService { service, context ->
        val stations = NativeStationCatalog.read(context).filter { it.playable }.take(2)
        val active = stations[0]
        val target = stations[1]
        val activeRevision = NativeAudio.allocateRequestRevision()
        val targetRevision = NativeAudio.allocateRequestRevision()
        val authorized = stationRequest(targetRevision, target, false)
        setServiceField(service, "activeStation", stationRequest(activeRevision, active, false))
        setServiceField(service, "stationRequest", authorized)
        setServiceField(service, "authorizedCommit", authorized)
        NativeAudio.publish(NativeAudioStatus.Playing)
        NativeAudio.publishStation(active.id, NativeAudioStatus.Playing)
        NativeAudio.publishPending(NativeStationPending(target.id, false, targetRevision, transitioning = true))

        val commands = mutableListOf<Intent>()
        val sender = object : ContextWrapper(context) {
            override fun startService(service: Intent): ComponentName? {
                commands.add(service)
                return service.component
            }
        }
        NativeAudio.send(sender, NativeAudio.STOP_STATION, target.id, requestRevision = targetRevision)
        val switchingStop = commands.single()
        service.onStartCommand(Intent(NativeAudio.PAUSE), 0, 1)
        assertEquals(NativeAudioStatus.Paused, NativeAudio.status.value)
        assertNull(NativeAudio.pending.value)

        // The newest saved-only Play supersedes the queued Switching Stop.
        service.onStartCommand(Intent(NativeAudio.PLAY).putExtra(NativeAudio.EXTRA_STATION, target.id)
            .putExtra("savedOnly", true), 0, 2)
        service.onStartCommand(switchingStop, 0, 3)
        assertEquals(NativeAudioStatus.Paused, NativeAudio.status.value)
        assertEquals(active.id, NativeAudio.station.value.id)

        // Explicit Pause clears deferred intent; the still-unacknowledged
        // authorized revision can now accept that exact queued Stop.
        service.onStartCommand(Intent(NativeAudio.PAUSE), 0, 4)
        service.onStartCommand(switchingStop, 0, 5)
        assertEquals(NativeAudioStatus.Idle, NativeAudio.status.value)
        assertNull(NativeAudio.pending.value)
    }

    @Test
    fun focusInterruptionPreservesDeferredPlayUntilTheExactGraphAcknowledges() = withDetachedService { service, context ->
        val stations = NativeStationCatalog.read(context).filter { it.playable }.take(2)
        val active = stations[0]
        val target = stations[1]

        fun seed(targetSavedOnly: Boolean, hideCandidate: Boolean = false, confirmedOutput: Boolean = true): Int {
            val activeRevision = NativeAudio.allocateRequestRevision()
            val targetRevision = NativeAudio.allocateRequestRevision()
            val authorized = stationRequest(targetRevision, target, targetSavedOnly)
            setServiceField(service, "activeStation", if (confirmedOutput) stationRequest(activeRevision, active, false) else null)
            setServiceField(service, "stationRequest", if (hideCandidate) null else authorized)
            setServiceField(service, "authorizedCommit", authorized)
            NativeAudio.publish(if (confirmedOutput) NativeAudioStatus.Playing else NativeAudioStatus.Loading)
            NativeAudio.publishStation(active.id, if (confirmedOutput) NativeAudioStatus.Playing else NativeAudioStatus.Idle)
            NativeAudio.publishPending(if (hideCandidate) null else NativeStationPending(target.id, targetSavedOnly, targetRevision, transitioning = true))
            service.onStartCommand(Intent(NativeAudio.PLAY).putExtra(NativeAudio.EXTRA_STATION, target.id)
                .putExtra("savedOnly", true), 0, 1)
            assertNull(NativeAudio.pending.value)
            return targetRevision
        }
        fun interrupt() {
            NativeAudioService::class.java.getDeclaredMethod("interruptPlayback", Boolean::class.javaPrimitiveType!!).apply {
                isAccessible = true
            }.invoke(service, true)
        }
        fun acknowledge(revision: Int, result: String = "station-committed") {
            NativeAudioService::class.java.getDeclaredMethod("handleLayerMessage", Int::class.javaPrimitiveType!!,
                String::class.java).apply { isAccessible = true }.invoke(service, 0, "$result:0:$revision")
        }

        val connected = seed(false)
        interrupt()
        assertEquals(NativeAudioStatus.Interrupted, NativeAudio.status.value)
        acknowledge(connected)
        assertEquals(NativeAudioStatus.Interrupted, NativeAudio.status.value)
        assertEquals(target.id, NativeAudio.station.value.id)
        val failed = checkNotNull(NativeAudio.pending.value)
        assertEquals(target.id, failed.id)
        assertTrue(failed.savedOnly && failed.failed)
        assertTrue(failed.revision > connected)

        val canceled = seed(false)
        interrupt()
        acknowledge(canceled, "station-canceled")
        assertEquals(active.id, NativeAudio.station.value.id)
        assertEquals(NativeAudioStatus.Interrupted, NativeAudio.status.value)
        val canceledRetry = checkNotNull(NativeAudio.pending.value)
        assertEquals(target.id, canceledRetry.id)
        assertTrue(canceledRetry.failed && canceledRetry.savedOnly && canceledRetry.revision > canceled)

        // If the exact latest saved-only selection did commit, no Retry is
        // necessary; acknowledgment must not start a different graph.
        // The candidate row can already be hidden by an earlier cancellation.
        val saved = seed(true, hideCandidate = true)
        interrupt()
        acknowledge(saved)
        assertEquals(target.id, NativeAudio.station.value.id)
        assertEquals(NativeAudioStatus.Interrupted, NativeAudio.status.value)
        assertNull(NativeAudio.pending.value)

        // Without confirmed output, interruption revokes the document but
        // leaves the deferred latest selection visible as a failed Retry.
        val unconfirmed = seed(false, confirmedOutput = false)
        interrupt()
        assertEquals(NativeAudioStatus.Failed, NativeAudio.status.value)
        val terminalFailure = checkNotNull(NativeAudio.pending.value)
        assertEquals(target.id, terminalFailure.id)
        assertTrue(terminalFailure.failed && terminalFailure.savedOnly && terminalFailure.revision > unconfirmed)
    }

    @Test
    fun lostCommitAcknowledgmentFailsSharedPlaybackAndFencesLateReplies() =
        withCommitWatchdog { service, incumbent, candidate, expire ->
            val layers = NativeAudio.layers.value
            val retry = candidate.copy(failed = true)
            expire.run()

            assertEquals(NativeAudioStatus.Failed, NativeAudio.status.value)
            assertEquals(incumbent.id, NativeAudio.station.value.id)
            assertEquals(NativeAudioStatus.Failed, NativeAudio.station.value.status)
            assertEquals(layers.mapValues { it.value.copy(phase = NativeMixPhase.Failed) }, NativeAudio.layers.value)
            assertEquals(retry, NativeAudio.pending.value)
            assertTrue(retry.matchesFailedRetry(candidate.id, candidate.revision))
            assertNull(serviceField(service, "activeStation"))
            assertNull(serviceField(service, "stationRequest"))
            assertNull(serviceField(service, "authorizedCommit"))
            assertEquals(false, serviceField(service, "ownsFocusRequest"))
            assertFalse((serviceField(service, "session") as MediaSession).isActive)
            assertEquals(1, serviceField(service, "token"))

            // Even a successful reply for the exact expired revision belongs
            // to the revoked document. It cannot consume the saved-only Retry.
            engineMessage(service, "station-committed", candidate.revision)
            assertEquals(retry, NativeAudio.pending.value)
            assertEquals(incumbent.id, NativeAudio.station.value.id)
            assertEquals(NativeAudioStatus.Failed, NativeAudio.status.value)
            assertNull(serviceField(service, "activeStation"))
        }

    @Test
    fun retiredStationsLeaveMixerPlayingAndPreserveExactSavedRetry() =
        withCommitWatchdog { service, incumbent, candidate, expire ->
            val layers = NativeAudio.layers.value
            val session = serviceField(service, "session") as MediaSession
            val retry = candidate.copy(failed = true)
            engineMessage(service, "station-recovery-failed", candidate.revision - 1)
            assertEquals(candidate.copy(transitioning = true), NativeAudio.pending.value)
            engineMessage(service, "station-recovery-failed", candidate.revision)
            expire.run()
            engineMessage(service, "station-committed", candidate.revision)

            assertEquals(NativeAudioStatus.Playing, NativeAudio.status.value)
            assertEquals(layers, NativeAudio.layers.value)
            assertEquals(incumbent.id, NativeAudio.station.value.id)
            assertEquals(NativeAudioStatus.Failed, NativeAudio.station.value.status)
            assertEquals(retry, NativeAudio.pending.value)
            assertTrue(retry.matchesFailedRetry(candidate.id, candidate.revision))
            assertNull(serviceField(service, "activeStation"))
            assertNull(serviceField(service, "authorizedCommit"))
            assertNull(serviceField(service, "stationRequest"))
            assertEquals(true, serviceField(service, "ownsFocusRequest"))
            assertEquals(0, serviceField(service, "token"))
            assertTrue(session.isActive)
            val metadata = checkNotNull(session.controller.metadata)
            assertNull(metadata.getString(android.media.MediaMetadata.METADATA_KEY_MEDIA_ID))
            assertEquals(service.getString(R.string.native_audio_mix_title),
                metadata.getString(android.media.MediaMetadata.METADATA_KEY_TITLE))
        }

    @Test
    fun recoveryDuringResumeDropsRetiredMediaWithoutCompletingResume() =
        withCommitWatchdog { service, _, candidate, expire ->
            service.onStartCommand(Intent(NativeAudio.PAUSE), 0, 1)
            setServiceField(service, "ownsFocusRequest", true)
            setServiceField(service, "engineReady", true)
            service.onStartCommand(Intent(NativeAudio.RESUME), 0, 2)
            engineMessage(service, "station-recovery-failed", candidate.revision)
            expire.run()

            assertEquals(NativeAudioStatus.Loading, NativeAudio.status.value)
            assertEquals(true, serviceField(service, "resumePending"))
            val session = serviceField(service, "session") as MediaSession
            assertNull(checkNotNull(session.controller.metadata).getString(android.media.MediaMetadata.METADATA_KEY_MEDIA_ID))
            engineMessage(service, "playing", serviceField(service, "transportRevision") as Int)
            assertEquals(NativeAudioStatus.Playing, NativeAudio.status.value)
            assertNull(NativeAudio.pending.value)
        }

    @Test
    fun recoveryFailureWithoutLayersStopsTransportAndKeepsRetry() =
        withCommitWatchdog { service, incumbent, candidate, expire ->
            NativeAudio.publishLayers(emptyMap())
            engineMessage(service, "station-recovery-failed", candidate.revision)
            expire.run()

            assertEquals(NativeAudioStatus.Failed, NativeAudio.status.value)
            assertEquals(incumbent.id, NativeAudio.station.value.id)
            assertEquals(NativeAudioStatus.Failed, NativeAudio.station.value.status)
            assertEquals(candidate.copy(failed = true), NativeAudio.pending.value)
            assertFalse((serviceField(service, "session") as MediaSession).isActive)
            assertEquals(false, serviceField(service, "ownsFocusRequest"))
            assertEquals(1, serviceField(service, "token"))
        }

    @Test
    fun recoveryFailureCannotReplaceNewerPreparationOrRetireItsGraph() =
        withCommitWatchdog { service, _, candidate, expire ->
            val newer = NativeStationCatalog.read(service).filter { it.playable }.drop(2).first()
            val pending = NativeStationPending(newer.id, false, NativeAudio.allocateRequestRevision())
            val request = stationRequest(pending.revision, newer, false)
            setServiceField(service, "stationRequest", request)
            setServiceField(service, "stationPrepared", true)
            NativeAudio.publishPending(pending)
            val layers = NativeAudio.layers.value

            engineMessage(service, "station-recovery-failed", candidate.revision)
            expire.run()
            engineMessage(service, "station-recovery-failed", candidate.revision)
            assertEquals(pending.copy(transitioning = true), NativeAudio.pending.value)
            assertEquals(request, serviceField(service, "authorizedCommit"))
            assertEquals(newer.id, NativeAudio.station.value.id)
            assertEquals(NativeAudioStatus.Loading, NativeAudio.station.value.status)
            assertEquals(layers, NativeAudio.layers.value)

            engineMessage(service, "station-committed", pending.revision)
            assertEquals(request, serviceField(service, "activeStation"))
            assertNull(NativeAudio.pending.value)
            assertEquals(NativeAudioStatus.Playing, NativeAudio.station.value.status)
        }

    @Test
    fun recoveryFailureAfterPauseKeepsMixerPausedAndDoesNotRestoreCanceledPlay() =
        withCommitWatchdog { service, _, candidate, expire ->
            val layers = NativeAudio.layers.value
            service.onStartCommand(Intent(NativeAudio.PAUSE), 0, 1)
            engineMessage(service, "station-recovery-failed", candidate.revision)
            expire.run()

            assertEquals(NativeAudioStatus.Paused, NativeAudio.status.value)
            assertEquals(NativeAudioStatus.Failed, NativeAudio.station.value.status)
            assertNull(NativeAudio.pending.value)
            assertEquals(layers, NativeAudio.layers.value)
            assertEquals(false, serviceField(service, "ownsFocusRequest"))
            assertTrue((serviceField(service, "session") as MediaSession).isActive)
        }

    @Test
    fun interruptedRecoveryPreservesLatestDeferredSelectionAndMixer() =
        withCommitWatchdog { service, incumbent, candidate, expire ->
            val layers = NativeAudio.layers.value
            service.onStartCommand(Intent(NativeAudio.PLAY).putExtra(NativeAudio.EXTRA_STATION, incumbent.id)
                .putExtra("savedOnly", true), 0, 1)
            NativeAudioService::class.java.getDeclaredMethod("interruptPlayback", Boolean::class.javaPrimitiveType!!).apply {
                isAccessible = true
            }.invoke(service, true)
            engineMessage(service, "station-recovery-failed", candidate.revision)
            expire.run()

            assertEquals(NativeAudioStatus.Interrupted, NativeAudio.status.value)
            assertEquals(NativeAudioStatus.Failed, NativeAudio.station.value.status)
            val retry = checkNotNull(NativeAudio.pending.value)
            assertEquals(incumbent.id, retry.id)
            assertTrue(retry.failed && retry.savedOnly && retry.revision > candidate.revision)
            assertEquals(layers, NativeAudio.layers.value)
            assertEquals(true, serviceField(service, "resumeOnFocusGain"))
        }

    @Test
    fun unresolvedOwnershipFailureStillStopsSharedPlayback() =
        withCommitWatchdog { service, _, candidate, expire ->
            engineMessage(service, "station-ownership-failed", candidate.revision)
            expire.run()
            engineMessage(service, "station-recovery-failed", candidate.revision)
            assertEquals(NativeAudioStatus.Failed, NativeAudio.status.value)
            assertEquals(candidate.copy(failed = true), NativeAudio.pending.value)
            assertEquals(NativeMixPhase.Failed, NativeAudio.layers.value.getValue(NativeMixSound.WhiteNoise).phase)
            assertEquals(1, serviceField(service, "token"))
            assertFalse((serviceField(service, "session") as MediaSession).isActive)
        }

    @Test
    fun acknowledgedFailurePreservesIncumbentAndDisarmsCommitWatchdog() =
        withCommitWatchdog { service, incumbent, candidate, expire ->
            val layers = NativeAudio.layers.value
            engineMessage(service, "station-failed", candidate.revision)
            expire.run()

            assertEquals(NativeAudioStatus.Playing, NativeAudio.status.value)
            assertEquals(incumbent.id, NativeAudio.station.value.id)
            assertEquals(NativeAudioStatus.Playing, NativeAudio.station.value.status)
            assertEquals(layers, NativeAudio.layers.value)
            assertEquals(candidate.copy(failed = true), NativeAudio.pending.value)
            assertNull(serviceField(service, "authorizedCommit"))
            assertEquals(true, serviceField(service, "ownsFocusRequest"))
            assertTrue((serviceField(service, "session") as MediaSession).isActive)
        }

    @Test
    fun staleCommitWatchdogCannotFailCommittedStation() =
        withCommitWatchdog { service, incumbent, candidate, expire ->
            val layers = NativeAudio.layers.value
            engineMessage(service, "station-committed", candidate.revision)

            // A new handoff in the same document has its own deadline. The
            // old callback must ignore even a currently authorized commit.
            val next = NativeStationPending(incumbent.id, false, NativeAudio.allocateRequestRevision())
            val nextExpiry = authorizeStation(service, incumbent, next)
            expire.run()
            assertEquals(candidate.id, NativeAudio.station.value.id)
            assertEquals(NativeAudioStatus.Playing, NativeAudio.status.value)
            assertEquals(layers, NativeAudio.layers.value)
            assertEquals(next.copy(transitioning = true), NativeAudio.pending.value)

            engineMessage(service, "station-committed", next.revision)
            nextExpiry.run()
            assertEquals(incumbent.id, NativeAudio.station.value.id)
            assertEquals(NativeAudioStatus.Playing, NativeAudio.status.value)
            assertEquals(layers, NativeAudio.layers.value)
            assertNull(NativeAudio.pending.value)
        }

    @Test
    fun stopDuringCommitRevokesWatchdogAndLateAcknowledgment() =
        withCommitWatchdog { service, _, candidate, expire ->
            service.onStartCommand(Intent(NativeAudio.STOP), 0, 1)
            expire.run()
            engineMessage(service, "station-committed", candidate.revision)
            assertEquals(NativeAudioStatus.Idle, NativeAudio.status.value)
            assertTrue(NativeAudio.layers.value.isEmpty())
            assertNull(NativeAudio.pending.value)
        }

    /** A fresh detached service starts at document token zero. Seed the focus
     * request for cleanup without requesting system focus or creating a WebView. */
    private fun withCommitWatchdog(
        test: (NativeAudioService, NativeStation, NativeStationPending, Runnable) -> Unit,
    ) = withDetachedService { service, context ->
        val (incumbent, target) = NativeStationCatalog.read(context).filter { it.playable }.take(2)
        val active = stationRequest(NativeAudio.allocateRequestRevision(), incumbent, false)
        val candidate = NativeStationPending(target.id, true, NativeAudio.allocateRequestRevision())
        setServiceField(service, "audio", context.getSystemService(AudioManager::class.java))
        setServiceField(service, "focus", AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).build())
        setServiceField(service, "ownsFocusRequest", true)
        (serviceField(service, "session") as MediaSession).isActive = true
        setServiceField(service, "activeStation", active)
        NativeAudio.publish(NativeAudioStatus.Playing)
        NativeAudio.publishStation(incumbent.id, NativeAudioStatus.Playing)
        NativeAudio.publishLayers(mapOf(
            NativeMixSound.WhiteNoise to NativeMixLayer(NativeAudio.allocateRequestRevision(), NativeMixPhase.Playing),
        ))
        test(service, incumbent, candidate, authorizeStation(service, target, candidate))
    }

    /** Capture the actual delayed authorization callback on the main thread. */
    private fun authorizeStation(
        service: NativeAudioService,
        target: NativeStation,
        candidate: NativeStationPending,
    ): Runnable {
        val request = stationRequest(candidate.revision, target, candidate.savedOnly)
        val callbacks = mutableListOf<Pair<Long, Runnable>>()
        val handler = object : Handler(Looper.getMainLooper()) {
            override fun sendMessageAtTime(message: Message, uptimeMillis: Long): Boolean {
                callbacks.add(uptimeMillis to checkNotNull(message.callback))
                return true
            }
        }
        setServiceField(service, "mainThread", handler)
        setServiceField(service, "stationRequest", request)
        setServiceField(service, "stationDispatched", true)
        NativeAudio.publishPending(candidate)
        val before = SystemClock.uptimeMillis()
        engineMessage(service, "station-ready", candidate.revision)
        val (deadline, expire) = callbacks.single()
        assertTrue(deadline in (before + 10_000L)..(SystemClock.uptimeMillis() + 10_000L))
        assertEquals(candidate.copy(transitioning = true), NativeAudio.pending.value)
        assertEquals(request, serviceField(service, "authorizedCommit"))
        return expire
    }

    private fun engineMessage(service: NativeAudioService, result: String, revision: Int) {
        NativeAudioService::class.java.getDeclaredMethod("handleEngineMessage", Int::class.javaPrimitiveType!!,
            String::class.java).apply { isAccessible = true }.invoke(service, 0, "$result:0:$revision")
    }

    private fun serviceField(service: NativeAudioService, name: String): Any? =
        NativeAudioService::class.java.getDeclaredField(name).apply { isAccessible = true }.get(service)

    /** Seed only the service's actual command and acknowledgment state, without
     * acquiring focus, starting its foreground service, or launching audio. */
    private fun withDetachedService(test: (NativeAudioService, Context) -> Unit) {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.runOnMainSync {
            val context = instrumentation.targetContext
            val priorPending = NativeAudio.pending.value
            val priorStation = NativeAudio.station.value
            val priorStatus = NativeAudio.status.value
            val priorLayers = NativeAudio.layers.value
            val service = NativeAudioService()
            ContextWrapper::class.java.getDeclaredMethod("attachBaseContext", Context::class.java).apply {
                isAccessible = true
            }.invoke(service, context)
            val session = MediaSession(context, "Station ownership regression")
            try {
                setServiceField(service, "session", session)
                NativeAudio.publishLayers(emptyMap())
                test(service, context)
            } finally {
                session.release()
                NativeAudio.publishPending(priorPending)
                NativeAudio.publishStation(priorStation.id, priorStation.status, priorStation.title)
                NativeAudio.publish(priorStatus)
                NativeAudio.publishLayers(priorLayers)
            }
        }
    }

    private fun stationRequest(revision: Int, station: NativeStation, savedOnly: Boolean): Any =
        NativeAudioService::class.java.declaredClasses.single { it.simpleName == "StationRequest" }
            .getDeclaredConstructor(Int::class.javaPrimitiveType!!, NativeStation::class.java,
                Boolean::class.javaPrimitiveType!!).apply { isAccessible = true }.newInstance(revision, station, savedOnly)

    private fun setServiceField(service: NativeAudioService, name: String, value: Any?) {
        NativeAudioService::class.java.getDeclaredField(name).apply { isAccessible = true }.set(service, value)
    }

    @Test
    fun reselectionDuringCommitFollowsTheActualIncumbentAndLatestIntent() {
        val state = NativeStationReselection()
        val a = NativeStationSelection("A", savedOnly = true)
        val b = NativeStationSelection("B", savedOnly = false)
        val c = NativeStationSelection("C", savedOnly = false)
        assertTrue(state.defer(a, "A", authorizedId = "B"))
        assertNull("Canceled B leaves A active; no new preparation", state.resolve(a))
        assertTrue(state.defer(a, "A", authorizedId = "B"))
        assertEquals("B committed before its cancel; A must be selected again", a, state.resolve(b))
        assertNull(state.resolve(b))
        assertTrue(state.defer(a, "A", authorizedId = "B"))
        assertFalse(state.defer(c, "A", authorizedId = "B"))
        assertNull("C superseded the deferred A request", state.resolve(b))
        assertTrue(state.defer(a, "A", authorizedId = "B"))
        state.clear()
        assertNull("Stop or Pause must discard deferred playback", state.resolve(b))

        assertTrue(state.defer(a, "A", "B"))
        assertTrue(state.defer(b, "A", "B"))
        assertNull("A→B→A→B resolves to the committed B without replay", state.resolve(b))
        assertTrue(state.defer(a, "A", "B"))
        assertTrue(state.defer(b, "A", "B"))
        assertEquals("If the earlier B was canceled, select B again", b, state.resolve(a))
        assertFalse(state.defer(c, "A", "B"))
        assertTrue(state.defer(b, "A", "B"))
        assertNull("A→B→C→B avoids duplicate active B", state.resolve(b))
        assertFalse(state.defer(c, "A", "B"))
        assertTrue(state.defer(b, "A", "B"))
        assertEquals(b, state.resolve(a))
        assertFalse(state.defer(a, "A", null))

        assertFalse(state.defer(c, null, "B"))
        assertTrue(state.defer(b, null, "B"))
        assertTrue("The first authorized station still owns deferred work", state.hasDeferred)
        assertEquals("B→C→B with no incumbent replays B if its first authorization was canceled", b, state.resolve(null))
        assertFalse(state.hasDeferred)
        assertFalse(state.defer(c, null, "B"))
        assertTrue(state.defer(b, null, "B"))
        assertNull("B→C→B with no incumbent resolves the first successful B", state.resolve(b))
        assertFalse(state.hasDeferred)

        val savedB = NativeStationSelection("B", savedOnly = true)
        assertTrue(state.defer(savedB, "A", "B"))
        assertEquals("Connected B committed; the newer saved-only request still needs preparation", savedB, state.resolve(b))
        assertTrue(state.defer(savedB, "A", "B"))
        assertNull("Saved-only B already committed", state.resolve(savedB))
    }
}
