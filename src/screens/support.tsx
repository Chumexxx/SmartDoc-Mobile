import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useAuth, useMe } from '../auth/AuthContext';
import { supportService } from '../services/support.service';
import { filesService } from '../services/files.service';
import {
  useContactForm, useHelpArticle, useHelpFeedback, useHelpHome, useHelpSearch, useMyTicket, useMyTickets, useOpenTicket, useRateTicket, useReplyToTicket,
  useResolveTicket, useSupportContext, useSupportInfo, useUploadSupportFile, type Audience,
} from '../hooks/support';
import { BackLink, Chips, SectionTitle, errAlert, useDebounced } from '../components/common';
import { Markdown } from '../components/Markdown';
import { Button, Card, Empty, ErrorText, Field, H1, Loader, Pill, Screen, Sub, T, colors, fmtDateTime, naira, timeAgo } from '../ui';

/**
 * Says what's missing instead of silently disabling the send button (screenshots are optional).
 * Returns true when something is missing, so `explainMissing(f) || send()` only sends a complete form.
 */
function explainMissing(f: { category: string; subject: string; message: string; name?: string; email?: string }, contact = false): boolean {
  const missing = [
    contact && !f.name?.trim() ? 'your name' : null,
    contact && !f.email?.trim() ? 'your email' : null,
    !f.category ? 'what it is about' : null,
    f.subject.trim().length < 4 ? `a subject of at least 4 characters (${f.subject.trim().length}/4)` : null,
    f.message.trim().length < 2 ? 'what happened' : null,
  ].filter(Boolean);
  if (!missing.length) return false;
  Alert.alert('Almost there', `Please add ${missing.join(', ')}. Screenshots are optional.`);
  return true;
}

// ─── Shared bits ───────────────────────────────────────────────────────────

/** Support handles accounts and payments, not medical emergencies — said plainly wherever people write to us. */
export function EmergencyNotice() {
  const info = useSupportInfo();
  return (
    <Pressable accessibilityRole="button" onPress={() => void Linking.openURL('tel:112')} style={{ backgroundColor: colors.redBg, borderRadius: 10, padding: 12, marginBottom: 14 }}>
      <T size={13} color="#7a271a"><T size={13} weight="bold" color="#7a271a">Medical emergency? </T>{info.data?.emergencyNotice ?? 'Call 112 or go to the nearest emergency department now.'}</T>
    </Pressable>
  );
}

const STATUS: Record<string, { tone: 'green' | 'orange' | 'gray' | 'red'; label: string }> = {
  OPEN: { tone: 'orange', label: 'Open' }, IN_PROGRESS: { tone: 'orange', label: 'In progress' }, WAITING_ON_USER: { tone: 'red', label: 'Waiting for you' }, RESOLVED: { tone: 'green', label: 'Resolved' }, CLOSED: { tone: 'gray', label: 'Closed' },
};
export function TicketStatus({ status, staff }: { status: string; staff?: boolean }) {
  const s = STATUS[status] ?? { tone: 'gray' as const, label: status };
  return <Pill label={staff && status === 'WAITING_ON_USER' ? 'Waiting on requester' : s.label} tone={s.tone} />;
}

export function Attachment({ a }: { a: { id: string; mimeType: string; sizeBytes: number } }) {
  return (
    <Pressable accessibilityRole="button" onPress={async () => { try { await Linking.openURL(await filesService.url(a.id)); } catch (e) { errAlert(e); } }} style={{ paddingVertical: 4 }}>
      <T size={12} style={{ textDecorationLine: 'underline' }}>📎 {a.mimeType.startsWith('image/') ? 'Photo' : a.mimeType === 'application/pdf' ? 'PDF' : 'File'} · {Math.max(1, Math.round(a.sizeBytes / 1024))} KB</T>
    </Pressable>
  );
}

const audienceOf = (role?: string): Audience | undefined => (role === 'PATIENT' ? 'PATIENT' : role === 'DOCTOR' ? 'DOCTOR' : role === 'HOSPITAL' ? 'HOSPITAL' : undefined);

