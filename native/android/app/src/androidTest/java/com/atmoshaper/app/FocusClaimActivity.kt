package com.atmoshaper.app

import android.app.Activity
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Bundle
import android.os.Process
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** The separate instrumentation APK supplies an actual foreground audio-focus
 * claimant. It obtains focus without playing sound or mutating the media store. */
class FocusClaimActivity : Activity() {
    private lateinit var audio: AudioManager
    private lateinit var request: AudioFocusRequest
    private lateinit var status: TextView
    private var holdsFocus = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        audio = getSystemService(AudioManager::class.java)
        request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build())
            .setOnAudioFocusChangeListener { }
            .build()
        status = TextView(this)
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(TextView(context).apply { text = "Claimant UID: ${Process.myUid()}" })
            addView(status)
            addView(Button(context).apply {
                text = "Claim focus"
                setOnClickListener {
                    holdsFocus = audio.requestAudioFocus(request) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
                    status.text = if (holdsFocus) "Focus granted" else "Focus denied"
                }
            })
            addView(Button(context).apply {
                text = "Release focus"
                setOnClickListener { releaseFocus() }
            })
        })
    }

    private fun releaseFocus() {
        if (holdsFocus) audio.abandonAudioFocusRequest(request)
        holdsFocus = false
        status.text = "Focus released"
    }

    override fun onDestroy() {
        releaseFocus()
        super.onDestroy()
    }
}
