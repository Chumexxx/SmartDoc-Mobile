/** The consultation chat on the phone: typing, offline sending, voice notes, photos, live replies and the emergency banner. */
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { openAs, settle } from '../support/render';
import { outbox } from '../../src/offline/db';
import { fakeFetch, formFields, respond, useGeneratedApi } from '../support/api';
import { fakeSocket, media, sqliteTables } from '../support/native';
import { encounter, me, message } from '../support/factories';

const ID = '00000000-0000-4000-8000-0000000000e1';
const patient = me('PATIENT', { id: 'p-1' });
const doctor = me('DOCTOR', { id: 'd-1' });

/** A consultation whose message list grows as messages are posted, like the real server. */
function consultation(over: Parameters<typeof encounter>[0] = {}, who = patient) {
  useGeneratedApi();
  const store = [message({ encounterId: ID, senderType: 'AI', text: 'Hello, how can I help?' })];
  respond('get', '/api/v1/encounters/:id', encounter({ id: ID, patient: { id: 'p-1', firstName: 'Ada', lastName: 'Eze', role: 'PATIENT' }, canMessage: true, ...over }));
  respond('get', '/api/v1/encounters/:id/messages', () => store);
  respond('post', '/api/v1/encounters/:id/read', { ok: true });
  respond('get', '/api/v1/encounters/voice', { transcription: true, speech: true });
  const sent = respond('post', '/api/v1/encounters/:id/messages', ({ body }) => {
    const b = body as { text: string; idempotencyKey: string };
    const mine = message({ encounterId: ID, senderType: who.role === 'DOCTOR' ? 'DOCTOR' : 'PATIENT', senderId: who.id, text: b.text, idempotencyKey: b.idempotencyKey });
    const reply = message({ encounterId: ID, senderType: 'AI', text: 'How long have you had it?' });
    store.push(mine, reply);
    return { message: mine, reply, encounter: encounter({ id: ID }) };
  });
  const uploads = respond('post', '/api/v1/encounters/:id/attachments', () => ({ message: message({ encounterId: ID, type: 'VOICE_NOTE' }), reply: null, encounter: encounter({ id: ID }) }), 201);
  return { sent, uploads, store };
}

async function open(who = patient) {
  await openAs(who, `/consultation/${ID}`);
  await screen.findByText('Hello, how can I help?');
}

describe('chatting', () => {
  it('sends a typed message with an idempotency key and shows the assistant’s reply', async () => {
    const { sent } = consultation();
    await open();
    await fireEvent.changeText(screen.getByLabelText(/describe how you feel/i), 'Head dey pain me');
    await fireEvent.press(screen.getByRole('button', { name: /^send$/i }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.body).toMatchObject({ text: 'Head dey pain me', idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(await screen.findByText('How long have you had it?')).toBeTruthy();
  });

  it('with no network the message waits on the phone, then sends once with the same key', async () => {
    const { sent } = consultation();
    await open();
    const realFetch = fakeFetch.getMockImplementation()!;
    fakeFetch.mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.endsWith('/messages') && (input instanceof Request ? input.method : init?.method) === 'POST') throw new TypeError('Network request failed');
      return realFetch(input, init);
    });
    await fireEvent.changeText(screen.getByLabelText(/describe how you feel/i), 'Still sick');
    await fireEvent.press(screen.getByRole('button', { name: /^send$/i }));
    expect(await screen.findByText('Still sick')).toBeTruthy(); // shown as pending
    await waitFor(() => expect(sqliteTables.outbox.size).toBe(1)); // kept in the encrypted database
    const queued = JSON.parse([...sqliteTables.outbox.values()][0]!) as { key: string; attempts: number };
    expect(queued.attempts).toBeGreaterThanOrEqual(1);

    fakeFetch.mockImplementation(realFetch);
    await act(async () => void (await outbox.flush()));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect((sent[0]!.body as { idempotencyKey: string }).idempotencyKey).toBe(queued.key);
    expect(sqliteTables.outbox.size).toBe(0);
  });

  it('a reply pushed over the live connection appears without refreshing', async () => {
    consultation();
    await open();
    await waitFor(() => expect(fakeSocket.listensTo('message:new')).toBe(true));
    expect(fakeSocket.emitted.some((e) => e.event === 'encounter:join')).toBe(true);
    await act(async () => fakeSocket.emitFromServer('message:new', message({ id: 'live-1', encounterId: ID, senderType: 'DOCTOR', text: 'I am Dr Bello. I have read your history.' })));
    expect(await screen.findByText('I am Dr Bello. I have read your history.')).toBeTruthy();
  });
});

