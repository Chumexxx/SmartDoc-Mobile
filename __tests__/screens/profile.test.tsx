/** Profile on the phone: account details, medical profile, hospital access, security and privacy. */
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { openAs, settle } from '../support/render';
import { apiError, respond, useGeneratedApi } from '../support/api';
import { me, testPassword } from '../support/factories';

const patient = me('PATIENT', { id: 'p-1', firstName: 'Ada', lastName: 'Eze' });
const press = (name: RegExp | string) => fireEvent.press(screen.getByRole('button', { name }));
const type = (label: RegExp | string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);
let alert: jest.SpyInstance;
beforeEach(() => {
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => alert.mockRestore());

const profileData = { dateOfBirth: null, sex: null, bloodGroup: 'O+', genotype: null, heightCm: null, weightKg: null, state: null, lga: null, emergencyContactName: null, emergencyContactPhone: null, preferredHospitalId: 'h-1', allergies: [{ id: 'al-1', substance: 'Penicillin', reaction: 'Rash' }], medications: [], conditions: [] };

describe('account', () => {
  it('saves name and phone', async () => {
    useGeneratedApi();
    const saved = respond('patch', '/api/v1/me', { ...patient, firstName: 'Adaeze' });
    await openAs(patient, '/profile');
    await type('First name', 'Adaeze');
    await type('Phone number', '+2348031234567');
    await press('Save');
    await waitFor(() => expect(saved[0]?.body).toEqual({ firstName: 'Adaeze', lastName: 'Eze', phone: '+2348031234567' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('', 'Saved'));
  });

  it('a validation error from the server is shown', async () => {
    useGeneratedApi();
    respond('patch', '/api/v1/me', apiError('Use international format, e.g. +2348012345678'), 400);
    await openAs(patient, '/profile');
    await type('Phone number', '0803');
    await press('Save');
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/international format/)));
  });
});

describe('medical profile', () => {
  it('saves only the fields that were filled in, with numbers as numbers', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/patient-profile', profileData);
    const saved = respond('patch', '/api/v1/me/patient-profile', profileData);
    await openAs(patient, '/profile');
    await press('Medical profile');
    await type(await screen.findByLabelText('Genotype').then(() => 'Genotype'), 'AS');
    await type('Height (cm)', '170');
    await type('Weight (kg)', '64.5');
    await press('Save');
    await waitFor(() => expect(saved[0]?.body).toEqual({ genotype: 'AS', heightCm: 170, weightKg: 64.5 }));
  });

  it('adds and removes an allergy', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/patient-profile', profileData);
    const added = respond('post', '/api/v1/me/patient-profile/allergies', { id: 'al-2', substance: 'Sulfa', reaction: null }, 201);
    const removed = respond('delete', '/api/v1/me/patient-profile/allergies/:id', null, 204);
    await openAs(patient, '/profile');
    await press('Medical profile');
    expect(await screen.findByText('Penicillin — Rash')).toBeTruthy();
    await type('e.g. Penicillin', 'Sulfa');
    const allergies = screen.getAllByRole('button', { name: 'Add' })[0]!;
    await fireEvent.press(allergies);
    await waitFor(() => expect(added[0]?.body).toEqual({ substance: 'Sulfa' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Penicillin — Rash' }));
    await waitFor(() => expect(removed[0]?.params.id).toBe('al-1'));
  });
});

describe('hospital access', () => {
  it('lists hospitals with access, withdraws one, and grants a new one from search', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/patient-profile', profileData);
    respond('get', '/api/v1/me/consents', [{ id: 'c-1', hospitalId: 'h-1', hospitalName: 'Lagos General', scope: 'FULL_RECORD', grantedAt: '2026-11-01T09:00:00Z', revokedAt: null }]);
    respond('get', '/api/v1/hospitals', [{ id: 'h-2', name: 'Ikeja Clinic', state: 'Lagos', city: 'Ikeja', specialties: [], emergencyServices: true, consultationFeeKobo: 300000 }]);
    const revoked = respond('delete', '/api/v1/me/consents/:id', null, 204);
    const granted = respond('post', '/api/v1/me/consents', { id: 'c-2' }, 201);
    await openAs(patient, '/profile');
    await press('Hospital access');
    expect(await screen.findByText('Lagos General')).toBeTruthy();
    expect(screen.getByText('Preferred')).toBeTruthy();
    await press('Withdraw');
    await waitFor(() => expect(revoked[0]?.params.id).toBe('c-1'));
    await type('Search', 'Ikeja');
    await settle(400);
    await screen.findByText('Ikeja Clinic');
    await press('Only consultations sent to them');
    await waitFor(() => expect(granted[0]?.body).toEqual({ hospitalId: 'h-2', scope: 'ENCOUNTERS_ONLY' }));
  });
});

