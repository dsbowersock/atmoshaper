// The pinned Tone modules register their processor source strings at import
// time. Export the same registry that Tone normally places in a runtime Blob.
import 'tone/build/esm/component/filter/FeedbackCombFilter.worklet.js'
import 'tone/build/esm/effect/BitCrusher.worklet.js'
import { getWorkletGlobalScope } from 'tone/build/esm/core/worklet/WorkletGlobalScope.js'

export default getWorkletGlobalScope()
