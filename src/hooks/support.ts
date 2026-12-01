import { useQuery } from '@tanstack/react-query';
import type { LocalFile } from '../api/http';
import { helpService, supportDeskService, supportService } from '../services/support.service';
import type { Body, Query } from '../types/api';
import { keys } from './keys';
import { useAction, type MutationOpts } from './mutation';

type R<F extends (...a: never[]) => unknown> = Awaited<ReturnType<F>>;

// ─── Contact & support (requesters) ────────────────────────────────────────

export const useSupportInfo = () => useQuery({ queryKey: keys.support.info, queryFn: supportService.info, staleTime: 10 * 60_000 });
export const useSupportContext = (enabled = true) => useQuery({ queryKey: keys.support.context, queryFn: supportService.context, enabled });
export const useMyTickets = (status: 'open' | 'closed' | 'all') => useQuery({ queryKey: keys.support.mine(status), queryFn: () => supportService.myTickets(status), refetchInterval: 60_000 });
export const useMyTicket = (id: string) => useQuery({ queryKey: keys.support.ticket(id), queryFn: () => supportService.ticket(id), refetchInterval: 30_000 });
export const useOpenTicket = (opts?: MutationOpts<R<typeof supportService.open>, Body<'/api/v1/support/tickets', 'post'>>) =>
  useAction(supportService.open, () => [keys.support.mineAll], opts);
export const useReplyToTicket = (id: string, opts?: MutationOpts<R<typeof supportService.reply>, { body: string; attachmentIds?: string[] }>) =>
  useAction((v) => supportService.reply(id, v.body, v.attachmentIds), () => [keys.support.ticket(id), keys.support.mineAll], opts);
export const useResolveTicket = (id: string, opts?: MutationOpts<R<typeof supportService.resolve>, void>) =>
  useAction(() => supportService.resolve(id), () => [keys.support.ticket(id), keys.support.mineAll], opts);
export const useRateTicket = (id: string, opts?: MutationOpts<R<typeof supportService.rate>, { rating: number; comment?: string }>) =>
  useAction((v) => supportService.rate(id, v.rating, v.comment), () => [keys.support.ticket(id)], opts);
export const useUploadSupportFile = (opts?: MutationOpts<R<typeof supportService.uploadAttachment>, LocalFile>) => useAction(supportService.uploadAttachment, () => [], opts);
export const useContactForm = (opts?: MutationOpts<R<typeof supportService.contact>, Body<'/api/v1/support/contact', 'post'>>) => useAction(supportService.contact, () => [], opts);
export const usePublicTicket = (reference: string, token: string) =>
  useQuery({ queryKey: keys.support.publicTicket(reference), queryFn: () => supportService.publicTicket(reference, token), enabled: !!reference && !!token, retry: false });
export const usePublicReply = (reference: string, token: string, opts?: MutationOpts<R<typeof supportService.publicReply>, string>) =>
  useAction((body) => supportService.publicReply(reference, token, body), () => [keys.support.publicTicket(reference)], opts);

// ─── Support desk (admins) ─────────────────────────────────────────────────

export type DeskQuery = Query<'/api/v1/admin/support/tickets', 'get'>;
export const useDeskQueue = (query: DeskQuery) => useQuery({ queryKey: keys.desk.queue(query), queryFn: () => supportDeskService.queue(query), refetchInterval: 30_000 });
export const useDeskTicket = (id: string) => useQuery({ queryKey: keys.desk.ticket(id), queryFn: () => supportDeskService.ticket(id), enabled: !!id, refetchInterval: 30_000 });
export const useDeskAgents = () => useQuery({ queryKey: keys.desk.agents, queryFn: supportDeskService.agents, staleTime: 60_000 });
export const useDeskMetrics = (query: Query<'/api/v1/admin/support/metrics', 'get'>, enabled = true) =>
  useQuery({ queryKey: keys.desk.metrics(query), queryFn: () => supportDeskService.metrics(query), enabled });

const deskTouched = (id: string) => [keys.desk.ticket(id), keys.desk.queueAll, keys.admin.attention];
export const useDeskReply = (id: string, opts?: MutationOpts<unknown, Body<'/api/v1/admin/support/tickets/{id}/reply', 'post'>>) =>
  useAction((body) => supportDeskService.reply(id, body), () => [...deskTouched(id), keys.desk.cannedAll], opts);
