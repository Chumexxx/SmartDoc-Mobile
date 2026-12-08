/** Follow-up care (medicines, check-ins) and asking SmartDoc for help, on the phone. */
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { openAs, renderApp, settle } from '../support/render';
import { apiError, formFields, respond, useGeneratedApi } from '../support/api';
import { media } from '../support/native';
import { me } from '../support/factories';

const patient = me('PATIENT', { id: 'p-1' });
const press = (name: RegExp | string) => fireEvent.press(screen.getByRole('button', { name }));
const type = (label: RegExp | string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);
let alert: jest.SpyInstance;
beforeEach(() => {
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => alert.mockRestore());

const past = new Date(Date.now() - 2 * 3600_000).toISOString();
const future = new Date(Date.now() + 6 * 3600_000).toISOString();
const course = (over: object = {}) => ({
  prescriptionId: 'rx-1', doctor: 'Dr Musa Bello', issuedAt: past, remindersEnabled: true, adherence: { due: 2, taken: 1 },
  items: [{ id: 'i-1', name: 'Amoxicillin 500 mg', instructions: 'After food', remaining: 5, doses: [{ id: 'd-1', dueAt: past, takenAt: past }, { id: 'd-2', dueAt: past, takenAt: null }, { id: 'd-3', dueAt: future, takenAt: null }] }],
  ...over,
});

describe('medicines', () => {
  it('shows each dose: taken, due (tap “I took it”), and upcoming', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/medicines', [course()]);
    const taken = respond('post', '/api/v1/me/medicines/reminders/:id/taken', { ok: true });
    await openAs(patient, '/medicines');
    expect(await screen.findByText('Amoxicillin 500 mg')).toBeTruthy();
    expect(screen.getByText('1 of 2 doses taken')).toBeTruthy();
    expect(screen.getByText('5 doses left')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /I took it/ }));
    await waitFor(() => expect(taken[0]?.params.id).toBe('d-2'));
  });

  it('reminders can be switched off for a course', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/medicines', [course()]);
    const set = respond('post', '/api/v1/me/prescriptions/:id/reminders', { ok: true });
    await openAs(patient, '/medicines');
    await fireEvent(await screen.findByLabelText('Dose reminders'), 'valueChange', false);
    await waitFor(() => expect(set[0]).toMatchObject({ params: { id: 'rx-1' }, body: { enabled: false } }));
  });

  it('with nothing prescribed it says so', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/medicines', []);
    await openAs(patient, '/medicines');
    expect(await screen.findByText(/no reminders yet/i)).toBeTruthy();
  });
});

describe('check-ins', () => {
  const checkIn = { id: 'f-1', encounterId: 'e-1', note: 'Is the fever gone?', dueAt: past, sentAt: past };

  it('a waiting check-in shows on Home and opens the answer screen', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/follow-ups', [checkIn]);
    await openAs(patient, '/home');
    await fireEvent.press(await screen.findByRole('button', { name: /your doctor asked how you're feeling/i }));
    await waitFor(() => expect(screen).toHavePathname('/check-in/f-1'));
    expect(await screen.findByText('Is the fever gone?')).toBeTruthy();
  });

  it('“Better” tells the doctor and returns home', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/follow-ups', [checkIn]);
    const answered = respond('post', '/api/v1/me/follow-ups/:id/respond', { ok: true, encounterId: null });
    await openAs(patient, '/check-in/f-1');
    const send = await screen.findByRole('button', { name: 'Send' });
    expect(send).toBeDisabled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Better' }));
    expect(screen.getByRole('radio', { name: 'Better' })).toBeChecked();
    await type('Anything to add? (optional)', 'Fever is gone');
    await fireEvent.press(send);
    await waitFor(() => expect(answered[0]?.body).toEqual({ feeling: 'BETTER', note: 'Fever is gone', channel: 'MOBILE' }));
    await waitFor(() => expect(screen).toHavePathname('/home'));
  });

  it('“Worse” warns about emergencies and opens a new consultation', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/follow-ups', [checkIn]);
    respond('post', '/api/v1/me/follow-ups/:id/respond', { ok: true, encounterId: 'e-9' });
    await openAs(patient, '/check-in/f-1');
    await fireEvent.press(await screen.findByRole('radio', { name: 'Worse' }));
    expect(screen.getByText(/call 112/i)).toBeTruthy();
    await press('Send');
    await waitFor(() => expect(screen).toHavePathname('/consultation/e-9'));
    expect(alert).toHaveBeenCalledWith('We opened a consultation', expect.any(String));
  });

  it('an answered check-in says so', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/me/follow-ups', []);
    await openAs(patient, '/check-in/f-1');
    expect(await screen.findByText(/already been answered/i)).toBeTruthy();
  });
});

const info = {
  contact: { email: 'help@smartdoc.ng', phone: '+234', whatsapp: '+234', hours: '24/7', address: 'Lagos', dataProtectionEmail: 'dpo@smartdoc.ng' },
  emergencyNotice: 'Call 112',
  categories: [
    { key: 'PAYMENT', label: 'Payments & refunds', hint: 'Charges and refunds', context: ['payment'] },
    { key: 'ACCOUNT', label: 'My account', hint: 'Signing in', context: [] },
  ],
  responseHours: { URGENT: 1, HIGH: 4, NORMAL: 24, LOW: 48 },
};

