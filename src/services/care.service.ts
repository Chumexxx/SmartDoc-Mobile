import { api, shareAuthenticatedFile, uploadFile, type LocalFile } from '../api/http';
import { unwrap } from '../api/errors';
import type { Body, Json, Query } from '../types/api';

/** Consultations (patients and the doctor on them). */
export const encountersService = {
  start: async (body: Body<'/api/v1/encounters', 'post'>) => unwrap(await api.POST('/api/v1/encounters', { body })),
  list: async (query: Query<'/api/v1/encounters', 'get'> = {}) => unwrap(await api.GET('/api/v1/encounters', { params: { query } })),
  get: async (id: string) => unwrap(await api.GET('/api/v1/encounters/{id}', { params: { path: { id } } })),
  messages: async (id: string, query: Query<'/api/v1/encounters/{id}/messages', 'get'> = {}) => unwrap(await api.GET('/api/v1/encounters/{id}/messages', { params: { path: { id }, query } })),
  sendText: async (id: string, text: string, idempotencyKey?: string) => unwrap(await api.POST('/api/v1/encounters/{id}/messages', { params: { path: { id } }, body: { text, idempotencyKey } })),
  /** Voice note, photo or video (multipart). */
  sendAttachment: (id: string, file: LocalFile, fields: Record<string, string>) => uploadFile<Json<'/api/v1/encounters/{id}/attachments', 'post'>>(`/api/v1/encounters/${id}/attachments`, file, fields),
  /** Which voice features the server has switched on (speech recognition for talking, natural voices for replies). */
  voice: async () => unwrap(await api.GET('/api/v1/encounters/voice')),
  /** A short-lived link to a reply read aloud. Throws ApiError SPEECH_UNAVAILABLE when there is no server voice. */
  speech: async (id: string, messageId: string) => unwrap(await api.POST('/api/v1/encounters/{id}/messages/{messageId}/speech', { params: { path: { id, messageId } } })),
  /** The language the assistant replies in for this consultation (the app itself stays in English). */
  setLanguage: async (id: string, language: 'en' | 'pcm' | 'yo' | 'ha' | 'ig') => unwrap(await api.POST('/api/v1/encounters/{id}/language', { params: { path: { id } }, body: { language } })),
  markRead: async (id: string) => unwrap(await api.POST('/api/v1/encounters/{id}/read', { params: { path: { id } } })),
  requestDoctor: async (id: string) => unwrap(await api.POST('/api/v1/encounters/{id}/request-doctor', { params: { path: { id } } })),
  close: async (id: string, reason?: string) => unwrap(await api.POST('/api/v1/encounters/{id}/close', { params: { path: { id } }, body: reason ? { reason } : {} })),
};

/** The doctor's side: queue, case sheet, prescriptions, calls, patient records. */
export const clinicalService = {
  queue: async () => unwrap(await api.GET('/api/v1/clinical/queue')),
  accept: async (id: string) => unwrap(await api.POST('/api/v1/clinical/encounters/{id}/accept', { params: { path: { id } } })),
  summary: async (id: string, regenerate = false) => unwrap(await api.GET('/api/v1/clinical/encounters/{id}/summary', { params: { path: { id }, query: { regenerate } } })),
  approveSummary: async (id: string, content: Body<'/api/v1/clinical/encounters/{id}/summary', 'put'>['content']) =>
    unwrap(await api.PUT('/api/v1/clinical/encounters/{id}/summary', { params: { path: { id } }, body: { content } })),
  overrideTriage: async (id: string, level: 'RED' | 'ORANGE' | 'YELLOW' | 'GREEN', rationale: string) =>
    unwrap(await api.POST('/api/v1/clinical/encounters/{id}/triage', { params: { path: { id } }, body: { level, rationale } })),

  issuePrescription: async (id: string, body: Body<'/api/v1/clinical/encounters/{id}/prescriptions', 'post'>) =>
    unwrap(await api.POST('/api/v1/clinical/encounters/{id}/prescriptions', { params: { path: { id } }, body })),
  encounterPrescriptions: async (id: string) => unwrap(await api.GET('/api/v1/clinical/encounters/{id}/prescriptions', { params: { path: { id } } })),
  myPrescriptions: async () => unwrap(await api.GET('/api/v1/clinical/prescriptions')),
  openPrescriptionPdf: (id: string) => shareAuthenticatedFile(`/api/v1/clinical/prescriptions/${id}/pdf`, `prescription-${id.slice(0, 8)}.pdf`, 'application/pdf'),
  revokePrescription: async (id: string) => unwrap(await api.POST('/api/v1/clinical/prescriptions/{id}/revoke', { params: { path: { id } } })),

  startCall: async (encounterId: string, type: 'AUDIO' | 'VIDEO') => unwrap(await api.POST('/api/v1/clinical/encounters/{id}/calls', { params: { path: { id: encounterId } }, body: { type } })),
  joinCall: async (callId: string) => unwrap(await api.POST('/api/v1/clinical/calls/{id}/join', { params: { path: { id: callId } } })),
  endCall: async (callId: string) => unwrap(await api.POST('/api/v1/clinical/calls/{id}/end', { params: { path: { id: callId } } })),
  /** Ask to record (your consent); the other person must agree before anything is recorded. */
  requestRecording: async (callId: string) => unwrap(await api.POST('/api/v1/clinical/calls/{id}/recording', { params: { path: { id: callId } } })),
  respondToRecording: async (callId: string, agree: boolean) => unwrap(await api.POST('/api/v1/clinical/calls/{id}/recording/respond', { params: { path: { id: callId } }, body: { agree } })),
  stopRecording: async (callId: string) => unwrap(await api.POST('/api/v1/clinical/calls/{id}/recording/stop', { params: { path: { id: callId } } })),

  myPatients: async (q?: string) => unwrap(await api.GET('/api/v1/clinical/patients', { params: { query: { q: q || undefined } } })),
  patientRecord: async (id: string) => unwrap(await api.GET('/api/v1/clinical/patients/{id}', { params: { path: { id } } })),
};

