import type { paths } from '../api/schema';

export type { paths };

/** Response types are read straight from the generated OpenAPI paths, so they track the server. */
export type Json<P extends keyof paths, M extends keyof paths[P], S extends number = 200> = paths[P][M] extends {
  responses: { [K in S]: { content: { 'application/json': infer T } } };
}
  ? T
  : never;
export type Me = Json<'/api/v1/me', 'get'>;
export type EncounterDetail = Json<'/api/v1/encounters/{id}', 'get'>;
export type EncounterSummary = Json<'/api/v1/encounters', 'get'>[number];
export type Message = Json<'/api/v1/encounters/{id}/messages', 'get'>[number];
export type SendResult = Json<'/api/v1/encounters/{id}/messages', 'post'>;
export type QueueItem = Json<'/api/v1/clinical/queue', 'get'>[number];
export type Summary = NonNullable<Json<'/api/v1/clinical/encounters/{id}/summary', 'get'>>;
export type Prescription = Json<'/api/v1/clinical/prescriptions', 'get'>[number];
export type Appointment = Json<'/api/v1/appointments', 'get'>[number];
export type PatientProfile = Json<'/api/v1/me/patient-profile', 'get'>;
export type CallCredentials = Json<'/api/v1/clinical/calls/{id}/join', 'post'>;
export type TriageLevel = 'RED' | 'ORANGE' | 'YELLOW' | 'GREEN';
export type Language = 'en' | 'pcm' | 'yo' | 'ha' | 'ig';

/** Request body / query types, also read from the OpenAPI paths. */
export type Body<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends { requestBody?: { content: { 'application/json': infer B } } } ? B : never;
export type Query<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends { parameters: { query?: infer Q } } ? NonNullable<Q> : never;
