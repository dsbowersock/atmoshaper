package com.atmoshaper.app

import android.content.Context
import android.os.SystemClock
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import org.json.JSONObject
import java.util.UUID

internal enum class ClockAccessStatus(val key: String) {
    Verified("verified"), Expired("expired"), Rollback("clock"), Missing("missing"),
    Invalid("invalid"), Unavailable("unavailable"), NoGrant("no-grant"),
}

/** Capabilities from the fixed packaged verifier. Selection and styles never
 * carry a grant, and expiration of a subscription leaves ownership intact. */
@ConsistentCopyVisibility
internal data class ClockBackgroundAccess private constructor(
    val status: ClockAccessStatus,
    val paidThrough: Long?,
    val clockValidAfter: Long?,
    val ownedIds: Set<String>,
    val issuedAt: Long? = null,
    private val elapsedDeadline: Long? = null,
) {
    fun current(wall: Long, elapsed: Long, highWater: Long, expiredTerm: Long?): ClockBackgroundAccess {
        if (paidThrough == null) return this
        val next = when {
            status == ClockAccessStatus.Expired || paidThrough == expiredTerm || wall >= paidThrough ||
                (elapsedDeadline != null && elapsed >= elapsedDeadline) -> ClockAccessStatus.Expired
            wall < maxOf(highWater - 60_000L, checkNotNull(clockValidAfter)) -> ClockAccessStatus.Rollback
            else -> ClockAccessStatus.Verified
        }
        return if (next == status) this else copy(status = next)
    }

    val hasPremiumBackgrounds: Boolean
        get() = status == ClockAccessStatus.Verified && paidThrough != null &&
            elapsedDeadline != null && SystemClock.elapsedRealtime() < elapsedDeadline &&
            System.currentTimeMillis() in checkNotNull(clockValidAfter) until paidThrough

    fun nextCheckDelay(wall: Long, elapsed: Long): Long =
        if (status == ClockAccessStatus.Verified && paidThrough != null && elapsedDeadline != null) {
            minOf(paidThrough - wall, elapsedDeadline - elapsed, 1000L).coerceAtLeast(1L)
        } else 1000L

    companion object {
        val unavailable = ClockBackgroundAccess(ClockAccessStatus.Unavailable, null, null, emptySet())
        private val backgroundId = Regex("[a-z0-9-]{1,100}")
        private const val maxSafeInteger = 9_007_199_254_740_991L

        fun decode(message: String): ClockBackgroundAccess {
            require(message.length <= 14_000)
            val json = JSONObject(message)
            require(json.keys().asSequence().toSet() == setOf("status", "issuedAt", "paidThrough", "clockValidAfter", "ownedIds"))
            fun timestamp(key: String): Long? = json.get(key).let {
                when (it) {
                    JSONObject.NULL -> null
                    is Int, is Long -> (it as Number).toLong().also { value -> require(value in 1..maxSafeInteger) }
                    else -> throw IllegalArgumentException("Invalid access timestamp")
                }
            }
            val status = ClockAccessStatus.entries.first { it.key == json.get("status") }
            val issuedAt = timestamp("issuedAt")
            val paidThrough = timestamp("paidThrough")
            val clockValidAfter = timestamp("clockValidAfter")
            val ids = json.getJSONArray("ownedIds")
            require(ids.length() <= 128)
            val ownedIds = (0 until ids.length()).map {
                (ids.get(it) as String).also { id -> require(backgroundId.matches(id)) }
            }.toSet()
            require(ownedIds.size == ids.length())
            when (status) {
                ClockAccessStatus.Verified -> require(issuedAt != null && clockValidAfter != null && (paidThrough != null || ownedIds.isNotEmpty()))
                ClockAccessStatus.Expired, ClockAccessStatus.Rollback -> require(issuedAt != null && clockValidAfter != null && paidThrough != null)
                ClockAccessStatus.NoGrant -> require(issuedAt != null && clockValidAfter != null && paidThrough == null && ownedIds.isEmpty())
                else -> require(issuedAt == null && clockValidAfter == null && paidThrough == null && ownedIds.isEmpty())
            }
            require(paidThrough == null || paidThrough > checkNotNull(issuedAt))
            val elapsedDeadline = paidThrough?.let { SystemClock.elapsedRealtime() + (it - System.currentTimeMillis()).coerceAtLeast(0L) }
            return ClockBackgroundAccess(status, paidThrough, clockValidAfter, ownedIds, issuedAt, elapsedDeadline)
        }
    }
}

/** Only the trusted legacy entry signals changes. Each generation cancels an
 * outstanding export before a new result can be applied, including on resume.
 * Native clock observations only tighten signed access. Durable evidence lets
 * those guards survive cold starts without writing to the WebView receipt. */
internal object ClockBackgroundAccessChanges {
    private const val clockEvidence = "clock-background-time"
    private const val receiptTime = "receipt-issued-at"
    private const val lastSeen = "last-seen"
    private const val expired = "expired-term"
    data class Generation(val serial: Long = 0, val mutating: Boolean = false)
    val changes = MutableStateFlow(Generation())

    private val activeOwners = mutableSetOf<MutationOwner>()

    /** One packaged document owns its in-flight mutations. Closing it unblocks an
     * exact store read, retaining clock evidence when the outcome is unknown. */
    class MutationOwner {
        val documentId = UUID.randomUUID().toString()
        private val prefix = "$documentId:"
        private var latest = 0L
        private var active = 0L
        private var closed = false