/** Doctors: duty, profile, directory, availability, and the hospitals they work at. */
export const doctorsService = {
  setDuty: async (onDuty: boolean) => unwrap(await api.POST('/api/v1/doctors/me/duty', { body: { onDuty } })),
  updateProfile: async (body: Body<'/api/v1/doctors/me', 'patch'>) => unwrap(await api.PATCH('/api/v1/doctors/me', { body })),
  directory: async (query: Query<'/api/v1/doctors', 'get'> = {}) => unwrap(await api.GET('/api/v1/doctors', { params: { query } })),
  availability: async (doctorId: string) => unwrap(await api.GET('/api/v1/doctors/{id}/availability', { params: { path: { id: doctorId } } })),
  addSlots: async (slots: { startsAt: string; endsAt: string }[]) => unwrap(await api.POST('/api/v1/doctors/me/availability', { body: { slots } })),
  removeSlot: async (id: string) => unwrap(await api.DELETE('/api/v1/doctors/me/availability/{id}', { params: { path: { id } } })),
  myHospitals: async () => unwrap(await api.GET('/api/v1/doctors/me/hospitals')),
  resign: async (hospitalId: string, reason?: string) => unwrap(await api.POST('/api/v1/doctors/me/hospitals/{hospitalId}/resign', { params: { path: { hospitalId } }, body: reason ? { reason } : {} })),
};

export const appointmentsService = {
  book: async (body: Body<'/api/v1/appointments', 'post'>) => unwrap(await api.POST('/api/v1/appointments', { body })),
  list: async (upcoming = true) => unwrap(await api.GET('/api/v1/appointments', { params: { query: { upcoming } } })),
  change: async (id: string, status: 'CANCELLED' | 'COMPLETED' | 'NO_SHOW') => unwrap(await api.PATCH('/api/v1/appointments/{id}', { params: { path: { id } }, body: { status } })),
};

export const paymentsService = {
  start: async (encounterId: string, callbackUrl?: string) => unwrap(await api.POST('/api/v1/payments/encounters/{id}', { params: { path: { id: encounterId } }, body: callbackUrl ? { callbackUrl } : {} })),
  check: async (reference: string) => unwrap(await api.GET('/api/v1/payments/{reference}', { params: { path: { reference } } })),
};

/** Follow-up care: medicine reminders and doctors' check-ins. */
export const followUpCareService = {
  medicines: async () => unwrap(await api.GET('/api/v1/me/medicines')),
  taken: async (reminderId: string) => unwrap(await api.POST('/api/v1/me/medicines/reminders/{id}/taken', { params: { path: { id: reminderId } } })),
  setReminders: async (prescriptionId: string, enabled: boolean) => unwrap(await api.POST('/api/v1/me/prescriptions/{id}/reminders', { params: { path: { id: prescriptionId } }, body: { enabled } })),
  myCheckIns: async () => unwrap(await api.GET('/api/v1/me/follow-ups')),
  answer: async (id: string, feeling: 'BETTER' | 'SAME' | 'WORSE', note?: string) =>
    unwrap(await api.POST('/api/v1/me/follow-ups/{id}/respond', { params: { path: { id } }, body: { feeling, note: note || undefined, channel: 'MOBILE' } })),
  schedule: async (encounterId: string, afterDays: number, note?: string) =>
    unwrap(await api.POST('/api/v1/clinical/encounters/{id}/follow-ups', { params: { path: { id: encounterId } }, body: { afterDays, note: note || undefined } })),
  forEncounter: async (encounterId: string) => unwrap(await api.GET('/api/v1/clinical/encounters/{id}/follow-ups', { params: { path: { id: encounterId } } })),
  cancel: async (id: string) => unwrap(await api.POST('/api/v1/clinical/follow-ups/{id}/cancel', { params: { path: { id } } })),
};
