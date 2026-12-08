/** Doctors, hospital administrators and SmartDoc administrators at work on the phone. */
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { openAs } from '../support/render';
import { respond, sampleResponse, useGeneratedApi } from '../support/api';
import { encounter, me, message } from '../support/factories';

const press = (name: RegExp | string) => fireEvent.press(screen.getByRole('button', { name }));
const type = (label: RegExp | string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);
let alert: jest.SpyInstance;
beforeEach(() => {
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => alert.mockRestore());

const doctor = me('DOCTOR', { id: 'd-1' });
const ID = '00000000-0000-4000-8000-0000000000e2';

describe('doctor: the queue', () => {
  const item = { encounterId: ID, handoffId: 'h-1', triageLevel: 'RED', slaDeadline: new Date().toISOString(), overdue: true, escalationCount: 1, waitingSince: new Date().toISOString(), chiefComplaint: 'Chest pain', title: 'Chest pain', language: 'pcm', patient: { firstName: 'Ada', ageYears: 34, sex: 'FEMALE' }, targetedToMyHospital: true };

  it('shows urgent and overdue cases; accepting opens the consultation', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/clinical/queue', [item]);
    const accepted = respond('post', '/api/v1/clinical/encounters/:id/accept', encounter({ id: ID, status: 'WITH_DOCTOR' }));
    await openAs(doctor, '/home');
    expect(await screen.findByText('Overdue')).toBeTruthy();
    expect(screen.getAllByText('Emergency').length).toBeGreaterThan(0);
    await press('Accept');
    await waitFor(() => expect(accepted[0]?.params.id).toBe(ID));
    await waitFor(() => expect(screen).toHavePathname(`/consultation/${ID}`));
  });

  it('if another doctor took the case first, the queue refreshes', async () => {
    useGeneratedApi();
    const queue = respond('get', '/api/v1/clinical/queue', () => [item]);
    respond('post', '/api/v1/clinical/encounters/:id/accept', { error: { code: 'CONFLICT', message: 'Another doctor has already accepted this case' } }, 409);
    await openAs(doctor, '/home');
    await screen.findByText('Overdue');
    const before = queue.length;
    await press('Accept');
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/already accepted/)));
    await waitFor(() => expect(queue.length).toBeGreaterThan(before));
  });

  it('goes on duty from the queue', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/clinical/queue', []);
    const duty = respond('post', '/api/v1/doctors/me/duty', { ok: true });
    await openAs(me('DOCTOR', { doctor: { mdcnLicenseNumber: 'M/1', specialty: null, verificationStatus: 'VERIFIED', onDuty: false } }), '/home');
    await fireEvent(await screen.findByLabelText('On duty'), 'valueChange', true);
    await waitFor(() => expect(duty[0]?.body).toEqual({ onDuty: true }));
  });
});