function ContactCard() {
  const info = useSupportInfo();
  const c = info.data?.contact;
  if (!c) return null;
  return (
    <Card style={{ marginTop: 16 }}>
      <T weight="bold" style={{ marginBottom: 6 }}>Other ways to reach us</T>
      <T size={13} onPress={() => void Linking.openURL(`mailto:${c.email}`)} style={{ textDecorationLine: 'underline', marginBottom: 4 }}>{c.email}</T>
      <T size={13} onPress={() => void Linking.openURL(`tel:${c.phone.replace(/\s/g, '')}`)} style={{ textDecorationLine: 'underline', marginBottom: 4 }}>{c.phone}</T>
      <T size={13} onPress={() => void Linking.openURL(`https://wa.me/${c.whatsapp.replace(/\D/g, '')}`)} style={{ textDecorationLine: 'underline', marginBottom: 4 }}>WhatsApp {c.whatsapp}</T>
      <T size={12} color={colors.muted}>{c.hours}</T>
      {info.data && <T size={12} color={colors.muted} style={{ marginTop: 6 }}>Urgent account or payment problems: within {info.data.responseHours.URGENT} h · most questions: within {info.data.responseHours.NORMAL} h.</T>}
    </Card>
  );
}

/** Instant help-centre search used on the help home and in Help & support. */
function HelpSearch({ audience }: { audience?: Audience }) {
  const [q, setQ] = useState('');
  const debounced = useDebounced(q.trim(), 300);
  const results = useHelpSearch({ q: debounced, audience, limit: 8, track: '1' }, debounced.length >= 2);
  return (
    <>
      <Field label="Search help" placeholder="e.g. refund, recovery code, prescription" value={q} onChangeText={setQ} returnKeyType="search" />
      {debounced.length >= 2 && (results.isLoading ? <Loader /> : !results.data?.length ? (
        <Card style={{ marginBottom: 12 }}><T size={14}>No articles match “{debounced}”.</T><T size={13} color={colors.muted}>Try other words, or send us a message.</T></Card>
      ) : results.data.map((a) => (
        <Pressable accessibilityRole="button" key={a.id} onPress={() => router.push(`/help/${a.slug}`)} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}>
          <T weight="bold" size={14}>{a.title}</T><T size={12} color={colors.muted} numberOfLines={2}>{a.summary}</T>
        </Pressable>
      )))}
    </>
  );
}

// ─── Help & support (signed in) ────────────────────────────────────────────

export function SupportHome() {
  const me = useMe();
  const [tab, setTab] = useState<'open' | 'closed' | 'all'>('open');
  const tickets = useMyTickets(tab);
  return (
    <Screen>
      <BackLink />
      <H1>Help & support</H1>
      <Sub>Find an answer or message the SmartDoc team.</Sub>
      <HelpSearch audience={audienceOf(me.role)} />
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
        <Button title="New request" onPress={() => router.push('/support/new')} style={{ flex: 1 }} />
        <Button title="Help centre" variant="secondary" onPress={() => router.push('/help')} />
      </View>
      <SectionTitle>My requests</SectionTitle>
      <Chips value={tab} onChange={setTab} items={[{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Resolved & closed' }, { value: 'all', label: 'All' }]} />
      {tickets.isLoading ? <Loader /> : tickets.error ? <ErrorText error={tickets.error} /> : !tickets.data?.length ? <Empty text={tab === 'open' ? 'No open requests.' : 'Nothing here yet.'} /> : tickets.data.map((t) => (
        <Pressable accessibilityRole="button" key={t.id} onPress={() => router.push(`/support/${t.id}`)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line }}>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginBottom: 2 }}>
            <T size={11} color={colors.muted}>{t.reference}</T><TicketStatus status={t.status} />
            {t.lastFromSupport && t.status !== 'CLOSED' && <Pill label="New reply" tone="green" />}
          </View>
          <T weight="bold">{t.subject}</T>
          <T size={12} color={colors.muted}>{t.categoryLabel} · updated {timeAgo(t.lastMessageAt)}{t.sla.message ? ` · ${t.sla.message}` : ''}</T>
        </Pressable>
      ))}
      <ContactCard />
    </Screen>
  );
}