describe('voice notes and photos', () => {
  it('records a voice note and uploads it with its length', async () => {
    const { uploads } = consultation();
    await open();
    await fireEvent.press(screen.getByRole('button', { name: /record a voice note/i }));
    await waitFor(() => expect(media.recorder.record).toHaveBeenCalled());
    expect(screen.getByText(/recording/i)).toBeTruthy();
    await act(async () => void jest.advanceTimersByTime(4000));
    await fireEvent.press(screen.getByRole('button', { name: /stop and send/i }));
    await waitFor(() => expect(uploads).toHaveLength(1));
    const form = formFields(uploads[0]!.body);
    expect(form.kind).toBe('voice');
    expect(Number(form.durationSec)).toBeGreaterThanOrEqual(4);
    expect(form.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(form.file).toBeDefined();
  });

  it('a tap shorter than a second sends nothing', async () => {
    const { uploads } = consultation();
    await open();
    await fireEvent.press(screen.getByRole('button', { name: /record a voice note/i }));
    await waitFor(() => expect(media.recorder.record).toHaveBeenCalled());
    await fireEvent.press(screen.getByRole('button', { name: /stop and send/i }));
    await settle();
    expect(uploads).toHaveLength(0);
  });

  it('explains when the microphone is not allowed', async () => {
    consultation();
    media.micAllowed = false;
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await open();
    await fireEvent.press(screen.getByRole('button', { name: /record a voice note/i }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Allow microphone access to record.'));
    expect(media.recorder.record).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('sends a chosen photo', async () => {
    const { uploads } = consultation();
    await open();
    media.nextPick = { uri: 'file:///rash.jpg', mimeType: 'image/jpeg', type: 'image' };
    await fireEvent.press(screen.getByRole('button', { name: /send a photo or video/i }));
    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(formFields(uploads[0]!.body)).toMatchObject({ kind: 'image' });
  });
});

describe('the state of the consultation', () => {
  it('an emergency shows the banner with a button to call 112', async () => {
    consultation({ triageLevel: 'RED', status: 'AWAITING_DOCTOR' });
    await open();
    expect(screen.getByText('This may be an emergency')).toBeTruthy();
    expect(screen.getByText('Call 112')).toBeTruthy();
  });

  it('during intake the patient can ask for a doctor', async () => {
    consultation({ status: 'AI_INTAKE' });
    const asked = respond('post', '/api/v1/encounters/:id/request-doctor', encounter({ id: ID, status: 'AWAITING_DOCTOR' }));
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Talk to a doctor' }));
    await waitFor(() => expect(asked).toHaveLength(1));
  });

  it('a doctor can accept a waiting case', async () => {
    consultation({ status: 'AWAITING_DOCTOR', doctor: null }, doctor);
    const accepted = respond('post', '/api/v1/clinical/encounters/:id/accept', encounter({ id: ID, status: 'WITH_DOCTOR' }));
    await open(doctor);
    await fireEvent.press(screen.getByRole('button', { name: 'Accept case' }));
    await waitFor(() => expect(accepted[0]?.params.id).toBe(ID));
  });

  it('with a doctor, both people can start a voice or video call', async () => {
    consultation({ status: 'WITH_DOCTOR', doctor: { id: 'd-1', firstName: 'Musa', lastName: 'Bello', role: 'DOCTOR' } as never });
    const calls = respond('post', '/api/v1/clinical/encounters/:id/calls', { callId: 'c-1', roomName: 'r', token: 't', url: 'wss://lk', type: 'VIDEO' });
    await open();
    expect(screen.getByText('Dr Musa Bello')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Video call' }));
    await waitFor(() => expect(calls[0]?.body).toEqual({ type: 'VIDEO' }));
  });

  it('a closed consultation can’t be written to', async () => {
    consultation({ status: 'CLOSED', canMessage: false });
    await open();
    expect(screen.getByText('This consultation is closed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /record a voice note/i })).toBeNull();
  });
});