describe('security', () => {
  it('changes the password (other devices are signed out)', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/auth/mfa', { enabled: false, enabledAt: null, recoveryCodesLeft: 0, required: false, recommended: true });
    const changed = respond('post', '/api/v1/auth/password/change', { ok: true });
    await openAs(patient, '/profile');
    await press('Security');
    const button = await screen.findByRole('button', { name: 'Change password' });
    expect(button).toBeDisabled();
    await type('Current password', testPassword('old'));
    await type('New password', testPassword('new'));
    await fireEvent.press(button);
    await waitFor(() => expect(changed[0]?.body).toEqual({ currentPassword: testPassword('old'), newPassword: testPassword('new') }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('', expect.stringMatching(/other devices were signed out/i)));
  });

  it('turning two-step on opens its setup', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/auth/mfa', { enabled: false, enabledAt: null, recoveryCodesLeft: 0, required: false, recommended: true });
    respond('post', '/api/v1/auth/mfa/setup', { secret: 'S', otpauthUrl: 'otpauth://totp/x?secret=S' });
    await openAs(patient, '/profile');
    await press('Security');
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn on' }));
    await waitFor(() => expect(screen).toHavePathname('/mfa-setup'));
  });

  it('new recovery codes need the password and a current code', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/auth/mfa', { enabled: true, enabledAt: '2026-11-01T09:00:00Z', recoveryCodesLeft: 2, required: false, recommended: true });
    const made = respond('post', '/api/v1/auth/mfa/recovery-codes', { recoveryCodes: ['NEW11-AAAAA'] });
    await openAs(me('DOCTOR'), '/profile');
    await press('Security');
    await fireEvent.press(await screen.findByRole('button', { name: 'Get new recovery codes' }));
    const create = await screen.findByRole('button', { name: 'Create new codes' });
    expect(create).toBeDisabled();
    await type('Your password', testPassword());
    await type('Code from your authenticator app', '123456');
    await fireEvent.press(create);
    await waitFor(() => expect(made[0]?.body).toMatchObject({ password: testPassword(), code: '123456' }));
    expect(await screen.findByText(/NEW11-AAAAA/)).toBeTruthy();
  });

  it('turning two-step off is not offered when the role requires it', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/auth/mfa', { enabled: true, enabledAt: '2026-11-01T09:00:00Z', recoveryCodesLeft: 8, required: true, recommended: true });
    await openAs(me('DOCTOR'), '/profile');
    await press('Security');
    expect(await screen.findByText(/requires two-step verification for your role/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Turn off' })).toBeNull();
  });
});

describe('privacy', () => {
  it('shows who viewed the records', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/access-log', [{ at: '2026-11-30T09:00:00Z', action: 'patient.read', description: 'Opened your record', actorName: 'Dr Musa Bello', actorRole: 'DOCTOR' }]);
    await openAs(patient, '/profile');
    await press('Privacy & data');
    expect(await screen.findByText(/Dr Musa Bello/)).toBeTruthy();
  });

  it('deleting the account needs the password and typing DELETE, then signs out', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/delete-account', { canDelete: true, blockedReason: null, needsSecondFactor: false, soleAdminOf: [], hospitals: [], openConsultations: 0 });
    const deleted = respond('post', '/api/v1/me/delete-account', { ok: true, hospitalsClosed: 0 });
    respond('post', '/api/v1/auth/logout', { ok: true });
    await openAs(patient, '/profile');
    await press('Privacy & data');
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete my account' }));
    await screen.findByLabelText('Your password'); // the sheet loads what deletion would affect first
    const confirm = screen.getAllByRole('button', { name: 'Delete my account' }).at(-1)!;
    await type('Your password', testPassword());
    expect(confirm).toBeDisabled();
    await type('Type "DELETE" to confirm', 'DELETE');
    await fireEvent.press(confirm);
    await waitFor(() => expect(deleted[0]?.body).toMatchObject({ password: testPassword(), confirm: 'DELETE' }));
    await waitFor(() => expect(screen).toHavePathname('/welcome'));
  });
});

describe('doctors', () => {
  it('go on and off duty from their profile', async () => {
    useGeneratedApi();
    const duty = respond('post', '/api/v1/doctors/me/duty', { ok: true });
    await openAs(me('DOCTOR', { doctor: { mdcnLicenseNumber: 'MDCN/1', specialty: null, verificationStatus: 'VERIFIED', onDuty: false } }), '/profile');
    await fireEvent(await screen.findByLabelText('On duty'), 'valueChange', true);
    await waitFor(() => expect(duty[0]?.body).toEqual({ onDuty: true }));
  });
});