export function NewTicket() {
  const params = useLocalSearchParams<{ category?: string; consultation?: string; payment?: string }>();
  const info = useSupportInfo();
  const ctx = useSupportContext();
  const [f, setF] = useState({ category: params.category ?? '', subject: '', message: '', encounterId: params.consultation ?? '', paymentId: params.payment ?? '' });
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [emergency, setEmergency] = useState<string | null>(null);
  const debounced = useDebounced(`${f.subject} ${f.message}`, 600);
  useEffect(() => {
    if (debounced.trim().length < 8) { setEmergency(null); return; }
    supportService.emergencyCheck(debounced).then((r) => setEmergency(r.emergency ? r.notice : null), () => undefined);
  }, [debounced]);
  const upload = useUploadSupportFile({ onError: errAlert });
  const open = useOpenTicket({ onSuccess: (t) => { Alert.alert('', `Request ${t.reference} sent. We'll reply here and by email.`); router.replace(`/support/${t.id}`); }, onError: errAlert });
  const category = info.data?.categories.find((c) => c.key === f.category);
  const wants = new Set(category?.context ?? []);

  async function attach() {
    if (files.length >= 3) return Alert.alert('', 'Up to 3 files');
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    if (a.fileSize && a.fileSize > 10 * 1024 * 1024) return Alert.alert('', 'Files can be up to 10 MB.');
    const name = a.fileName ?? 'screenshot.jpg';
    const res = await upload.mutateAsync({ uri: a.uri, name, type: a.mimeType ?? 'image/jpeg' }).catch(() => null);
    if (res) setFiles((x) => [...x, { id: res.id, name }]);
  }

  return (
    <Screen>
      <BackLink />
      <H1>New request</H1>
      <Sub>Tell us what happened. We reply in the app and by email.</Sub>
      <EmergencyNotice />
      <T weight="medium" size={14}>What is it about?</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 }}>
        {info.data?.categories.map((c) => (
          <Pressable accessibilityRole="button" key={c.key} onPress={() => setF({ ...f, category: c.key })} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: f.category === c.key ? colors.ink : colors.surface }}>
            <T size={13} color={f.category === c.key ? colors.white : colors.ink}>{c.label}</T>
          </Pressable>
        ))}
      </View>
      {category && <T size={12} color={colors.muted} style={{ marginBottom: 10 }}>{category.hint}</T>}
      {wants.has('consultation') && !!ctx.data?.consultations.length && (
        <>
          <T weight="medium" size={14}>Which consultation? (optional)</T>
          {ctx.data.consultations.map((c) => (
            <Pressable accessibilityRole="button" key={c.id} onPress={() => setF({ ...f, encounterId: f.encounterId === c.id ? '' : c.id })} style={{ padding: 10, borderRadius: 8, marginTop: 6, backgroundColor: f.encounterId === c.id ? colors.ink : colors.surface }}>
              <T size={13} color={f.encounterId === c.id ? colors.white : colors.ink}>{c.title} · {fmtDateTime(c.createdAt)}</T>
            </Pressable>
          ))}
        </>
      )}
      {wants.has('payment') && !!ctx.data?.payments.length && (
        <>
          <T weight="medium" size={14} style={{ marginTop: 10 }}>Which payment? (optional)</T>
          {ctx.data.payments.map((p) => (
            <Pressable accessibilityRole="button" key={p.id} onPress={() => setF({ ...f, paymentId: f.paymentId === p.id ? '' : p.id })} style={{ padding: 10, borderRadius: 8, marginTop: 6, backgroundColor: f.paymentId === p.id ? colors.ink : colors.surface }}>
              <T size={13} color={f.paymentId === p.id ? colors.white : colors.ink}>{naira(p.amountKobo)} · {p.status.toLowerCase()} · {fmtDateTime(p.createdAt)}</T>
            </Pressable>
          ))}
        </>
      )}
      <View style={{ height: 12 }} />
      <Field label="Subject" value={f.subject} onChangeText={(v) => setF({ ...f, subject: v })} maxLength={150} placeholder="e.g. I was charged twice" />
      <Field label="Details" value={f.message} onChangeText={(v) => setF({ ...f, message: v })} multiline hint="Never include card numbers, passwords or one-time codes." />
      <Button title="Attach a screenshot" variant="secondary" loading={upload.isPending} onPress={() => void attach()} />
      {files.map((x) => <View key={x.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}><T size={13}>📎 {x.name}</T><Pressable accessibilityRole="button" onPress={() => setFiles(files.filter((y) => y.id !== x.id))}><T size={13} color={colors.red}>Remove</T></Pressable></View>)}
      {emergency && <View style={{ backgroundColor: colors.red, borderRadius: 10, padding: 12, marginTop: 12 }}><T color={colors.white} size={13}><T color={colors.white} size={13} weight="bold">This sounds urgent. </T>{emergency}</T></View>}
      <Button title="Send request" style={{ marginTop: 16 }} loading={open.isPending} onPress={() => explainMissing(f) || open.mutate({
        category: f.category as never, subject: f.subject.trim(), message: f.message.trim(),
        encounterId: wants.has('consultation') && f.encounterId ? f.encounterId : undefined,
        paymentId: wants.has('payment') && f.paymentId ? f.paymentId : undefined,
        attachmentIds: files.length ? files.map((x) => x.id) : undefined,
      })} />
    </Screen>
  );
}

