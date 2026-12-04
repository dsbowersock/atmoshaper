// @ts-check

/** Escapes public catalog and practice copy before including it in an HTML document. */
export function escapeBookingHtml(/** @type {string} */ value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;")
}

/**
 * Builds a self-contained snippet for an already-authorized canonical public booking path.
 * The fallback is available to visitors whose site or browser blocks iframes.
 * @param {string} origin The browser origin serving the booking site.
 * @param {string} bookingPath The published /book path.
 * @param {string} name The public practice or practitioner name.
 */
export function publicBookingEmbedCode(origin, bookingPath, name) {
  const embedUrl = escapeBookingHtml(origin + bookingPath.replace("/book/", "/api/booking-embed/"))
  const bookingUrl = escapeBookingHtml(origin + bookingPath)
  return [
    `<iframe src="${embedUrl}" title="${escapeBookingHtml(`Book with ${name}`)}" referrerpolicy="no-referrer" sandbox="allow-forms allow-popups allow-popups-to-escape-sandbox" style="width:100%;height:40rem;border:0;"></iframe>`,
    `<p><a href="${bookingUrl}" target="_blank" rel="noopener noreferrer">Open online booking</a></p>`,
  ].join("\n")
}
