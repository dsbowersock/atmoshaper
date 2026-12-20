# Installed Android music measurement companion

The native companion exercises the actual installed Compose Music and Downloads controls, and reads the service-owned audio output in the debug WebView. It uses a disposable local Android emulator. The physical listening and interruption campaign remains a separate acceptance step.

## Prepare an isolated fixture

1. Create a new disposable API 36 AVD for this campaign. Use a known emulator serial and unique AVD name. Build the ordinary matching debug preview with `npm run android:build` and retain its `output/android/build-proof.json`, APK, and source revision. Do not use a Clock fixture or a device with owner data.
2. Start the new AVD with a local authenticated gRPC audio endpoint. For example, use `emulator -avd AtmoShaper_Music_Performance_API36 -port 5558 -grpc 8558 -grpc-use-token -no-snapshot`. Check Android's boot-completed property and the exact returned AVD name. The emulator restricts token-authenticated gRPC to localhost. Preserve the emulator discovery registration (`$XDG_RUNTIME_DIR/avd/running/pid_*.ini`) privately. The process registration contains the authenticated gRPC token and emulator identity.
3. Install the matching debug preview only on the newly created synthetic AVD. After verifying its AVD name, mark it as the disposable music fixture by writing `disposable music performance fixture` to `/data/local/tmp/atmoshaper-music-performance-fixture` using that exact serial. The measurement script checks the online emulator serial, the exact AVD name, the marker, the build proof, and the installed base APK SHA-256 before changing the fixture. It does not install APKs itself.
4. Provide a unique output directory under ignored `output/` or `/tmp` and an accurate profile description covering emulator system image, host conditions, display, connection and workload. The runner refuses an existing directory. No credentials or owner-device information belong in the receipt.

Example connected smoke (short duration for harness verification):

```bash
npm run music:performance:native -- \
  --serial emulator-5558 --avd AtmoShaper_Music_Performance_API36 \
  --station generative-fm-aisatsana --condition fresh-cold \
  --profile api36-reference-25mbps --bandwidth-mbps 25 --latency-ms 40 \
  --duration 10 --attempts 1 --output output/music-native-smoke \
  --apk-source-revision "$(git rev-parse HEAD)" \
  --grpc-port 8558 --grpc-registration "$XDG_RUNTIME_DIR/avd/running/pid_<emulator-pid>.ini"
```

Use `--adb` when the SDK is not at the path in `ANDROID_HOME`. `--apk` and `--proof` may select a matching prepared artifact and proof. The APK digest is verified against the installed bytes. The separately supplied source revision identifies the build source. Run durations are seconds after the first observed non-silent station probe and are extended from the observed output signal when PCM capture is configured. Use `--duration 1800` for the full station run and `--duration 5400` for the selected long stress runs. `--attempts 20` produces independent numbered startup records. Each trial remains an open disposition until review and listening.

### Cache and download conditions

- `fresh-cold` force-stops and clears app data on the dedicated fixture before each attempt. This removes any retained station samples and downloads from this disposable fixture.
- `cached-media` records an unavailable condition because the current native Java media interception deliberately returns `Cache-Control: no-store`.
- `warm-replay` primes the actual station and uses Stop/Play. A report records whether the service audio document's identity was retained; a newly constructed service cannot establish same-context replay cache timing.
- `downloaded-cold` enters Downloads, selects the station, requires verified Ready offline, collects the pack's selected metadata, then force-stops the app and disables Wi-Fi and mobile data in airplane mode before Play saved audio.
- `downloaded-warm` uses the same verified pack and offline setup, then primes and replays in the same app session while tracking whether the audio service survives Stop.
- Add `--download-if-missing` only when the fixture should obtain the station pack through the real Download UI. Without it, the fixture must already have the selected verified download. Download conditions preserve the fixture's existing verified pack.