export function TicketThread() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const q = useMyTicket(id);
  const [reply, setReply] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const send = useReplyToTicket(id, { onSuccess: () => setReply(''), onError: errAlert });
  const resolve = useResolveTicket(id, { onError: errAlert });
  const rate = useRateTicket(id, { onSuccess: () => Alert.alert('', 'Thanks for rating us'), onError: errAlert });
  if (q.isLoading) return <Loader />;
  if (!q.data) return <Screen><BackLink /><ErrorText error={q.error ?? new Error('Not found')} /></Screen>;
  const t = q.data;
  const done = t.status === 'RESOLVED' || t.status === 'CLOSED';
  return (
    <Screen>
      <BackLink label="All requests" />
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><T size={12} color={colors.muted}>{t.reference}</T><TicketStatus status={t.status} /></View>
      <H1>{t.subject}</H1>
      <T size={13} color={colors.muted} style={{ marginBottom: 8 }}>{t.categoryLabel} · opened {fmtDateTime(t.createdAt)}</T>
      {t.sla.message && <View style={{ backgroundColor: t.sla.state === 'waiting_on_you' ? '#fffaeb' : colors.surface, padding: 10, borderRadius: 8, marginBottom: 10 }}><T size={13}>{t.sla.message}</T></View>}
      {t.mergedInto && <Card style={{ marginBottom: 10 }} onPress={() => router.replace(`/support/${t.mergedInto!.id}`)}><T size={13}>Combined with {t.mergedInto.reference}. Tap to continue there.</T></Card>}
      {t.encounter && <Pressable accessibilityRole="button" onPress={() => router.push(`/consultation/${t.encounter!.id}`)}><T size={12} style={{ textDecorationLine: 'underline', marginBottom: 6 }}>Consultation: {t.encounter.title}</T></Pressable>}
      {t.payment && <T size={12} color={colors.muted} style={{ marginBottom: 6 }}>Payment {naira(t.payment.amountKobo)} · {t.payment.status.toLowerCase()} · {t.payment.reference}</T>}

      {t.messages.map((m) => m.author === 'system' ? (
        <T key={m.id} size={12} color={colors.muted} style={{ textAlign: 'center', marginVertical: 6 }}>{m.body}</T>
      ) : (
        <View key={m.id} style={{ alignItems: m.author === 'you' ? 'flex-end' : 'flex-start', marginVertical: 5 }}>
          <View style={{ maxWidth: '88%', backgroundColor: m.author === 'you' ? colors.ink : colors.surface, padding: 12, borderRadius: 16 }}>
            <T size={11} color={m.author === 'you' ? '#cfcfcf' : colors.muted}>{m.author === 'you' ? 'You' : `${m.authorName} · SmartDoc support`} · {fmtDateTime(m.createdAt)}</T>
            {m.author === 'support' ? <Markdown text={m.body} size={14} /> : <T size={14} color={m.author === 'you' ? colors.white : colors.ink}>{m.body}</T>}
            {m.attachments.map((a) => <Attachment key={a.id} a={a} />)}
          </View>
        </View>
      ))}

      {t.canReply && (
        <View style={{ marginTop: 14 }}>
          <Field label={done ? 'Still need help? Replying reopens this request' : 'Reply'} value={reply} onChangeText={setReply} multiline />
          <Button title={done ? 'Reopen and send' : 'Send'} disabled={reply.trim().length < 2} loading={send.isPending} onPress={() => send.mutate({ body: reply.trim() })} />
          {!done && <Button title="My problem is solved" variant="ghost" loading={resolve.isPending} onPress={() => resolve.mutate()} />}
        </View>
      )}
      {!t.canReply && done && !t.mergedInto && <T size={13} color={colors.muted} style={{ marginTop: 14 }}>This request is closed. Start a new request if you need more help.</T>}
      {t.canRate && (
        <Card style={{ marginTop: 16 }}>
          <T weight="bold" style={{ marginBottom: 6 }}>How did we do?</T>
          <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => <Pressable accessibilityRole="button" key={n} onPress={() => setRating(n)} accessibilityLabel={`${n} of 5`}><T size={28} color={rating >= n ? colors.ink : '#cfcfcf'}>★</T></Pressable>)}
          </View>
          {rating > 0 && (<><Field label="Anything to add? (optional)" value={comment} onChangeText={setComment} multiline /><Button title="Send rating" loading={rate.isPending} onPress={() => rate.mutate({ rating, comment: comment.trim() || undefined })} /></>)}
        </Card>
      )}
      {t.rating && <T size={13} color={colors.muted} style={{ marginTop: 12 }}>You rated this {t.rating.rating}/5. Thank you.</T>}
    </Screen>
  );
}