        fun receive(message: String) {
            if (closed || message.length > prefix.length + 48 || !message.startsWith(prefix)) return
            val event = message.substring(prefix.length)
            val status = event.substringBefore(':')
            val sequence = event.substringAfter(':', "").toLongOrNull() ?: return
            when {
                (status == "replacing" || status == "removing") && sequence > latest -> {
                    latest = sequence
                    active = sequence
                    activeOwners.add(this)
                    invalidate()
                }
                active == 0L || sequence != active -> Unit
                status == "removed" || status == "replaced" || status == "replace-failed" -> release()
                // A failed Forget keeps the current document free-only until it
                // retries or closes. A later visit can verify the committed record.
                status == "remove-failed" -> Unit
            }
        }

        fun close() {
            closed = true
            release()
        }

        private fun release() {
            active = 0L
            if (activeOwners.remove(this)) invalidate()
        }
    }

    private fun invalidate() {
        changes.value = Generation(changes.value.serial + 1, activeOwners.isNotEmpty())
    }

    private fun evidence(context: Context) = context.getSharedPreferences(clockEvidence, Context.MODE_PRIVATE)

    class ClockGuard(context: Context) {
        private val preferences = evidence(context)
        private var generation = preferences.getLong(receiptTime, 0L)
        private var persistedSeen = if (generation > 0L) preferences.getLong(lastSeen, 0L) else 0L
        private var highWater = persistedSeen
        private var expiredTerm = if (generation > 0L) preferences.getLong(expired, 0L).takeIf { it > 0L } else null

        fun evaluate(snapshot: ClockBackgroundAccess, wall: Long, elapsed: Long): ClockBackgroundAccess {
            val issuedAt = snapshot.issuedAt
            if (issuedAt == null) {
                // Only an exact, stable read of missing authority can retire
                // the generation. Invalid or unavailable exports are ambiguous.
                if (snapshot.status == ClockAccessStatus.Missing &&
                    (generation != 0L || preferences.contains(lastSeen) || preferences.contains(expired))) resetEvidence(0L)
                return snapshot
            }
            if (issuedAt < generation) return ClockBackgroundAccess.unavailable
            if (issuedAt > generation) resetEvidence(issuedAt)
            val checked = snapshot.current(wall, elapsed, highWater, expiredTerm)
            if (checked.status == ClockAccessStatus.Verified && checked.paidThrough != null) {
                highWater = maxOf(highWater, wall)
                if (highWater >= persistedSeen + 30_000L) {
                    preferences.edit().putLong(lastSeen, highWater).apply()
                    persistedSeen = highWater
                }
            } else if (checked.status == ClockAccessStatus.Expired && checked.paidThrough != expiredTerm) {
                expiredTerm = checkNotNull(checked.paidThrough)
                preferences.edit().putLong(expired, checkNotNull(expiredTerm)).apply()
            }
            return checked
        }

        /** A newer signed challenge response starts its own clock history,
         * even if the old receipt had precisely the same paid-through date. */
        private fun resetEvidence(issuedAt: Long) {
            generation = issuedAt
            persistedSeen = 0L
            highWater = 0L
            expiredTerm = null
            preferences.edit().putLong(receiptTime, issuedAt).remove(lastSeen).remove(expired).apply()
        }
    }
}

/** Retry only ambiguous exporter failures while the current reader still owns
 * the resumed receipt generation. Exact signed or missing results are final. */
internal suspend fun readClockBackgroundAccessWithRetry(
    read: suspend () -> ClockBackgroundAccess?,
    wait: suspend (Long) -> Unit = ::delay,
): ClockBackgroundAccess {
    val backoff = listOf(250L, 1_000L, 2_500L)
    for (attempt in 0..backoff.size) {
        currentCoroutineContext().ensureActive()
        val snapshot = try {
            read()
        } catch (error: CancellationException) {
            throw error
        } catch (_: RuntimeException) {
            null
        }
        currentCoroutineContext().ensureActive()
        if (snapshot != null && snapshot.status != ClockAccessStatus.Unavailable) return snapshot
        if (attempt < backoff.size) wait(backoff[attempt])
    }
    return ClockBackgroundAccess.unavailable
}

@Composable
internal fun rememberClockBackgroundAccess(activity: HomeActivity): ClockBackgroundAccess {
    var access by remember(activity) { mutableStateOf(ClockBackgroundAccess.unavailable) }
    LaunchedEffect(activity) {
        activity.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            ClockBackgroundAccessChanges.changes.collectLatest { generation ->
                access = ClockBackgroundAccess.unavailable
                if (generation.mutating) return@collectLatest
                try {
                    val guard = ClockBackgroundAccessChanges.ClockGuard(activity)
                    var snapshot = readClockBackgroundAccessWithRetry(read = {
                        readPackagedExport(activity, PackagedExport.BackgroundAccess, ClockBackgroundAccess::decode)
                    })
                    while (true) {
                        // The generation can advance before collectLatest handles cancellation.
                        if (ClockBackgroundAccessChanges.changes.value != generation) return@collectLatest
                        val wall = System.currentTimeMillis()
                        val elapsed = SystemClock.elapsedRealtime()
                        snapshot = guard.evaluate(snapshot, wall, elapsed)
                        access = snapshot
                        delay(snapshot.nextCheckDelay(wall, elapsed))
                    }
                } catch (error: CancellationException) {
                    throw error
                } catch (_: RuntimeException) {
                    // A broken WebView or clock evidence store cannot block free Clock.
                } finally {
                    access = ClockBackgroundAccess.unavailable
                }
            }
        }
    }
    return access
}

internal fun ClockBackgroundAccess.denialMessage(): Int = when (status) {
    ClockAccessStatus.Expired -> R.string.clock_background_access_expired
    ClockAccessStatus.Rollback -> R.string.clock_background_access_clock
    ClockAccessStatus.Invalid -> R.string.clock_background_access_invalid
    ClockAccessStatus.NoGrant, ClockAccessStatus.Verified -> R.string.clock_background_access_not_included
    else -> R.string.clock_background_locked
}
