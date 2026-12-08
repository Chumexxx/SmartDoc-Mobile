/**
 * Calls without WebRTC (Expo Go, web preview) explain themselves instead of crashing, and recording during a call
 * needs both people's agreement.
 */
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { CallsUnavailable } from '../src/calls/CallsUnavailable';
import { RecordingControls } from '../src/calls/RecordingControls';
import { callEvents } from '../src/calls/events';
import { respond } from './support/api';
import { fakeSocket } from './support/native';
import type { CallCredentials } from '../src/types/api';

jest.mock('../src/realtime', () => ({ useRealtime: () => ({ socket: jest.requireActual<typeof import('./support/native')>('./support/native').fakeSocket, online: true }) }));
jest.mock('../src/auth/AuthContext', () => ({ useMe: () => ({ id: 'me', role: 'PATIENT' }) }));

let alert: jest.SpyInstance;
beforeEach(() => {
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => alert.mockRestore());

const call = (recording: Partial<CallCredentials['recording']> = {}) =>
  ({ callId: 'c-1', roomName: 'r', token: 't', url: 'wss://lk', type: 'AUDIO', recording: { callId: 'c-1', available: true, status: 'NONE', requestedById: null, ...recording } }) as unknown as CallCredentials;
const state = (status: string, requestedById: string | null = null) => ({ callId: 'c-1', available: true, status, requestedById });

describe('when this build cannot place calls', () => {
  it('starting a call explains why, instead of crashing', async () => {
    await render(<CallsUnavailable />);
    await act(async () => callEvents.open(call()));
    expect(alert).toHaveBeenCalledWith('Calls', expect.stringMatching(/need the installed SmartDoc app/));
  });

  it('an incoming call says who is calling and why it can’t connect here', async () => {
    await render(<CallsUnavailable />);
    await waitFor(() => expect(fakeSocket.listensTo('call:incoming')).toBe(true));
    await act(async () => fakeSocket.emitFromServer('call:incoming', { from: { name: 'Dr Bello' } }));
    expect(alert).toHaveBeenCalledWith('Dr Bello is calling', expect.stringMatching(/keep chatting/));
  });
});

describe('recording a call', () => {
  it('asking to record waits for the other person', async () => {
    const asked = respond('post', '/api/v1/clinical/calls/:id/recording', state('REQUESTED', 'me'));
    await render(<RecordingControls call={call()} />);
    await fireEvent.press(screen.getByRole('button', { name: '● Record call' }));
    await waitFor(() => expect(asked[0]?.params.id).toBe('c-1'));
    expect(await screen.findByText(/waiting for them to agree/i)).toBeTruthy();
  });

  it('the other person is asked, and can allow it', async () => {
    const answered = respond('post', '/api/v1/clinical/calls/:id/recording/respond', state('RECORDING'));
    await render(<RecordingControls call={call({ status: 'REQUESTED', requestedById: 'other' })} />);
    expect(screen.getByText('Record this call?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Allow recording' }));
    await waitFor(() => expect(answered[0]?.body).toEqual({ agree: true }));
    expect(await screen.findByText('● Recording')).toBeTruthy();
  });

  it('…or decline it', async () => {
    const answered = respond('post', '/api/v1/clinical/calls/:id/recording/respond', state('DECLINED'));
    await render(<RecordingControls call={call({ status: 'REQUESTED', requestedById: 'other' })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Don’t record' }));
    await waitFor(() => expect(answered[0]?.body).toEqual({ agree: false }));
  });

  it('the person who asked is told if the other declines', async () => {
    await render(<RecordingControls call={call({ status: 'REQUESTED', requestedById: 'me' })} />);
    await waitFor(() => expect(fakeSocket.listensTo('call:recording')).toBe(true));
    await act(async () => fakeSocket.emitFromServer('call:recording', state('DECLINED', 'me')));
    expect(alert).toHaveBeenCalledWith('Recording', 'They chose not to record this call.');
    await act(async () => fakeSocket.emitFromServer('call:recording', { ...state('RECORDING'), callId: 'another-call' }));
    expect(screen.queryByText('● Recording')).toBeNull(); // updates for other calls are ignored
  });

  it('either person can stop; the recording is then saved to the consultation', async () => {
    const stopped = respond('post', '/api/v1/clinical/calls/:id/recording/stop', state('PROCESSING'));
    await render(<RecordingControls call={call({ status: 'RECORDING' })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Stop recording' }));
    await waitFor(() => expect(stopped).toHaveLength(1));
    expect(await screen.findByText(/saving the recording/i)).toBeTruthy();
    await act(async () => fakeSocket.emitFromServer('call:recording', state('SAVED')));
    expect(await screen.findByText('Recording saved to the consultation.')).toBeTruthy();
  });

  it('a failure is explained and can be retried', async () => {
    respond('post', '/api/v1/clinical/calls/:id/recording', { error: { code: 'CONFLICT', message: 'Recording is already running' } }, 409);
    await render(<RecordingControls call={call({ status: 'FAILED' })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try recording again' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Recording', 'Recording is already running'));
  });

  it('nothing is shown when recording isn’t set up on the server', async () => {
    await render(<RecordingControls call={call({ available: false })} />);
    expect(screen.toJSON()).toBeNull();
  });
});