// ─── Help centre (signed in or out) ────────────────────────────────────────

export function HelpCentre() {
  const { user } = useAuth();
  const audience = audienceOf(user?.role);
  const home = useHelpHome(audience);
  const [category, setCategory] = useState('');
  const list = useHelpSearch({ category: (category || undefined) as never, audience, limit: 50, track: '0' }, !!category);
  return (
    <Screen>
      <BackLink />
      <H1>How can we help?</H1>
      <Sub>Answers about health checks, consultations, payments, your account and privacy.</Sub>
      <HelpSearch audience={audience} />
      <EmergencyNotice />
      {home.isLoading ? <Loader /> : home.error ? <ErrorText error={home.error} /> : home.data && (
        <>
          <Chips value={category} onChange={setCategory} items={[{ value: '', label: 'Start here' }, ...home.data.categories.filter((c) => c.articles > 0).map((c) => ({ value: c.key, label: c.label }))]} />
          {(category ? list.data ?? [] : [...home.data.featured, ...home.data.popular.filter((p) => !home.data!.featured.some((f) => f.id === p.id))]).map((a) => (
            <Pressable accessibilityRole="button" key={a.id} onPress={() => router.push(`/help/${a.slug}`)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line }}>
              <T weight="bold">{a.title}</T><T size={13} color={colors.muted}>{a.summary}</T>
            </Pressable>
          ))}
          {category && list.isLoading && <Loader />}
        </>
      )}
      <Card style={{ marginTop: 16 }}>
        <T weight="bold">Still need help?</T>
        <T size={13} color={colors.muted} style={{ marginBottom: 10 }}>Our team replies to most requests within a day.</T>
        <Button title="Send us a message" onPress={() => router.push(user ? '/support/new' : '/contact')} />
      </Card>
    </Screen>
  );
}

