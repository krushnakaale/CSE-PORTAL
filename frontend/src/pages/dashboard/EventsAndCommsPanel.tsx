import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, CalendarCheck, MailOpen, MessageSquarePlus } from 'lucide-react';
import { api } from '../../services/api';
import {
  EnquiryItem,
  Entry,
  FeedbackItem,
  NotificationItem,
  RegistrationItem,
  User,
} from '../../types';
import { Badge, CompactTabs, EmptyState, PaginationBar, StatusAlert } from '../../components/ui/UiPrimitives';

export function EventsAndCommsPanel({
  user,
  entries,
}: {
  user: User;
  entries: Entry[];
}) {
  const [commTab, setCommTab] = useState<'alerts' | 'events' | 'feedback' | 'enquiries'>('alerts');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const isStaffLeader = user.role === 'admin' || user.role === 'hod';

  // Events
  const publishedEvents = entries.filter((e) => e.category === 'Events' && e.published);
  const { data: registrations = [], refetch: refetchRegs } = useQuery<RegistrationItem[]>({
    queryKey: ['event-registrations', user.username],
    queryFn: () => api<RegistrationItem[]>('events/registrations'),
    enabled: commTab === 'events',
  });

  // Enquiries (HOD / Admin)
  const { data: enquiries = [], refetch: refetchEnquiries } = useQuery<EnquiryItem[]>({
    queryKey: ['enquiries'],
    queryFn: () => api<EnquiryItem[]>('enquiries'),
    enabled: isStaffLeader && commTab === 'enquiries',
  });

  // Feedback
  const { data: feedbacks = [], refetch: refetchFeedback } = useQuery<FeedbackItem[]>({
    queryKey: ['feedback', user.username],
    queryFn: () => api<FeedbackItem[]>('feedback'),
    enabled: commTab === 'feedback',
  });
  const [fbCat, setFbCat] = useState<'Academic' | 'Laboratory' | 'Event' | 'Portal' | 'General'>('Academic');
  const [fbSubj, setFbSubj] = useState('');
  const [fbMsg, setFbMsg] = useState('');
  const [fbRating, setFbRating] = useState(5);

  // Notifications
  const { data: notifications = [], refetch: refetchNotes } = useQuery<NotificationItem[]>({
    queryKey: ['notifications', user.username],
    queryFn: () => api<NotificationItem[]>('notifications'),
  });
  const [noteTitle, setNoteTitle] = useState('');
  const [noteMsg, setNoteMsg] = useState('');
  const [noteRole, setNoteRole] = useState<'all' | 'student' | 'faculty' | 'hod'>('all');
  const [notePriority, setNotePriority] = useState<'info' | 'important' | 'urgent'>('info');

  const tabs: Array<{ id: 'alerts' | 'events' | 'feedback' | 'enquiries'; label: string; badge?: number }> = [
    { id: 'alerts', label: 'Alerts', badge: notifications.filter((n) => !n.read).length || undefined },
    ...(user.role === 'student' || isStaffLeader ? [{ id: 'events' as const, label: 'Events', badge: publishedEvents.length }] : []),
    { id: 'feedback', label: 'Feedback' },
    ...(isStaffLeader ? [{ id: 'enquiries' as const, label: 'Enquiries' }] : []),
  ];

  const pageSize = 4;
  const notificationPage = Math.min(page, Math.max(1, Math.ceil(notifications.length / 5)));

  return (
    <div className="flex flex-col gap-4">
      <CompactTabs
        ariaLabel="Communications workspace sections"
        active={commTab}
        onChange={(t) => {
          setCommTab(t);
          setPage(1);
        }}
        tabs={tabs}
      />

      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />
      <StatusAlert kind="error" message={error} onClose={() => setError('')} />

      {/* 1. EVENTS */}
      {commTab === 'events' && (user.role === 'student' || isStaffLeader) && (
        <section className="flex flex-col gap-3">
          <PaginationBar page={Math.min(page, Math.max(1, Math.ceil(publishedEvents.length / pageSize)))} totalItems={publishedEvents.length} pageSize={pageSize} onPageChange={setPage} />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {publishedEvents.slice((page - 1) * pageSize, page * pageSize).map((ev) => {
              const eventRegs = registrations.filter((r) => r.event_id === ev.id);
              const joined = eventRegs.some((r) => r.username === user.username);
              return (
                <article key={ev.id} className="studio-card flex flex-col border border-line bg-surface p-3.5 shadow-xs">
                  <div className="mb-1.5 flex items-center justify-between">
                    <Badge variant="solid">EVENT #{ev.id}</Badge>
                    {isStaffLeader ? (
                      <span className="text-xs font-semibold text-muted">{eventRegs.length} registered</span>
                    ) : (
                      joined && <Badge variant="success">Registered</Badge>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-ink sm:text-base">{ev.title}</h3>
                  <p className="mt-1 line-clamp-2 flex-1 text-xs text-muted">{ev.body}</p>
                  {isStaffLeader ? (
                    <div className="mt-2.5 flex flex-wrap gap-1 border-t border-line pt-2">
                      {eventRegs.slice(0, 6).map((r) => (
                        <Badge key={r.username} variant="outline">{r.username}</Badge>
                      ))}
                      {!eventRegs.length && <span className="text-xs text-muted">No registrations yet.</span>}
                    </div>
                  ) : (
                    <div className="mt-2.5 flex gap-2 border-t border-line pt-2.5">
                      {!joined ? (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api(`events/${ev.id}/register`, 'POST');
                              setStatus(`Registered for "${ev.title}".`);
                              await refetchRegs();
                            } catch (e) {
                              setError(e instanceof Error ? e.message : 'Failed');
                            }
                          }}
                          className="studio-btn min-h-[40px] bg-accent px-4 py-1.5 text-xs font-bold text-white"
                        >
                          Register Now
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api(`events/${ev.id}/register`, 'DELETE');
                              setStatus(`Cancelled registration for "${ev.title}".`);
                              await refetchRegs();
                            } catch (e) {
                              setError(e instanceof Error ? e.message : 'Failed');
                            }
                          }}
                          className="studio-btn min-h-[40px] border border-line px-4 py-1.5 text-xs font-semibold text-muted hover:text-red-600"
                        >
                          Cancel Registration
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. NOTIFICATIONS CENTER */}
      {commTab === 'alerts' && (
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-accent-text" />
          <h2 className="text-lg font-bold text-ink">Notifications &amp; Circulars</h2>
        </div>

        {isStaffLeader && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('notifications', 'POST', {
                  title: noteTitle,
                  message: noteMsg,
                  target_role: noteRole,
                  priority: notePriority,
                });
                setNoteTitle('');
                setNoteMsg('');
                setStatus('Notification sent.');
                await refetchNotes();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed');
              }
            }}
            className="grid grid-cols-2 gap-x-2 gap-y-1.5 border-y border-line py-2 md:grid-cols-4 md:gap-2.5 md:rounded-xl md:border md:bg-surface md:p-3.5"
          >
            <input required aria-label="Notification title" placeholder="Notification title" value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} className="col-span-2 min-h-[44px] min-w-0 py-1.5" />
            <select aria-label="Notification audience" className="compact-filter-select" value={noteRole} onChange={(e) => setNoteRole(e.target.value as typeof noteRole)}>
              <option value="all">All Roles</option>
              <option value="student">Students Only</option>
              <option value="faculty">Faculty Only</option>
              <option value="hod">HOD Only</option>
            </select>
            <select aria-label="Notification priority" className="compact-filter-select" value={notePriority} onChange={(e) => setNotePriority(e.target.value as typeof notePriority)}>
              <option value="info">Info</option>
              <option value="important">Important</option>
              <option value="urgent">Urgent</option>
            </select>
            <input required aria-label="Announcement message" placeholder="Announcement message..." value={noteMsg} onChange={(e) => setNoteMsg(e.target.value)} className="col-span-2 min-h-[44px] min-w-0 py-1.5 md:col-span-3" />
            <button className="studio-btn col-span-2 min-h-[44px] justify-self-end bg-accent px-3 py-1.5 text-xs font-bold text-white md:col-span-1 md:justify-self-stretch">Broadcast Alert</button>
          </form>
        )}

        <PaginationBar page={notificationPage} totalItems={notifications.length} pageSize={5} onPageChange={setPage} />

        <div className="divide-y divide-line">
          {notifications.slice((notificationPage - 1) * 5, notificationPage * 5).map((n) => (
            <article key={n._id} className="grid min-w-0 gap-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={n.priority === 'urgent' ? 'danger' : n.priority === 'important' ? 'warning' : 'soft'}>
                    {n.priority} · {n.target_role}
                  </Badge>
                  {!n.read && <Badge variant="solid">Unread</Badge>}
                </div>
                <h4 className="mt-1 text-sm font-bold text-ink">{n.title}</h4>
                <p className="break-words text-xs leading-relaxed text-muted">{n.message}</p>
              </div>
              {!n.read && (
                <button
                  type="button"
                  onClick={async () => {
                    await api(`notifications/${n._id}/read`, 'POST');
                    await refetchNotes();
                  }}
                  className="min-h-[44px] justify-self-start text-xs font-semibold text-accent-text hover:underline sm:justify-self-end sm:px-2"
                >
                  Mark Read
                </button>
              )}
            </article>
          ))}
        </div>
      </section>
      )}

      {/* 3. PUBLIC ENQUIRIES INBOX (ADMIN/HOD) */}
      {commTab === 'enquiries' && isStaffLeader && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <MailOpen className="h-4 w-4 text-accent-text" />
            <h2 className="text-lg font-bold text-ink">Visitor Enquiries Inbox</h2>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {enquiries.map((eq) => (
              <div key={eq._id} className="studio-card flex flex-col gap-2 border border-line bg-surface p-3.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <Badge variant={eq.status === 'resolved' ? 'success' : eq.status === 'in_review' ? 'warning' : 'danger'}>
                    {eq.status}
                  </Badge>
                  <span className="font-mono text-xs text-muted">{eq.topic}</span>
                </div>
                <h4 className="text-sm font-bold text-ink">{eq.name} ({eq.email})</h4>
                <p className="text-xs text-muted">{eq.message}</p>
                <div className="mt-1 flex gap-2 border-t border-line pt-2">
                  {(['in_review', 'resolved'] as const).map((nextSt) => (
                    <button
                      key={nextSt}
                      type="button"
                      onClick={async () => {
                        await api(`enquiries/${eq._id}`, 'PATCH', {
                          status: nextSt,
                          response_note: `Marked ${nextSt} by ${user.username}`,
                        });
                        await refetchEnquiries();
                      }}
                      className="min-h-[36px] rounded-lg border border-line bg-bg px-2.5 py-1 text-xs font-semibold text-ink hover:border-accent-text"
                    >
                      Mark {nextSt}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {!enquiries.length && <EmptyState message="No public visitor enquiries yet." />}
          </div>
        </section>
      )}

      {/* 4. FEEDBACK SYSTEM */}
      {commTab === 'feedback' && (
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <MessageSquarePlus className="h-4 w-4 text-accent-text" />
          <h2 className="text-lg font-bold text-ink">Portal &amp; Academic Feedback</h2>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api('feedback', 'POST', {
                category: fbCat,
                subject: fbSubj,
                message: fbMsg,
                rating: fbRating,
              });
              setFbSubj('');
              setFbMsg('');
              setStatus('Feedback submitted.');
              await refetchFeedback();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Failed');
            }
          }}
          className="studio-card grid grid-cols-1 gap-2.5 border border-line bg-surface p-3.5 shadow-xs md:grid-cols-3"
        >
          <select value={fbCat} onChange={(e) => setFbCat(e.target.value as any)}>
            <option value="Academic">Academic</option>
            <option value="Laboratory">Laboratory</option>
            <option value="Event">Event</option>
            <option value="Portal">Portal</option>
            <option value="General">General</option>
          </select>
          <input required placeholder="Subject / Topic" value={fbSubj} onChange={(e) => setFbSubj(e.target.value)} />
          <select value={fbRating} onChange={(e) => setFbRating(Number(e.target.value))}>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>{n} Stars</option>
            ))}
          </select>
          <textarea required rows={2} placeholder="Share constructive feedback..." value={fbMsg} onChange={(e) => setFbMsg(e.target.value)} className="md:col-span-2" />
          <button className="studio-btn min-h-[40px] bg-accent px-4 py-2 text-xs font-bold text-white">Submit Feedback</button>
        </form>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {feedbacks.map((f) => (
            <div key={f._id} className="studio-card border border-line bg-surface p-3.5 shadow-xs">
              <div className="mb-1 flex items-center justify-between">
                <Badge>{f.category} · {f.rating}/5</Badge>
                <span className="text-xs text-muted">{f.username} ({f.status})</span>
              </div>
              <h4 className="text-sm font-bold text-ink">{f.subject}</h4>
              <p className="mt-1 text-xs text-muted">{f.message}</p>
              {f.reply && (
                <p className="mt-2 rounded-lg bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent-text">
                  Reply: {f.reply}
                </p>
              )}
              {isStaffLeader && f.status !== 'resolved' && (
                <button
                  type="button"
                  onClick={async () => {
                    const reply = prompt('Enter official reply:');
                    if (!reply) return;
                    await api(`feedback/${f._id}`, 'PATCH', { status: 'resolved', reply });
                    await refetchFeedback();
                  }}
                  className="mt-2 min-h-[36px] text-xs font-bold text-accent-text hover:underline"
                >
                  Reply &amp; Resolve
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
      )}
    </div>
  );
}
