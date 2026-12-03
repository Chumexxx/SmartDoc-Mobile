import { useQuery } from '@tanstack/react-query';
import { appointmentsService, clinicalService, doctorsService, encountersService, followUpCareService, paymentsService } from '../services/care.service';
import type { Body, Query } from '../types/api';
import { keys } from './keys';
import { useAction, type MutationOpts } from './mutation';
import { cached } from './offline';

// ─── Consultations ─────────────────────────────────────────────────────────

export const useEncounters = (query: Query<'/api/v1/encounters', 'get'>, key: unknown = query) =>
  useQuery({ queryKey: keys.encounters.list(key), queryFn: cached(keys.encounters.list(key), () => encountersService.list(query)) });
export const useEncounter = (id: string) => useQuery({ queryKey: keys.encounter(id), queryFn: cached(keys.encounter(id), () => encountersService.get(id)) });
export const useVoiceCapabilities = () => useQuery({ queryKey: keys.voice, queryFn: () => encountersService.voice(), staleTime: Infinity });
export const useMessages = (id: string) => useQuery({ queryKey: keys.messages(id), queryFn: cached(keys.messages(id), () => encountersService.messages(id, { limit: 200 })) });

export const useStartConsultation = (opts?: MutationOpts<Awaited<ReturnType<typeof encountersService.start>>, Body<'/api/v1/encounters', 'post'>>) =>
  useAction(encountersService.start, () => [keys.encounters.all], opts);
export const useRequestDoctor = (id: string, opts?: MutationOpts<unknown, void>) => useAction(() => encountersService.requestDoctor(id), () => [keys.encounter(id)], opts);
export const useCloseConsultation = (id: string, opts?: MutationOpts<unknown, void>) => useAction(() => encountersService.close(id), () => [keys.encounter(id), keys.encounters.all], opts);
export const usePayForConsultation = (id: string, opts?: MutationOpts<Awaited<ReturnType<typeof paymentsService.start>>, void>) =>
  useAction(() => paymentsService.start(id), () => [keys.encounter(id)], opts);
export const usePayment = (reference: string) => useQuery({ queryKey: keys.payment(reference), queryFn: () => paymentsService.check(reference), retry: 2, enabled: !!reference });

// ─── Doctors: queue and the case sheet ─────────────────────────────────────

export const useQueue = () => useQuery({ queryKey: keys.queue, queryFn: clinicalService.queue, refetchInterval: 30_000 });
export const useAcceptCase = (opts?: MutationOpts<Awaited<ReturnType<typeof clinicalService.accept>>, string>) =>
  useAction(clinicalService.accept, (id) => [keys.encounter(id), keys.queue, keys.encounters.all], opts);
export const useSummary = (encounterId: string) => useQuery({ queryKey: keys.summary(encounterId), queryFn: () => clinicalService.summary(encounterId) });
export const useRegenerateSummary = (encounterId: string) => useAction(() => clinicalService.summary(encounterId, true), () => [keys.summary(encounterId)]);
export const useApproveSummary = (encounterId: string, opts?: MutationOpts<unknown, Parameters<typeof clinicalService.approveSummary>[1]>) =>
  useAction((content) => clinicalService.approveSummary(encounterId, content), () => [keys.summary(encounterId)], opts);
export const useOverrideTriage = (encounterId: string, opts?: MutationOpts<unknown, { level: 'RED' | 'ORANGE' | 'YELLOW' | 'GREEN'; rationale: string }>) =>
  useAction((v) => clinicalService.overrideTriage(encounterId, v.level, v.rationale), () => [keys.encounter(encounterId), keys.summary(encounterId)], opts);
export const useEncounterPrescriptions = (encounterId: string) => useQuery({ queryKey: keys.encounterPrescriptions(encounterId), queryFn: () => clinicalService.encounterPrescriptions(encounterId) });
export const useIssuePrescription = (encounterId: string, opts?: MutationOpts<unknown, Body<'/api/v1/clinical/encounters/{id}/prescriptions', 'post'>>) =>
  useAction((body) => clinicalService.issuePrescription(encounterId, body), () => [keys.encounterPrescriptions(encounterId), keys.prescriptions], opts);