describe('doctor: the case sheet', () => {
  async function openCase() {
    useGeneratedApi();
    respond('get', '/api/v1/encounters/:id', encounter({ id: ID, status: 'WITH_DOCTOR', canMessage: true, doctor: { id: 'd-1', firstName: 'Musa', lastName: 'Bello', role: 'DOCTOR' } as never }));
    respond('get', '/api/v1/encounters/:id/messages', [message({ encounterId: ID, senderType: 'PATIENT', text: 'My chest hurts' })]);
    respond('post', '/api/v1/encounters/:id/read', { ok: true });
    respond('get', '/api/v1/clinical/encounters/:id/summary', { id: 's-1', approvedAt: null, content: { presenting_complaint: 'Chest pain', history_of_presenting_complaint: '2 hours', associated_symptoms: [], relevant_history: [], medications_and_remedies_taken: ['Paracetamol'], allergies: ['Penicillin'], red_flags: ['Radiating pain'], gaps: [], suggested_questions: [] } });
    respond('get', '/api/v1/clinical/encounters/:id/prescriptions', []);
    respond('get', '/api/v1/clinical/encounters/:id/follow-ups', []);
    await openAs(doctor, `/consultation/${ID}`);
    await press(await screen.findByText('Case').then(() => 'Case'));
    await screen.findByText('Handover note');
  }

  it('shows the AI handover note, with red flags and allergies', async () => {
    await openCase();
    expect(screen.getByText('Chest pain')).toBeTruthy();
    expect(screen.getByText('Radiating pain')).toBeTruthy();
    expect(screen.getByText('Penicillin')).toBeTruthy();
    expect(screen.getByText(/verify with the patient/i)).toBeTruthy();
  });

  it('issues a prescription with dose reminders', async () => {
    await openCase();
    const issued = respond('post', '/api/v1/clinical/encounters/:id/prescriptions', { id: 'rx-1' }, 201);
    expect(screen.getByRole('button', { name: 'Issue prescription' })).toBeDisabled();
    await type('Drug', 'Amoxicillin');
    await type('Dose', '500 mg');
    await type('Frequency', 'three times daily');
    await type('Days', '5');
    await press('3× a day');
    expect(screen.getByRole('button', { name: '3× a day' })).toBeSelected();
    await press('Issue prescription');
    await waitFor(() => expect(issued[0]?.body).toMatchObject({ items: [{ drugName: 'Amoxicillin', dose: '500 mg', frequency: 'three times daily', durationDays: 5, timesPerDay: 3 }] }));
  });

  it('changes the triage level with a reason', async () => {
    await openCase();
    const triage = respond('post', '/api/v1/clinical/encounters/:id/triage', { ok: true });
    await press('ORANGE');
    expect(screen.getByRole('button', { name: 'Save triage' })).toBeDisabled();
    await type('Reason', 'Pain on exertion');
    await press('Save triage');
    await waitFor(() => expect(triage[0]?.body).toEqual({ level: 'ORANGE', rationale: 'Pain on exertion' }));
  });

  it('schedules a follow-up check-in', async () => {
    await openCase();
    const scheduled = respond('post', '/api/v1/clinical/encounters/:id/follow-ups', { id: 'f-1' }, 201);
    await press('In 7 days');
    await type('Note for the patient (optional)', 'Is the pain gone?');
    await press('Schedule check-in');
    await waitFor(() => expect(scheduled[0]?.body).toEqual({ afterDays: 7, note: 'Is the pain gone?' }));
  });

  it('opens the full patient record', async () => {
    await openCase();
    await press('Open full patient record');
    await waitFor(() => expect(screen).toHavePathname('/patient/p-1'));
  });
});

describe('hospital administrators', () => {
  const admin = me('HOSPITAL', { memberships: [{ hospitalId: 'h-1', hospitalName: 'Lagos General', role: 'ADMIN', hospitalVerified: true }] });
  const member = (over: object = {}) => ({ userId: 'u-9', firstName: 'Musa', lastName: 'Bello', email: 'musa@test.ng', role: 'DOCTOR', active: true, you: false, joinedAt: '2026-11-01T09:00:00Z', leftAt: null, leftReason: null, doctor: { mdcnLicenseNumber: 'M/9', specialty: null, verificationStatus: 'PENDING', onDuty: false }, ...over });

  it('verifies a doctor’s licence', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/hospitals/:id/members', [member()]);
    respond('get', '/api/v1/hospitals/:id/invites', []);
    const decided = respond('post', '/api/v1/hospitals/:id/doctors/:userId/verification', { ok: true });
    await openAs(admin, '/team');
    await fireEvent.press(await screen.findByRole('button', { name: 'Verify licence' }));
    await waitFor(() => expect(decided[0]).toMatchObject({ params: { id: 'h-1', userId: 'u-9' }, body: { decision: 'VERIFIED' } }));
  });

  it('removing a doctor needs a reason', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/hospitals/:id/members', [member({ doctor: { mdcnLicenseNumber: 'M/9', specialty: null, verificationStatus: 'VERIFIED', onDuty: true } })]);
    respond('get', '/api/v1/hospitals/:id/invites', []);
    const revoked = respond('post', '/api/v1/hospitals/:id/members/:userId/revoke', { ok: true, requeued: 2 });
    await openAs(admin, '/team');
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove access' }));
    const confirm = (await screen.findAllByRole('button', { name: 'Remove access' })).at(-1)!;
    expect(confirm).toBeDisabled();
    await type('Reason', 'No longer works here');
    await fireEvent.press(confirm);
    await waitFor(() => expect(revoked[0]?.body).toMatchObject({ reason: 'No longer works here' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('', expect.stringMatching(/2 open consultation\(s\) went back to the queue/)));
  });

  it('invites a doctor', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/hospitals/:id/members', []);
    respond('get', '/api/v1/hospitals/:id/invites', []);
    const sent = respond('post', '/api/v1/hospitals/:id/invites', { id: 'inv-1' }, 201);
    await openAs(admin, '/team');
    await press(await screen.findByText('Invite').then(() => 'Invite'));
    await type('First name', 'Ngozi');
    await type('Last name', 'Okafor');
    await type('Email', 'ngozi@test.ng');
    await press('Send invitation');
    await waitFor(() => expect(sent[0]?.body).toMatchObject({ firstName: 'Ngozi', lastName: 'Okafor', email: 'ngozi@test.ng', role: 'DOCTOR' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('', 'Invitation sent'));
  });

  it('sets the consultation fee in naira (sent in kobo)', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/hospitals/:id/members', []);
    respond('get', '/api/v1/hospitals/:id/invites', []);
    respond('get', '/api/v1/hospitals/:id', { id: 'h-1', name: 'Lagos General', consultationFeeKobo: 500000, verificationStatus: 'VERIFIED' });
    const saved = respond('patch', '/api/v1/hospitals/:id', { id: 'h-1', name: 'Lagos General', consultationFeeKobo: 750000 });
    await openAs(admin, '/team');
    await press(await screen.findByText('Settings').then(() => 'Settings'));
    await type(await screen.findByLabelText('Fee (₦)').then(() => 'Fee (₦)'), '7500');
    await press('Save');
    await waitFor(() => expect(saved[0]?.body).toEqual({ consultationFeeKobo: 750000 }));
  });
});

