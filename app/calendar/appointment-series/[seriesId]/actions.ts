"use server"

import { submitAppointmentSeriesChange, type SeriesChangeState } from "../../actions/appointment-series-management"

/** The route binds the practice, series and selected appointment to the submitted operation. */
export async function changeAppointmentSeriesAction(
  practiceId: string, seriesId: string, appointmentId: string, _previous: SeriesChangeState, formData: FormData,
) {
  return submitAppointmentSeriesChange(practiceId, seriesId, appointmentId, formData)
}