export const useStartCall = (encounterId: string, opts?: MutationOpts<Awaited<ReturnType<typeof clinicalService.startCall>>, 'AUDIO' | 'VIDEO'>) =>
  useAction((type) => clinicalService.startCall(encounterId, type), () => [], opts);

export const useMyPatients = (q: string) => useQuery({ queryKey: keys.myPatients(q), queryFn: () => clinicalService.myPatients(q) });
export const usePatientRecord = (id: string) => useQuery({ queryKey: keys.patientRecord(id), queryFn: () => clinicalService.patientRecord(id) });
export const usePrescriptions = () => useQuery({ queryKey: keys.prescriptions, queryFn: cached(keys.prescriptions, clinicalService.myPrescriptions) });

// ─── Doctors: duty, availability, hospitals ────────────────────────────────

export const useSetDuty = (opts?: MutationOpts<unknown, boolean>) => useAction(doctorsService.setDuty, () => [keys.queue], opts);
export const useDoctors = () => useQuery({ queryKey: keys.doctors, queryFn: () => doctorsService.directory() });
export const useSlots = (doctorId: string) => useQuery({ queryKey: keys.slots(doctorId), queryFn: () => doctorsService.availability(doctorId), enabled: !!doctorId });
export const useAddSlots = (doctorId: string, opts?: MutationOpts<unknown, { startsAt: string; endsAt: string }[]>) => useAction(doctorsService.addSlots, () => [keys.slots(doctorId)], opts);
export const useRemoveSlot = (doctorId: string, opts?: MutationOpts<unknown, string>) => useAction(doctorsService.removeSlot, () => [keys.slots(doctorId)], opts);
export const useMyHospitals = () => useQuery({ queryKey: keys.myHospitals, queryFn: doctorsService.myHospitals });
export const useResignHospital = (opts?: MutationOpts<Awaited<ReturnType<typeof doctorsService.resign>>, { hospitalId: string; reason?: string }>) =>
  useAction((v) => doctorsService.resign(v.hospitalId, v.reason), () => [keys.myHospitals, keys.me, keys.queue], opts);

// ─── Appointments ──────────────────────────────────────────────────────────

export const useAppointments = () => useQuery({ queryKey: keys.appointments, queryFn: cached(keys.appointments, () => appointmentsService.list(true)) });
export const useBookAppointment = (opts?: MutationOpts<unknown, Body<'/api/v1/appointments', 'post'>>) => useAction(appointmentsService.book, () => [keys.appointments, keys.slotsAll], opts);
export const useChangeAppointment = (opts?: MutationOpts<unknown, { id: string; status: 'CANCELLED' | 'COMPLETED' | 'NO_SHOW' }>) =>
  useAction((v) => appointmentsService.change(v.id, v.status), () => [keys.appointments, keys.slotsAll], opts);

// ─── Follow-up care ────────────────────────────────────────────────────────
export const useMedicines = () => useQuery({ queryKey: keys.medicines, queryFn: cached(keys.medicines, followUpCareService.medicines) });
export const useMarkTaken = (opts?: MutationOpts<unknown, string>) => useAction(followUpCareService.taken, () => [keys.medicines], opts);
export const useSetReminders = (opts?: MutationOpts<unknown, { prescriptionId: string; enabled: boolean }>) =>
  useAction((v) => followUpCareService.setReminders(v.prescriptionId, v.enabled), () => [keys.medicines, keys.prescriptions], opts);
export const useCheckIns = () => useQuery({ queryKey: keys.checkIns, queryFn: followUpCareService.myCheckIns });
export const useAnswerCheckIn = (opts?: MutationOpts<Awaited<ReturnType<typeof followUpCareService.answer>>, { id: string; feeling: 'BETTER' | 'SAME' | 'WORSE'; note?: string }>) =>
  useAction((v) => followUpCareService.answer(v.id, v.feeling, v.note), () => [keys.checkIns], opts);
export const useEncounterFollowUps = (encounterId: string) => useQuery({ queryKey: keys.encounterFollowUps(encounterId), queryFn: () => followUpCareService.forEncounter(encounterId) });
export const useScheduleFollowUp = (encounterId: string, opts?: MutationOpts<unknown, { afterDays: number; note?: string }>) =>
  useAction((v) => followUpCareService.schedule(encounterId, v.afterDays, v.note), () => [keys.encounterFollowUps(encounterId)], opts);