describe('asking for help', () => {
  it('says what is missing instead of sending, then sends with the chosen payment and a screenshot', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/support/info', info);
    respond('get', '/api/v1/support/context', { consultations: [], payments: [{ id: 'pay-1', amountKobo: 500000, status: 'SUCCESS', createdAt: past, reference: 'r' }] });
    respond('post', '/api/v1/support/check', { emergency: false, notice: null });
    const uploaded = respond('post', '/api/v1/support/attachments', { id: 'att-1' }, 201);
    const opened = respond('post', '/api/v1/support/tickets', { id: 't-1', reference: 'SD-AAAA11', emergency: false }, 201);
    await openAs(patient, '/support/new');
    await press('Send request');
    expect(alert).toHaveBeenCalledWith('Almost there', expect.stringMatching(/what it is about.*subject of at least 4 characters \(0\/4\).*what happened.*Screenshots are optional/));
    expect(opened).toHaveLength(0);

    await press('Payments & refunds');
    await fireEvent.press(await screen.findByRole('button', { name: /₦5,000/ }));
    await type('Subject', 'Charged twice');
    await type('Details', 'I paid two times for one consultation');
    media.nextPick = { uri: 'file:///receipt.jpg', mimeType: 'image/jpeg', type: 'image', fileName: 'receipt.jpg' };
    await press('Attach a screenshot');
    await waitFor(() => expect(uploaded).toHaveLength(1));
    expect(await screen.findByText(/receipt\.jpg/)).toBeTruthy();
    await press('Send request');
    await waitFor(() => expect(opened[0]?.body).toEqual({ category: 'PAYMENT', subject: 'Charged twice', message: 'I paid two times for one consultation', paymentId: 'pay-1', attachmentIds: ['att-1'] }));
    await waitFor(() => expect(screen).toHavePathname('/support/t-1'));
  });

  it('warns when the message sounds like a medical emergency', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/support/info', info);
    respond('post', '/api/v1/support/check', { emergency: true, notice: 'Call 112 or go to the nearest emergency department.' });
    await openAs(patient, '/support/new');
    await type('Details', 'my husband has chest pain and cannot breathe');
    await settle(600);
    expect(await screen.findByText(/this sounds urgent/i)).toBeTruthy();
  });

  it('replies in a request, marks it solved, and rates the help', async () => {
    useGeneratedApi();
    const base = { id: 't-1', reference: 'SD-AAAA11', subject: 'Refund', status: 'WAITING_ON_USER', priority: 'NORMAL', category: 'PAYMENT', categoryLabel: 'Payments & refunds', createdAt: past, sla: { state: 'waiting_on_you', dueAt: null, message: 'Waiting for your reply' }, messages: [], canReply: true, canRate: false, canReopen: false, reopenUntil: null, mergedInto: null, rating: null, encounter: null, payment: null };
    respond('get', '/api/v1/support/tickets/:id', base);
    const replied = respond('post', '/api/v1/support/tickets/:id/messages', { ok: true }, 201);
    const solved = respond('post', '/api/v1/support/tickets/:id/resolve', { ok: true });
    await openAs(patient, '/support/t-1');
    await type(await screen.findByLabelText('Reply').then(() => 'Reply'), 'Here is the receipt');
    await press('Send');
    await waitFor(() => expect(replied[0]?.body).toMatchObject({ body: 'Here is the receipt' }));
    await press('My problem is solved');
    await waitFor(() => expect(solved).toHaveLength(1));
  });

  it('a resolved request can be rated', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/support/tickets/:id', { id: 't-1', reference: 'SD-AAAA11', subject: 'Refund', status: 'RESOLVED', priority: 'NORMAL', category: 'PAYMENT', categoryLabel: 'Payments', createdAt: past, sla: { state: 'done', dueAt: null, message: 'Resolved' }, messages: [], canReply: true, canRate: true, canReopen: true, reopenUntil: future, mergedInto: null, rating: null, encounter: null, payment: null });
    const rated = respond('post', '/api/v1/support/tickets/:id/rating', { ok: true });
    await openAs(patient, '/support/t-1');
    await fireEvent.press(await screen.findByRole('button', { name: '5 of 5' }));
    await press('Send rating');
    await waitFor(() => expect(rated[0]?.body).toEqual({ rating: 5 }));
  });

  it('without an account: the contact form sends and shows the reference', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/support/info', info);
    const sent = respond('post', '/api/v1/support/contact', { reference: 'SD-7K3QX9', emergency: false, message: 'Thanks, we got your message' }, 201);
    await renderApp('/contact');
    await press(await screen.findByText('My account').then(() => 'My account'));
    await type('Your name', 'Kemi Ade');
    await type('Email (we reply here)', 'kemi@test.ng');
    await type('Subject', 'Cannot sign in');
    await type('Message', 'The code never arrives');
    await press('Send message');
    await waitFor(() => expect(sent[0]?.body).toMatchObject({ name: 'Kemi Ade', email: 'kemi@test.ng', category: 'ACCOUNT', subject: 'Cannot sign in' }));
    expect(await screen.findByText('Reference SD-7K3QX9')).toBeTruthy();
  });

  it('the server’s reason is shown if sending fails', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/support/info', info);
    respond('post', '/api/v1/support/contact', apiError('Too many messages. Try again later.', 'RATE_LIMITED'), 429);
    await renderApp('/contact');
    await press(await screen.findByText('My account').then(() => 'My account'));
    await type('Your name', 'Kemi');
    await type('Email (we reply here)', 'kemi@test.ng');
    await type('Subject', 'Help me');
    await type('Message', 'Please');
    await press('Send message');
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/too many messages/i)));
    void formFields;
  });
});
