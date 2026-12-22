/** Website playback uses its existing streaming runtime. The native compiler
 * substitutes the same lifecycle contract backed by committed device packs. */
export { startGenerativeFmPiece, prewarmGenerativeFmPiece, setGenerativeFmPieceVolume } from "./generative-fm-runtime"

/** The live web generator can prepare independently of its audible schedule. */
export const supportsPreparedStationPlayback = true