describe('SmartDoc administrators', () => {
  const user = (over: object = {}) => ({ id: 'u-1', email: 'ada@test.ng', firstName: 'Ada', lastName: 'Eze', role: 'PATIENT', status: 'ACTIVE', mfaEnabled: false, lastLoginAt: null, createdAt: '2026-11-01T09:00:00Z', ...over });

  it('suspending a user needs a reason, which is recorded', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/admin/users', { total: 1, items: [user()] });
    const act = respond('post', '/api/v1/admin/users/:id/status', { ok: true });
    await openAs(me('ADMIN'), '/users');
    await fireEvent.press(await screen.findByRole('button', { name: 'Suspend' }));
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    await type('Reason (recorded in the audit log)', 'Abusive messages');
    await press('Confirm');
    await waitFor(() => expect(act[0]?.body).toEqual({ status: 'SUSPENDED', reason: 'Abusive messages' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('', 'Done — recorded in the audit log'));
  });

  it('only the super admin can make someone an admin; other admins are protected', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/admin/users', { total: 2, items: [user(), user({ id: 'u-2', role: 'ADMIN', firstName: 'Bola' })] });
    await openAs(me('ADMIN'), '/users');
    await screen.findByRole('button', { name: 'Suspend' });
    expect(screen.queryByRole('button', { name: 'Make admin' })).toBeNull();
    expect(screen.getByText('Super admin only')).toBeTruthy();
  });

  it('approves a hospital waiting for verification', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/admin/hospitals', [{ id: 'h-9', name: 'Ikeja Clinic', registrationNumber: 'LA/9', email: 'ikeja@test.ng', state: 'Lagos', verificationStatus: 'PENDING', createdAt: '2026-11-01T09:00:00Z', documentIds: [], registry: null }]);
    respond('get', '/api/v1/admin/doctors/pending', []);
    const decided = respond('post', '/api/v1/admin/hospitals/:id/verification', { ok: true });
    await openAs(me('ADMIN'), '/verify');
    await fireEvent.press(await screen.findByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(decided[0]).toMatchObject({ params: { id: 'h-9' }, body: { decision: 'VERIFIED' } }));
  });

  it('replies to a support request from the desk', async () => {
    useGeneratedApi();
    const ticket = sampleResponse('GET', '/api/v1/admin/support/tickets/t-1')!.body as Record<string, unknown>;
    respond('get', '/api/v1/admin/support/tickets/:id', { ...ticket, id: 't-1', status: 'OPEN', mergedIntoId: null });
    const replied = respond('post', '/api/v1/admin/support/tickets/:id/reply', { ok: true });
    await openAs(me('ADMIN', { id: 'a-1' }), '/desk/t-1');
    await type(await screen.findByLabelText(/write a reply/i).then(() => /write a reply/i), 'Refund issued.');
    await press('Send reply');
    await waitFor(() => expect(replied[0]?.body).toMatchObject({ body: 'Refund issued.' }));
  });
});
