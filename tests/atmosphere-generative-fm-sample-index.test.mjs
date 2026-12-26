import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  assertGenerativeFmSampleIndex,
  fetchGenerativeFmSampleIndex,
  normalizeSampleGroups,
  selectGenerativeFmSampleWarmupUrls,
  selectGenerativeFmPlaybackSampleIndex,
} from "../lib/atmosphere/generative-fm-sample-index.js"

const observableStreamsSampleGroups = [
  ["observable-streams__vsco2-piano-mf", "vsco2-piano-mf"],
  ["observable-streams__vsco2-violin-arcvib", "vsco2-violin-arcvib"],
  ["observable-streams__sso-cor-anglais", "sso-cor-anglais"],
]

describe("Generative.fm sample-index helpers", () => {
  it("loads only Animalia score-reachable ordinals without modifying the verified pack index", () => {
    const index = Object.freeze({
      whales: Object.freeze(["source-first", "source-next"]),
      "animalia-chordata__whales-dryer": Object.freeze(["dry-first", "dry-next"]),
      "animalia-chordata__whales-wetter": Object.freeze(["wet-first", "wet-next"]),
    })
    const playable = selectGenerativeFmPlaybackSampleIndex("animalia-chordata", index)
    assert.deepEqual(playable, {
      whales: ["source-first"],
      "animalia-chordata__whales-dryer": ["dry-first"],
      "animalia-chordata__whales-wetter": ["wet-first"],
    })
    assert.deepEqual(index.whales, ["source-first", "source-next"])
    assert.equal(index["animalia-chordata__whales-wetter"].length, 2)
    assert.equal(selectGenerativeFmPlaybackSampleIndex("pinwheels", index), index)
    assert.deepEqual(selectGenerativeFmPlaybackSampleIndex("animalia-chordata", { whales: index.whales }), { whales: ["source-first"] })
  })

  it("loads only Zed's selected noise ordinal and preserves every prepared pad note", () => {
    const pad = Object.freeze({ C3: "pad-c3", G4: "pad-g4" })
    const noise = Object.freeze(Array.from({ length: 11 }, (_, i) => `noise-${i}`))
    const index = Object.freeze({ "zed__pad": pad, "zed__noise": noise })
    const playable = selectGenerativeFmPlaybackSampleIndex("zed", index)
    assert.deepEqual(playable["zed__noise"], [noise[0]])
    assert.equal(playable["zed__pad"], pad)
    assert.equal(index["zed__noise"], noise)
    assert.equal(noise.length, 11)
    assert.equal(selectGenerativeFmPlaybackSampleIndex("pinwheels", index), index)
    assert.deepEqual(selectGenerativeFmPlaybackSampleIndex("zed", { "zed__pad": pad }), { "zed__pad": pad })
    assert.deepEqual(selectGenerativeFmPlaybackSampleIndex("zed", {}), {})
  })

  it("delivers the Eyes Closed score's first glissando and all piano notes while preserving saved pack order", () => {
    const glissandi = Object.freeze(["first-glissando.wav", "second-glissando.wav", "third-glissando.wav"])
    const piano = Object.freeze({ C2: "piano-c2.wav", G2: "piano-g2.wav" })
    const packIndex = Object.freeze({ "dan-tranh-gliss-ps": glissandi, "vsco2-piano-mf": piano })

    const playbackIndex = selectGenerativeFmPlaybackSampleIndex("eyes-closed", packIndex)
    assert.deepEqual(playbackIndex["dan-tranh-gliss-ps"], ["first-glissando.wav"])
    assert.equal(playbackIndex["vsco2-piano-mf"], piano)
    assert.equal(packIndex["dan-tranh-gliss-ps"], glissandi)
    assert.equal(packIndex["dan-tranh-gliss-ps"].length, 3)
    assert.equal(selectGenerativeFmPlaybackSampleIndex("pinwheels", packIndex), packIndex)
    assert.deepEqual(selectGenerativeFmSampleWarmupUrls({
      sampleIndex: playbackIndex,
      sampleGroups: ["dan-tranh-gliss-ps", "vsco2-piano-mf"],
    }), ["first-glissando.wav", "piano-c2.wav", "piano-g2.wav"])
  })

  it("delivers only the first source or prepared Lullaby textures while retaining both complete pack alternatives", () => {
    for (const prefix of ["", "lullaby__"]) {
      const birds = Object.freeze(["bird-first.wav", "bird-next.wav"])
      const explosions = Object.freeze(["explosion-first.wav", "explosion-next.wav"])
      const piano = Object.freeze({ C3: "piano-c3.wav", G3: "piano-g3.wav" })
      const index = Object.freeze({ [prefix + "birds"]: birds, [prefix + "explosion"]: explosions, "vsco2-piano-mf": piano })
      const playback = selectGenerativeFmPlaybackSampleIndex("lullaby", index)
      assert.deepEqual(playback, { [prefix + "birds"]: ["bird-first.wav"], [prefix + "explosion"]: ["explosion-first.wav"], "vsco2-piano-mf": piano })
      assert.equal(playback["vsco2-piano-mf"], piano)
      assert.equal(index[prefix + "birds"], birds)
      assert.equal(index[prefix + "explosion"], explosions)
      assert.equal(selectGenerativeFmPlaybackSampleIndex("ritual", index), index)
    }
  })

  it("projects only Stream of Consciousness's first stir ordinal, retaining every direct percussion choice and pack byte reference", () => {
    const index = Object.freeze({
      "snare-brush-stir": Object.freeze(["source-first", "source-second"]),
      "stream-of-consciousness__snare-brush-stir": Object.freeze(["prepared-first", "prepared-second"]),
      "snare-brush-hit-p": Object.freeze(["hit-first", "hit-second"]),
      "ride-brush-p": Object.freeze(["ride-first", "ride-second"]),
      "stream-of-consciousness__vsco2-piano-mf-reverse": Object.freeze({ C3: "reverse-c3" }),
    })
    const played = selectGenerativeFmPlaybackSampleIndex("stream-of-consciousness", index)
    assert.deepEqual(played["snare-brush-stir"], ["source-first"])
    assert.deepEqual(played["stream-of-consciousness__snare-brush-stir"], ["prepared-first"])
    assert.equal(played["snare-brush-hit-p"], index["snare-brush-hit-p"])
    assert.equal(played["ride-brush-p"], index["ride-brush-p"])
    assert.equal(played["stream-of-consciousness__vsco2-piano-mf-reverse"], index["stream-of-consciousness__vsco2-piano-mf-reverse"])
    assert.deepEqual(index["snare-brush-stir"], ["source-first", "source-second"])
    assert.deepEqual(index["stream-of-consciousness__snare-brush-stir"], ["prepared-first", "prepared-second"])
    assert.equal(selectGenerativeFmPlaybackSampleIndex("pinwheels", index), index)
  })

  it("accepts the hosted Observable Streams source-key sample index", () => {
    const sampleIndex = assertGenerativeFmSampleIndex({
      "vsco2-piano-mf": {
        C2: "https://media.massagelab.app/piano-c2.wav",
      },
      "vsco2-violin-arcvib": {
        G4: "https://media.massagelab.app/violin-g4.wav",
      },
      "sso-cor-anglais": {
        C4: "https://media.massagelab.app/oboe-c4.wav",
      },
    }, observableStreamsSampleGroups)

    assert.equal(sampleIndex["sso-cor-anglais"].C4, "https://media.massagelab.app/oboe-c4.wav")
  })

  it("accepts rendered instrument names when a cached rendered index is supplied", () => {
    const sampleIndex = assertGenerativeFmSampleIndex({
      "observable-streams__vsco2-piano-mf": ["cached-piano-render.wav"],
      "observable-streams__vsco2-violin-arcvib": ["cached-violin-render.wav"],
      "observable-streams__sso-cor-anglais": ["cached-oboe-render.wav"],
    }, observableStreamsSampleGroups)

    assert.deepEqual(sampleIndex["observable-streams__vsco2-piano-mf"], ["cached-piano-render.wav"])
  })

  it("rejects missing required package sample groups", () => {
    assert.throws(
      () => assertGenerativeFmSampleIndex({
        "vsco2-piano-mf": { C2: "piano.wav" },
        "vsco2-violin-arcvib": { G4: "violin.wav" },
      }, observableStreamsSampleGroups),
      /observable-streams__sso-cor-anglais or sso-cor-anglais/,
    )
  })

  it("loads JSON with browser cache-aware semantics before validating required instruments", async () => {
    const requests = []
    const sampleIndex = await fetchGenerativeFmSampleIndex({
      sampleIndexUrl: "https://media.massagelab.app/sample-index.json",
      sampleGroups: observableStreamsSampleGroups,
      fetchImpl: async (url, init) => {
        requests.push({ url, init })
        return Response.json({
          "vsco2-piano-mf": { C2: "piano.wav" },
          "vsco2-violin-arcvib": { G4: "violin.wav" },
          "sso-cor-anglais": { C4: "oboe.wav" },
        })
      },
    })

    assert.equal(sampleIndex["sso-cor-anglais"].C4, "oboe.wav")
    assert.equal(requests[0].url, "https://media.massagelab.app/sample-index.json")
    assert.equal(requests[0].init.cache, "default")
    assert.equal(requests[0].init.headers.Accept, "application/json")
  })

  it("allows callers to force a metadata reload when bypassing browser cache is needed", async () => {
    const requests = []
    await fetchGenerativeFmSampleIndex({
      sampleIndexUrl: "https://media.massagelab.app/sample-index.json",
      sampleGroups: observableStreamsSampleGroups,
      cacheMode: "reload",
      fetchImpl: async (url, init) => {
        requests.push({ url, init })
        return Response.json({
          "vsco2-piano-mf": { C2: "piano.wav" },
          "vsco2-violin-arcvib": { G4: "violin.wav" },
          "sso-cor-anglais": { C4: "oboe.wav" },
        })
      },
    })

    assert.equal(requests[0].init.cache, "reload")
  })

  it("surfaces hosted sample-index HTTP failures", async () => {
    await assert.rejects(
      () => fetchGenerativeFmSampleIndex({
        sampleIndexUrl: "https://media.massagelab.app/sample-index.json",
        sampleGroups: observableStreamsSampleGroups,
        fetchImpl: async () => new Response("not found", { status: 404 }),
      }),
      /HTTP 404 for https:\/\/media\.massagelab\.app\/sample-index\.json/,
    )
  })

  it("normalizes string and fallback-array sample group declarations", () => {
    assert.deepEqual(normalizeSampleGroups([
      "solo-instrument",
      ["rendered", "source", ""],
      [],
    ]), [
      ["solo-instrument"],
      ["rendered", "source"],
    ])
  })

  it("selects bounded warmup URLs from the first usable sample group candidate", () => {
    assert.deepEqual(selectGenerativeFmSampleWarmupUrls({
      sampleGroups: [
        ["rendered-piano", "source-piano"],
        "pad",
        ["missing", "fallback"],
      ],
      sampleIndex: {
        "rendered-piano": ["https://media.massagelab.app/rendered-c4.opus", "https://media.massagelab.app/rendered-e4.opus"],
        "source-piano": { C4: "https://media.massagelab.app/source-c4.opus" },
        pad: {
          C3: "https://media.massagelab.app/pad-c3.opus",
          G3: "https://media.massagelab.app/pad-g3.opus",
        },
        fallback: ["https://media.massagelab.app/fallback-c4.opus"],
      },
      maxUrls: 4,
    }), [
      "https://media.massagelab.app/rendered-c4.opus",
      "https://media.massagelab.app/rendered-e4.opus",
      "https://media.massagelab.app/pad-c3.opus",
      "https://media.massagelab.app/pad-g3.opus",
    ])
  })
})