export const useDeskUpdate = (id: string, opts?: MutationOpts<unknown, Body<'/api/v1/admin/support/tickets/{id}', 'patch'>>) =>
  useAction((body) => supportDeskService.update(id, body), () => [...deskTouched(id), keys.desk.agents], opts);
export const useDeskNote = (id: string, opts?: MutationOpts<unknown, string>) => useAction((body) => supportDeskService.note(id, body), () => [keys.desk.ticket(id)], opts);
export const useDeskMerge = (id: string, opts?: MutationOpts<R<typeof supportDeskService.merge>, string>) =>
  useAction((ref) => supportDeskService.merge(id, ref), () => [keys.desk.queueAll, keys.desk.ticket(id)], opts);
export const useDeskBulk = (opts?: MutationOpts<R<typeof supportDeskService.bulk>, Body<'/api/v1/admin/support/tickets/bulk', 'post'>>) =>
  useAction(supportDeskService.bulk, () => [keys.desk.queueAll, keys.desk.agents, keys.admin.attention], opts);

export const useCannedReplies = (query: Query<'/api/v1/admin/support/canned-replies', 'get'> = {}) =>
  useQuery({ queryKey: keys.desk.canned(query), queryFn: () => supportDeskService.cannedReplies(query) });
export const useRenderCanned = (ticketId: string, opts?: MutationOpts<R<typeof supportDeskService.renderCanned>, string>) =>
  useAction((cannedId) => supportDeskService.renderCanned(cannedId, ticketId), () => [], opts);
export const useSaveCanned = (opts?: MutationOpts<unknown, { id?: string; body: Body<'/api/v1/admin/support/canned-replies', 'post'> }>) =>
  useAction((v) => (v.id ? supportDeskService.updateCanned(v.id, v.body) : supportDeskService.createCanned(v.body)), () => [keys.desk.cannedAll], opts);
export const useDeleteCanned = (opts?: MutationOpts<unknown, string>) => useAction(supportDeskService.deleteCanned, () => [keys.desk.cannedAll], opts);

// ─── Help centre ───────────────────────────────────────────────────────────

export type Audience = 'EVERYONE' | 'PATIENT' | 'DOCTOR' | 'HOSPITAL';
export const useHelpHome = (audience?: Audience) => useQuery({ queryKey: keys.help.home(audience), queryFn: () => helpService.home(audience), staleTime: 5 * 60_000 });
export const useHelpSearch = (query: Query<'/api/v1/help/articles', 'get'>, enabled = true) =>
  useQuery({ queryKey: keys.help.search(query), queryFn: () => helpService.articles(query), enabled, staleTime: 60_000 });
export const useHelpArticle = (slug: string) => useQuery({ queryKey: keys.help.article(slug), queryFn: () => helpService.article(slug), retry: false });
export const useHelpFeedback = (slug: string, opts?: MutationOpts<unknown, { helpful: boolean; comment?: string }>) =>
  useAction((v) => helpService.feedback(slug, v.helpful, v.comment), () => [], opts);

export const useHelpAdminList = (query: Query<'/api/v1/admin/help/articles', 'get'> = {}) => useQuery({ queryKey: keys.help.adminList(query), queryFn: () => helpService.adminList(query) });
export const useHelpAdminArticle = (id: string) => useQuery({ queryKey: keys.help.adminArticle(id), queryFn: () => helpService.adminGet(id), enabled: !!id && id !== 'new' });
export const useSaveHelpArticle = (opts?: MutationOpts<R<typeof helpService.create>, { id?: string; body: Body<'/api/v1/admin/help/articles', 'post'> }>) =>
  useAction((v) => (v.id ? helpService.update(v.id, v.body) : helpService.create(v.body)), (v) => [keys.help.adminAll, ...(v.id ? [keys.help.adminArticle(v.id)] : []), ['help', 'home'], ['help', 'article']], opts);
export const useDeleteHelpArticle = (opts?: MutationOpts<unknown, string>) => useAction(helpService.remove, () => [keys.help.adminAll], opts);
export const useHelpInsights = () => useQuery({ queryKey: keys.help.insights, queryFn: helpService.insights });