Use the `--bandwidth-mbps` values 25, 5 and 1 with measured/configured `--latency-ms` for online emulator network screening. The runner records emulator network status. The emulator console shaping is an engineering control. Confirm the resulting network rates independently when comparing target profiles. Without shaping, the receipt identifies an uncontrolled profile. Network and playback settings are restored/retired after the run on the synthetic fixture; the shaping control returns to full/none.

## Evidence interpretation

- `run.json` records source revision, exact verified APK digest, supplied build revision, Android and WebView versions, station inventory entry, profile, settings, verified downloaded pack metadata when applicable, and each attempt. Each attempt JSON contains readiness and first non-silent waveform observation, an input dispatch/return bracket, service document identity, observed CDP resources, app memory/CPU snapshots and Android player-start state. Since CDP attaches after Play, timings are observed upper bounds. The service native Java media fetches can hide transfer sizes and early timing. Module, decode, render, read and exact network counters remain unavailable at this seam.
- The authenticated emulator gRPC stream captures stereo signed 16-bit PCM at 48 kHz from the emulated device. The WAV is the raw signal for analysis and listening. The `.packets.ndjson` sidecar preserves the capture timestamp, arrival time and frame range for every packet. The JSON records per-window peak, squared sum, maximum adjacent delta, threshold-crossing and clipping counts. Earliest/latest first-signal timing uses the Play dispatch bracket and the packet timestamp uncertainty. Packet capture gaps can stem from the emulator stream itself and must be distinguished from playback gaps. A threshold crossing is a candidate first signal, and quiet output/opening rests require listening and calibration. Reject contaminated pre-Play capture.
- Without `--grpc-port`, the existing output probe and Android started-player state provide activity evidence. Continuous waveform, exact onset and discontinuity acceptance remain open. If gRPC produces no frames, fails, or has capture gaps, preserve the incomplete evidence and resolve the capture path before using it to certify quality.
- Physical output routes, call interruptions, Bluetooth/earphone disconnection, concurrent Clock/visualizer/mixer workloads and human listening are separate acceptance evidence. Automated waveform flags require listening and musical disposition. The synthetic runner intentionally does not drive a physical device or claim speaker audibility. The current standalone native runner is an isolated station test; workload composition must be operated and documented separately until automated native workload coverage is added.

For a listening excerpt, retain the original capture and document any uniform gain applied to a derivative. Emulated output can be heavily attenuated, so increasing the level of signed 16-bit PCM can accentuate quantization. Use the raw capture for automated analysis and a physical device for audible quality acceptance.

## December 20 installed harness verification

The exact-source API 36 debug APK from runtime revision `1db51ec5821753f26dc1b6b63fd7b078cc54e587` passed the named Android build and lint, with APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`. The existing Little Bells generator played through the actual native controls, and each current run observed the foreground service and a started Android audio player.

| Smoke condition | Observed readiness upper bound | First emulator PCM signal bracket | PCM after first signal |
| --- | ---: | ---: | ---: |
| Connected, emulator console 25 Mbps and 40 ms | 4.308 s | 9.762–9.805 s | 5.10 s |
| Verified downloaded pack with cold airplane-mode restart | 0.600 s | 2.722–2.764 s | 5.15 s |
| Verified downloaded Stop/Play replay in airplane mode | 0.386 s | 2.528–2.569 s | 12.16 s |

The two offline runs used the verified 1,201,099-byte pack. No public media resource entries were observed in either offline playback capture. Stop recreated the service WebView before the replay, so a same-audio-context warm-cache result remains outstanding. Each of the three current captures contained output PCM and packet receipts, with no observed clipped samples or packet gaps greater than 50 ms. The brief engineering runs establish the harness entry points and capture transport. They leave the approved percentile, long-duration, concurrent-workload, musical-quality and physical-device acceptance open. The exact build proof, raw PCM and packet receipts are retained locally in the ignored campaign evidence directory. The emulator is shut down with its fixture data preserved.