export function HelpArticle() {
  const { slug = '' } = useLocalSearchParams<{ slug: string }>();
  const q = useHelpArticle(slug);
  const [vote, setVote] = useState<boolean | null>(null);
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);
  const feedback = useHelpFeedback(slug, { onSuccess: () => setSent(true), onError: errAlert });
  if (q.isLoading) return <Loader />;
  if (!q.data) return <Screen><BackLink /><Empty text="We couldn’t find that article." /></Screen>;
  const a = q.data;
  return (
    <Screen>
      <BackLink label="Help centre" />
      <H1>{a.title}</H1>
      <T color={colors.muted} style={{ marginBottom: 10 }}>{a.summary}</T>
      <Markdown text={a.body} />
      <Card style={{ marginTop: 18 }}>
        {sent ? <T size={14}>Thanks for the feedback.</T> : (
          <>
            <T weight="bold" style={{ marginBottom: 8 }}>Was this helpful?</T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="👍 Yes" variant={vote === true ? 'primary' : 'secondary'} onPress={() => { setVote(true); feedback.mutate({ helpful: true }); }} />
              <Button title="👎 No" variant={vote === false ? 'primary' : 'secondary'} onPress={() => setVote(false)} />
            </View>
            {vote === false && <View style={{ marginTop: 10 }}><Field label="What was missing or unclear? (optional)" value={comment} onChangeText={setComment} multiline /><Button title="Send feedback" loading={feedback.isPending} onPress={() => feedback.mutate({ helpful: false, comment: comment.trim() || undefined })} /></View>}
          </>
        )}
      </Card>
      {!!a.related.length && (
        <>
          <SectionTitle>Related</SectionTitle>
          {a.related.map((r) => <Pressable accessibilityRole="button" key={r.id} onPress={() => router.push(`/help/${r.slug}`)} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}><T weight="medium">{r.title}</T></Pressable>)}
        </>
      )}
    </Screen>
  );
}

/** Contact form for people who aren't signed in. Replies arrive by email with a private link. */
export function Contact() {
  const info = useSupportInfo();
  const [f, setF] = useState({ name: '', email: '', phone: '', category: '', subject: '', message: '' });
  const [done, setDone] = useState<{ reference: string; message: string } | null>(null);
  const send = useContactForm({ onSuccess: setDone, onError: errAlert });
  if (done) return <Screen><H1>We’ve got your message</H1><Sub>Reference {done.reference}</Sub><T>{done.message}</T><Button title="Back" variant="secondary" style={{ marginTop: 20 }} onPress={() => router.back()} /></Screen>;
  return (
    <Screen>
      <BackLink />
      <H1>Contact us</H1>
      <Sub>Have an account? Sign in so we can see your consultation or payment.</Sub>
      <EmergencyNotice />
      <Field label="Your name" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} autoComplete="name" />
      <Field label="Email (we reply here)" value={f.email} onChangeText={(v) => setF({ ...f, email: v })} autoCapitalize="none" keyboardType="email-address" />
      <Field label="Phone (optional)" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" />
      <T weight="medium" size={14}>What is it about?</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 }}>
        {info.data?.categories.map((c) => <Pressable accessibilityRole="button" key={c.key} onPress={() => setF({ ...f, category: c.key })} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: f.category === c.key ? colors.ink : colors.surface }}><T size={13} color={f.category === c.key ? colors.white : colors.ink}>{c.label}</T></Pressable>)}
      </View>
      <Field label="Subject" value={f.subject} onChangeText={(v) => setF({ ...f, subject: v })} />
      <Field label="Message" value={f.message} onChangeText={(v) => setF({ ...f, message: v })} multiline hint="Never include card numbers, passwords or one-time codes." />
      <Button title="Send message" loading={send.isPending} onPress={() => explainMissing(f, true) || send.mutate({ ...f, category: f.category as never, phone: f.phone || undefined })} />
      <ContactCard />
    </Screen>
  );
}
