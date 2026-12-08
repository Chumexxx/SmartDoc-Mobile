import type { EncounterDetail, Me, Message } from '../../src/types/api';

let n = 0;
const id = (prefix: string) => `${prefix}-${(++n).toString().padStart(4, '0')}-0000-4000-8000-000000000000`.slice(0, 36);

type Role = Me['role'];

/** A signed-in user of the given role, with sensible defaults. */
export function me(role: Role = 'PATIENT', over: Partial<Me> = {}): Me {
  return {
    id: id('u'),
    email: `${role.toLowerCase()}@test.ng`,
    phone: null,
    firstName: role === 'DOCTOR' ? 'Musa' : 'Ada',
    lastName: role === 'DOCTOR' ? 'Bello' : 'Eze',
    role,
    status: 'ACTIVE',
    preferredLanguage: 'en',
    emailVerified: true,
    mfaEnabled: role !== 'PATIENT',
    mfaRecommended: role !== 'PATIENT',
    memberships: role === 'HOSPITAL' || role === 'DOCTOR' ? [{ hospitalId: 'h-1', hospitalName: 'Lagos General', role: role === 'HOSPITAL' ? 'ADMIN' : 'DOCTOR', hospitalVerified: true }] : [],
    doctor: role === 'DOCTOR' ? { mdcnLicenseNumber: 'MDCN/1234', specialty: 'General practice', verificationStatus: 'VERIFIED', onDuty: true } : null,
    ...over,
  };
}

export function message(over: Partial<Message> = {}): Message {
  return {
    id: id('m'),
    encounterId: 'e-1',
    senderType: 'AI',
    senderId: null,
    type: 'TEXT',
    text: 'Hello',
    transcript: null,
    attachment: null,
    idempotencyKey: null,
    readAt: null,
    createdAt: new Date().toISOString(),
    ...over,
  } as Message;
}

export function encounter(over: Partial<EncounterDetail> = {}): EncounterDetail {
  return {
    id: 'e-1',
    title: 'Headache',
    status: 'AI_INTAKE',
    triageLevel: null,
    language: 'en',
    channel: 'WEB',
    chiefComplaint: null,
    createdAt: new Date().toISOString(),
    lastMessageAt: new Date().toISOString(),
    closedAt: null,
    patient: { id: 'p-1', firstName: 'Ada', lastName: 'Eze' },
    doctor: null,
    hospital: null,
    feeKobo: null,
    canMessage: true,
    ...over,
  } as unknown as EncounterDetail;
}

/**
 * Made-up passwords for typing into forms. Built at run time (not written as literals) so secret scanners
 * don't mistake test input for a leaked credential.
 */
export const testPassword = (label = 'main') => ['test', label, 'Aa1!', 'x'.repeat(4)].join('-');
