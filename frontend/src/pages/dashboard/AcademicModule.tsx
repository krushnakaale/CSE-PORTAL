import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FilePlus2,
  Trash2,
} from 'lucide-react';
import { api } from '../../services/api';
import {
  AssignmentItem,
  AssignmentSubmission,
  AttendanceSummary,
  ExamResult,
  LegacyAcademicRecord,
  Subject,
  TimetableSlot,
  User,
} from '../../types';
import { Badge, CompactTabs, EmptyState, PaginationBar, StatusAlert } from '../../components/ui/UiPrimitives';

type TabId = 'overview' | 'attendance' | 'timetable' | 'assignments' | 'results' | 'subjects' | 'legacy';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export function AcademicModule({ user }: { user: User }) {
  const [tab, setTab] = useState<TabId>('overview');
  const [overviewSubTab, setOverviewSubTab] = useState<'today' | 'tasks' | 'subjects'>('today');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const isStaff = user.role !== 'student';
  const canPublishResults = user.role === 'admin' || user.role === 'hod';

  // Tab-scoped queries so hidden panels never trigger unnecessary requests
  const { data: subjects = [], refetch: refetchSubjects } = useQuery<Subject[]>({
    queryKey: ['subjects'],
    queryFn: () => api<Subject[]>('subjects'),
  });
  const { data: studentUsers = [] } = useQuery<Array<{ username: string; full_name: string }>>({
    queryKey: ['staff-students'],
    queryFn: () => api('users/students'),
    enabled: isStaff && (tab === 'attendance' || tab === 'results' || tab === 'legacy'),
  });
  const { data: summaries = [], refetch: refetchAttendance } = useQuery<AttendanceSummary[]>({
    queryKey: ['attendance-summary', user.username],
    queryFn: () => api<AttendanceSummary[]>('attendance/summary'),
    enabled: tab === 'overview' || tab === 'attendance',
  });
  const { data: timetable = [], refetch: refetchTimetable } = useQuery<TimetableSlot[]>({
    queryKey: ['timetable', user.username],
    queryFn: () => api<TimetableSlot[]>('timetable'),
    enabled: tab === 'overview' || tab === 'timetable',
  });
  const { data: assignments = [], refetch: refetchAssignments } = useQuery<AssignmentItem[]>({
    queryKey: ['assignments'],
    queryFn: () => api<AssignmentItem[]>('assignments'),
    enabled: tab === 'overview' || tab === 'assignments',
  });
  const { data: submissions = [], refetch: refetchSubmissions } = useQuery<AssignmentSubmission[]>({
    queryKey: ['submissions', user.username],
    queryFn: () => api<AssignmentSubmission[]>('submissions'),
    enabled: tab === 'overview' || tab === 'assignments',
  });
  const { data: results = [], refetch: refetchResults } = useQuery<ExamResult[]>({
    queryKey: ['results', user.username],
    queryFn: () => api<ExamResult[]>('results'),
    enabled: tab === 'overview' || tab === 'results',
  });
  const { data: legacyRows = [], refetch: refetchLegacy } = useQuery<LegacyAcademicRecord[]>({
    queryKey: ['legacy-academic', user.username],
    queryFn: () => api<LegacyAcademicRecord[]>('academic'),
    enabled: tab === 'legacy',
  });

  // Form States
  const [attSubj, setAttSubj] = useState('CS301');
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attStudent, setAttStudent] = useState('student');
  const [attStatus, setAttStatus] = useState<'present' | 'absent' | 'leave'>('present');

  const [ttSem, setTtSem] = useState('Semester VI');
  const [ttDay, setTtDay] = useState<(typeof DAYS)[number]>('Monday');
  const [ttStart, setTtStart] = useState('13:00');
  const [ttEnd, setTtEnd] = useState('14:00');
  const [ttSubj, setTtSubj] = useState('CS301');
  const [ttFaculty, setTtFaculty] = useState('faculty');
  const [ttRoom, setTtRoom] = useState('B-303');
  const [ttType, setTtType] = useState<'Lecture' | 'Practical' | 'Tutorial' | 'Seminar'>('Lecture');

  const [asgSubj, setAsgSubj] = useState('CS301');
  const [asgTitle, setAsgTitle] = useState('');
  const [asgInst, setAsgInst] = useState('');
  const [asgDue, setAsgDue] = useState('2026-05-25');
  const [asgMarks, setAsgMarks] = useState(20);

  const [submitTargetId, setSubmitTargetId] = useState<string | null>(null);
  const [subUrl, setSubUrl] = useState('');
  const [subNotes, setSubNotes] = useState('');

  const [gradeTargetId, setGradeTargetId] = useState<string | null>(null);
  const [gradeMarks, setGradeMarks] = useState(18);
  const [gradeFeedback, setGradeFeedback] = useState('');

  const [resStudent, setResStudent] = useState('student');
  const [resSem, setResSem] = useState('Semester VI');
  const [resSubj, setResSubj] = useState('CS301');
  const [resExam, setResExam] = useState<'Mid-Sem' | 'End-Sem' | 'Practical' | 'Internal'>('Mid-Sem');
  const [resObtained, setResObtained] = useState(25);
  const [resMax, setResMax] = useState(30);
  const [resPublished, setResPublished] = useState(false);

  const [subjCode, setSubjCode] = useState('');
  const [subjName, setSubjName] = useState('');
  const [subjSem, setSubjSem] = useState('Semester VI');
  const [subjCredits, setSubjCredits] = useState(4);

  const [legKind, setLegKind] = useState('attendance');
  const [legTitle, setLegTitle] = useState('');
  const [legDetails, setLegDetails] = useState('');
  const [legStudent, setLegStudent] = useState('');

  const [attPage, setAttPage] = useState(1);

  const notify = (msg: string) => {
    setErrorMsg('');
    setStatusMsg(msg);
  };
  const fail = (err: unknown) => {
    setStatusMsg('');
    setErrorMsg(err instanceof Error ? err.message : String(err));
  };

  const tabs: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: isStaff ? 'Task Desk' : 'Overview', icon: BookOpen },
    { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
    { id: 'timetable', label: 'Timetable', icon: CalendarClock },
    { id: 'assignments', label: 'Assignments', icon: FilePlus2 },
    { id: 'results', label: 'Results', icon: Award },
    { id: 'subjects', label: 'Subjects', icon: BookOpen },
    { id: 'legacy', label: 'Logs', icon: BookOpen },
  ];

  // Role-aware Overview computations from live MongoDB responses
  const avgAttendance = summaries.length
    ? Math.round(summaries.reduce((acc, s) => acc + Number(s.percentage || 0), 0) / summaries.length)
    : 0;
  const lowAttCount = summaries.filter((s) => s.below_threshold).length;
  const myPendingAsgs = assignments.filter((a) => !submissions.some((s) => s.assignment_id === a._id));
  const ungradedSubs = submissions.filter((s) => s.marks === null || s.marks === undefined);
  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date().getDay()];
  const todaysSlots = timetable.filter((t) => t.day === weekday);
  const displaySlots = (todaysSlots.length ? todaysSlots : timetable).slice(0, 4);
  const avgMarksPct = results.length
    ? Math.round(results.reduce((a, r) => a + (r.max_marks ? (r.marks_obtained / r.max_marks) * 100 : 0), 0) / results.length)
    : null;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-accent-text">
            STRUCTURED ACADEMIC SUITE
          </span>
          <h2 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
            {isStaff ? 'Faculty & Academic Workspace' : 'Student Academic Workspace'}
          </h2>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {user.semester && <Badge variant="solid">{user.semester}{user.division ? ` · Div ${user.division}` : ''}</Badge>}
          <Badge variant="outline">{subjects.length} subjects</Badge>
        </div>
      </div>

      {/* Compact Single-Row Scrollable Tab Switcher */}
      <CompactTabs
        ariaLabel="Academic modules"
        active={tab}
        onChange={setTab}
        tabs={tabs}
      />

      <StatusAlert kind="success" message={statusMsg} onClose={() => setStatusMsg('')} />
      <StatusAlert kind="error" message={errorMsg} onClose={() => setErrorMsg('')} />

      {/* 0. COMPACT ROLE-AWARE OVERVIEW */}
      {tab === 'overview' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            {isStaff ? (
              <>
                <button type="button" onClick={() => setTab('timetable')} className="studio-card border border-line bg-surface p-3 text-left shadow-xs hover:border-accent-text">
                  <span className="text-[11px] font-semibold text-muted">Today / Total Classes</span>
                  <div className="mt-0.5 text-xl font-extrabold text-ink">{todaysSlots.length} / {timetable.length}</div>
                </button>
                <button type="button" onClick={() => setTab('attendance')} className="studio-card border border-line bg-surface p-3 text-left shadow-xs hover:border-accent-text">
                  <span className="text-[11px] font-semibold text-muted">Attendance Logs</span>
                  <div className="mt-0.5 text-xl font-extrabold text-ink">{summaries.length}</div>
                </button>
                <button type="button" onClick={() => setTab('assignments')} className="studio-card border border-line bg-surface p-3 text-left shadow-xs hover:border-accent-text">
                  <span className="text-[11px] font-semibold text-muted">Pending Grades</span>
                  <div className="mt-0.5 text-xl font-extrabold text-accent-text">{ungradedSubs.length}</div>
                </button>
                <button type="button" onClick={() => setTab('results')} className="studio-card border border-line bg-surface p-3 text-left shadow-xs hover:border-accent-text">
                  <span className="text-[11px] font-semibold text-muted">Result Entries</span>
                  <div className="mt-0.5 text-xl font-extrabold text-ink">{results.length}</div>
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => setTab('attendance')} className="studio-card border border-line bg-surface p-3 text-left shadow-xs hover:border-accent-text">
                  <span className="text-[11px] font-semibold text-muted">Avg Attendance</span>
                  <div className={`mt-0.5 text-xl font-extrabold ${lowAttCount > 0 ? 'text-amber-600' : 'text-accent-text'}`}>{avgAttendance}%</div>
                </button>
                <button type="button" onClick={() => setTab('results')} className="studio-card border border-line bg-surface p-3 text-left shadow-xs hover:border-accent-text">
                  <span className="text-[11px] font-semibold text-muted">Exam Performance</span>
                  <div className="mt-0.5 text-xl font-extrabold text-ink">{avgMarksPct !== null ? `${avgMarksPct}%` : '—'}</div>
                </button>
                <button type="button" onClick={() => setTab('subjects')} className="studio-card border border-line bg-surface p-3 text-left shadow-xs hover:border-accent-text">
                  <span className="text-[11px] font-semibold text-muted">Subjects</span>
                  <div className="mt-0.5 text-xl font-extrabold text-ink">{subjects.length}</div>
                </button>
                <button type="button" onClick={() => setTab('assignments')} className="studio-card border border-line bg-surface p-3 text-left shadow-xs hover:border-accent-text">
                  <span className="text-[11px] font-semibold text-muted">Pending Tasks</span>
                  <div className="mt-0.5 text-xl font-extrabold text-accent-text">{myPendingAsgs.length}</div>
                </button>
              </>
            )}
          </div>

          <div className="studio-card border border-line bg-surface p-4 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <CompactTabs
                ariaLabel="Daily workspace breakdown"
                active={overviewSubTab}
                onChange={setOverviewSubTab}
                tabs={[
                  { id: 'today', label: todaysSlots.length ? `${weekday} Classes` : 'Classes Preview', badge: displaySlots.length },
                  { id: 'tasks', label: isStaff ? 'Grading Queue' : 'Pending Tasks', badge: isStaff ? ungradedSubs.length : myPendingAsgs.length },
                  { id: 'subjects', label: 'Attendance & Subjects', badge: summaries.length || subjects.length },
                ]}
              />
            </div>

            {overviewSubTab === 'today' && (
              <div className="space-y-2">
                {displaySlots.map((slot) => (
                  <div key={slot._id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg px-3 py-2 text-xs">
                    <div>
                      <strong className="font-mono text-accent-text">{slot.subject_code}</strong> ·{' '}
                      <span className="font-bold text-ink">{slot.day} {slot.start_time}–{slot.end_time}</span>
                    </div>
                    <span className="text-muted">Room {slot.room} · {slot.slot_type}</span>
                  </div>
                ))}
                {!displaySlots.length && <p className="text-xs text-muted">No timetable slots configured yet.</p>}
                <button type="button" onClick={() => setTab('timetable')} className="mt-1 inline-flex min-h-[44px] sm:min-h-[36px] items-center text-xs font-bold text-accent-text hover:underline">
                  Open Full Timetable →
                </button>
              </div>
            )}

            {overviewSubTab === 'tasks' && (
              <div className="space-y-2">
                {(isStaff ? ungradedSubs : myPendingAsgs).slice(0, 4).map((item: any) => (
                  <div key={item._id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg px-3 py-2 text-xs">
                    <span className="truncate font-bold text-ink">
                      {isStaff ? `Submission by ${item.student}` : `${item.subject_code}: ${item.title}`}
                    </span>
                    <Badge variant="warning">{isStaff ? 'Grade Now' : `Due ${item.due_date || 'TBA'}`}</Badge>
                  </div>
                ))}
                {!(isStaff ? ungradedSubs : myPendingAsgs).length && (
                  <p className="text-xs text-muted">{isStaff ? 'All submitted assignments are graded.' : 'Zero pending assignments right now.'}</p>
                )}
                <button type="button" onClick={() => setTab('assignments')} className="mt-1 inline-flex min-h-[44px] sm:min-h-[36px] items-center text-xs font-bold text-accent-text hover:underline">
                  Open Assignments &amp; Submissions →
                </button>
              </div>
            )}

            {overviewSubTab === 'subjects' && (
              <div className="space-y-2">
                {summaries.slice(0, 5).map((s) => (
                  <div key={`${s.student}-${s.subject_code}`} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg px-3 py-2 text-xs">
                    <span className="truncate font-semibold text-ink">
                      <strong className="font-mono text-accent-text">{s.subject_code}</strong> {s.subject_name}
                    </span>
                    <Badge variant={s.below_threshold ? 'danger' : 'success'}>{s.percentage}%</Badge>
                  </div>
                ))}
                {!summaries.length && <p className="text-xs text-muted">No attendance records recorded yet.</p>}
                <button type="button" onClick={() => setTab('attendance')} className="mt-1 inline-flex min-h-[44px] sm:min-h-[36px] items-center text-xs font-bold text-accent-text hover:underline">
                  Open Full Attendance →
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 1. ATTENDANCE */}
      {tab === 'attendance' && (
        <div className="flex flex-col gap-4">
          {isStaff && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('attendance/mark', 'POST', {
                    subject_code: attSubj,
                    date: attDate,
                    records: [{ student: attStudent, status: attStatus }],
                  });
                  notify(`Saved attendance (${attStatus}) for ${attStudent} in ${attSubj} on ${attDate}.`);
                  await refetchAttendance();
                } catch (err) {
                  fail(err);
                }
              }}
              className="studio-card grid grid-cols-1 gap-4 border border-line bg-surface p-5 shadow-xs md:grid-cols-5 md:items-end"
            >
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Subject
                <select value={attSubj} onChange={(e) => setAttSubj(e.target.value)}>
                  {(subjects.length ? subjects : [{ code: 'CS301', name: 'Operating Systems' }]).map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Date
                <input type="date" required value={attDate} onChange={(e) => setAttDate(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Student
                <select value={attStudent} onChange={(e) => setAttStudent(e.target.value)}>
                  {(studentUsers.length ? studentUsers : [{ username: 'student', full_name: 'Demo Student' }]).map(
                    (s) => (
                      <option key={s.username} value={s.username}>
                        {s.username} ({s.full_name})
                      </option>
                    )
                  )}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Status
                <select
                  value={attStatus}
                  onChange={(e) => setAttStatus(e.target.value as 'present' | 'absent' | 'leave')}
                >
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="leave">Approved Leave</option>
                </select>
              </label>
              <button className="studio-btn bg-accent px-4 py-2.5 text-xs font-bold text-white hover:brightness-90">
                Save Attendance
              </button>
            </form>
          )}

          <PaginationBar
            page={Math.min(attPage, Math.max(1, Math.ceil(summaries.length / 6)))}
            totalItems={summaries.length}
            pageSize={6}
            onPageChange={setAttPage}
          />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {summaries.slice((attPage - 1) * 6, attPage * 6).map((s) => (
              <div
                key={`${s.student}-${s.subject_code}`}
                className="studio-card flex flex-col gap-3 border border-line bg-surface p-5 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="solid">{s.subject_code}</Badge>
                  {s.below_threshold ? (
                    <Badge variant="danger">
                      <AlertTriangle className="h-3 w-3" /> Below 75%
                    </Badge>
                  ) : (
                    <Badge variant="success">
                      <CheckCircle2 className="h-3 w-3" /> Eligible
                    </Badge>
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold text-ink">{s.subject_name}</h3>
                  <p className="text-xs text-muted">
                    Student: <strong className="text-ink">{s.student}</strong> · {s.present}/{s.total} classes attended
                  </p>
                </div>
                <div className="mt-auto">
                  <div className="mb-1 flex justify-between text-xs font-bold">
                    <span className="text-muted">Percentage</span>
                    <span className={s.below_threshold ? 'text-red-600' : 'text-accent-text'}>
                      {s.percentage}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-bg">
                    <div
                      className={`h-full transition-all ${s.below_threshold ? 'bg-red-500' : 'bg-accent'}`}
                      style={{ width: `${Math.min(100, s.percentage)}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {!summaries.length && (
            <EmptyState message="No structured attendance entries recorded yet." />
          )}
        </div>
      )}

      {/* 2. TIMETABLE */}
      {tab === 'timetable' && (
        <div className="flex flex-col gap-6">
          {isStaff && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('timetable', 'POST', {
                    semester: ttSem,
                    day: ttDay,
                    start_time: ttStart,
                    end_time: ttEnd,
                    subject_code: ttSubj,
                    faculty_username: ttFaculty,
                    room: ttRoom,
                    slot_type: ttType,
                  });
                  notify(`Added ${ttDay} slot (${ttStart}–${ttEnd}) in ${ttRoom} without conflicts.`);
                  await refetchTimetable();
                } catch (err) {
                  fail(err);
                }
              }}
              className="studio-card grid grid-cols-1 gap-3 border border-line bg-surface p-5 shadow-xs sm:grid-cols-2 lg:grid-cols-4"
            >
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Semester
                <input required value={ttSem} onChange={(e) => setTtSem(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Day
                <select value={ttDay} onChange={(e) => setTtDay(e.target.value as (typeof DAYS)[number])}>
                  {DAYS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Start Time
                <input type="time" required value={ttStart} onChange={(e) => setTtStart(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                End Time
                <input type="time" required value={ttEnd} onChange={(e) => setTtEnd(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Subject Code
                <input required value={ttSubj} onChange={(e) => setTtSubj(e.target.value.toUpperCase())} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Faculty Username
                <input required value={ttFaculty} onChange={(e) => setTtFaculty(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Room / Lab
                <input required value={ttRoom} onChange={(e) => setTtRoom(e.target.value)} />
              </label>
              <div className="flex items-end gap-2">
                <select
                  aria-label="Slot type"
                  value={ttType}
                  onChange={(e) => setTtType(e.target.value as any)}
                  className="flex-1"
                >
                  <option value="Lecture">Lecture</option>
                  <option value="Practical">Practical</option>
                  <option value="Tutorial">Tutorial</option>
                  <option value="Seminar">Seminar</option>
                </select>
                <button className="studio-btn bg-accent px-4 py-2.5 text-xs font-bold text-white hover:brightness-90">
                  Add Slot
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {DAYS.map((day) => {
              const daySlots = timetable.filter((s) => s.day === day);
              return (
                <div key={day} className="studio-card flex flex-col gap-3 border border-line bg-surface p-4 shadow-xs">
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <h3 className="text-sm font-extrabold uppercase tracking-wider text-ink">{day}</h3>
                    <span className="font-mono text-xs text-muted">{daySlots.length} slots</span>
                  </div>
                  {daySlots.map((slot) => (
                    <div key={slot._id} className="rounded-xl border border-line bg-bg p-3 text-xs">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-mono font-bold text-accent-text">
                          {slot.start_time} – {slot.end_time}
                        </span>
                        <Badge>{slot.slot_type}</Badge>
                      </div>
                      <div className="font-bold text-ink">
                        {slot.subject_code} · {slot.semester}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-muted">
                        <span>Room {slot.room} · {slot.faculty_username}</span>
                        {isStaff && (
                          <button
                            type="button"
                            aria-label="Delete slot"
                            onClick={async () => {
                              try {
                                await api(`timetable/${slot._id}`, 'DELETE');
                                await refetchTimetable();
                              } catch (err) {
                                fail(err);
                              }
                            }}
                            className="text-red-600 hover:underline"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {!daySlots.length && <p className="text-xs text-muted">No sessions scheduled.</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. ASSIGNMENTS & SUBMISSIONS */}
      {tab === 'assignments' && (
        <div className="flex flex-col gap-6">
          {isStaff && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('assignments', 'POST', {
                    subject_code: asgSubj,
                    title: asgTitle,
                    instructions: asgInst,
                    due_date: asgDue,
                    max_marks: asgMarks,
                  });
                  setAsgTitle('');
                  setAsgInst('');
                  notify('Published new assignment.');
                  await refetchAssignments();
                } catch (err) {
                  fail(err);
                }
              }}
              className="studio-card flex flex-col gap-3 border border-line bg-surface p-5 shadow-xs"
            >
              <h3 className="text-center text-base font-bold text-ink">Create assignment</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  required
                  placeholder="Subject (e.g. CS302)"
                  value={asgSubj}
                  onChange={(e) => setAsgSubj(e.target.value.toUpperCase())}
                />
                <input
                  required
                  type="date"
                  value={asgDue}
                  onChange={(e) => setAsgDue(e.target.value)}
                />
                <input
                  required
                  type="number"
                  min={1}
                  max={200}
                  value={asgMarks}
                  onChange={(e) => setAsgMarks(Number(e.target.value))}
                  placeholder="Max marks"
                />
              </div>
              <input
                required
                placeholder="Assignment title"
                value={asgTitle}
                onChange={(e) => setAsgTitle(e.target.value)}
              />
              <textarea
                required
                rows={2}
                placeholder="Instructions & evaluation criteria..."
                value={asgInst}
                onChange={(e) => setAsgInst(e.target.value)}
              />
              <div>
                <button className="studio-btn bg-accent px-5 py-2 text-xs font-bold text-white hover:brightness-90">
                  Publish Assignment
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {assignments.map((asg) => {
              const mySub = submissions.find((s) => s.assignment_id === asg._id && s.student === user.username);
              const asgSubs = submissions.filter((s) => s.assignment_id === asg._id);

              return (
                <article key={asg._id} className="studio-card flex flex-col gap-3 border border-line bg-surface p-5 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="solid">{asg.subject_code}</Badge>
                    <span className="font-mono text-xs font-semibold text-muted">
                      Due {asg.due_date} · {asg.max_marks} marks
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-ink">{asg.title}</h3>
                  <p className="text-sm text-muted">{asg.instructions}</p>

                  {user.role === 'student' && (
                    <div className="mt-auto border-t border-line pt-3">
                      {mySub ? (
                        <div className="rounded-xl border border-line bg-bg p-3 text-xs">
                          <div className="flex items-center justify-between">
                            <Badge variant={mySub.status === 'graded' ? 'success' : 'soft'}>
                              {mySub.status} {mySub.is_late ? '(Late)' : ''}
                            </Badge>
                            {mySub.marks !== null && (
                              <strong className="text-sm text-accent-text">
                                {mySub.marks} / {asg.max_marks}
                              </strong>
                            )}
                          </div>
                          <p className="mt-1.5 text-ink">{mySub.notes}</p>
                          {mySub.feedback && (
                            <p className="mt-1 font-semibold text-accent-text">
                              Feedback: {mySub.feedback}
                            </p>
                          )}
                        </div>
                      ) : submitTargetId === asg._id ? (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            try {
                              await api(`assignments/${asg._id}/submit`, 'POST', {
                                submission_url: subUrl,
                                notes: subNotes,
                              });
                              setSubmitTargetId(null);
                              setSubUrl('');
                              setSubNotes('');
                              notify(`Submitted "${asg.title}".`);
                              await refetchSubmissions();
                            } catch (err) {
                              fail(err);
                            }
                          }}
                          className="flex flex-col gap-2"
                        >
                          <input
                            placeholder="GitHub repo / Google Drive URL"
                            value={subUrl}
                            onChange={(e) => setSubUrl(e.target.value)}
                          />
                          <textarea
                            required
                            rows={2}
                            placeholder="Submission notes..."
                            value={subNotes}
                            onChange={(e) => setSubNotes(e.target.value)}
                          />
                          <div className="flex gap-2">
                            <button className="studio-btn bg-accent px-4 py-1.5 text-xs font-bold text-white">
                              Submit Work
                            </button>
                            <button
                              type="button"
                              onClick={() => setSubmitTargetId(null)}
                              className="studio-btn border border-line px-3 py-1.5 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSubmitTargetId(asg._id)}
                          className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white hover:brightness-90"
                        >
                          Submit Assignment
                        </button>
                      )}
                    </div>
                  )}

                  {isStaff && (
                    <div className="mt-auto border-t border-line pt-3">
                      <div className="mb-2 text-xs font-bold text-muted">
                        Student Submissions ({asgSubs.length})
                      </div>
                      {asgSubs.map((sub) => (
                        <div key={sub._id} className="mb-2 rounded-xl border border-line bg-bg p-3 text-xs">
                          <div className="flex items-center justify-between">
                            <strong className="text-ink">{sub.student}</strong>
                            <Badge variant={sub.status === 'graded' ? 'success' : 'warning'}>
                              {sub.marks !== null ? `${sub.marks}/${asg.max_marks}` : 'Pending Grade'}
                            </Badge>
                          </div>
                          <p className="mt-1 text-muted">{sub.notes}</p>
                          {sub.submission_url && (
                            <a
                              href={sub.submission_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-block text-accent-text underline"
                            >
                              View submission link ↗
                            </a>
                          )}
                          {gradeTargetId === sub._id ? (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                try {
                                  await api(`submissions/${sub._id}/grade`, 'PATCH', {
                                    marks: gradeMarks,
                                    feedback: gradeFeedback,
                                  });
                                  setGradeTargetId(null);
                                  notify(`Graded ${sub.student}.`);
                                  await refetchSubmissions();
                                } catch (err) {
                                  fail(err);
                                }
                              }}
                              className="mt-2 flex flex-col gap-2"
                            >
                              <input
                                type="number"
                                min={0}
                                max={asg.max_marks}
                                value={gradeMarks}
                                onChange={(e) => setGradeMarks(Number(e.target.value))}
                              />
                              <input
                                placeholder="Feedback remarks..."
                                value={gradeFeedback}
                                onChange={(e) => setGradeFeedback(e.target.value)}
                              />
                              <button className="studio-btn bg-accent px-3 py-1.5 text-xs font-bold text-white">
                                Save Grade
                              </button>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setGradeTargetId(sub._id);
                                setGradeMarks(sub.marks ?? asg.max_marks);
                                setGradeFeedback(sub.feedback || '');
                              }}
                              className="mt-2 block text-xs font-bold text-accent-text hover:underline"
                            >
                              {sub.status === 'graded' ? 'Update Grade' : 'Grade Submission'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          {!assignments.length && <EmptyState message="No assignments published yet." />}
        </div>
      )}

      {/* 4. RESULTS */}
      {tab === 'results' && (
        <div className="flex flex-col gap-6">
          {isStaff && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('results', 'POST', {
                    student: resStudent,
                    semester: resSem,
                    subject_code: resSubj,
                    exam_type: resExam,
                    marks_obtained: resObtained,
                    max_marks: resMax,
                    published: canPublishResults && resPublished,
                  });
                  notify(`Saved exam result for ${resStudent} (${resSubj}).`);
                  await refetchResults();
                } catch (err) {
                  fail(err);
                }
              }}
              className="studio-card grid grid-cols-1 gap-3 border border-line bg-surface p-5 shadow-xs sm:grid-cols-3 lg:grid-cols-7 lg:items-end"
            >
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Student
                <select value={resStudent} onChange={(e) => setResStudent(e.target.value)}>
                  {(studentUsers.length ? studentUsers : [{ username: 'student', full_name: 'Student' }]).map((s) => (
                    <option key={s.username} value={s.username}>{s.username}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Semester
                <input value={resSem} onChange={(e) => setResSem(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Subject
                <input value={resSubj} onChange={(e) => setResSubj(e.target.value.toUpperCase())} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Exam
                <select value={resExam} onChange={(e) => setResExam(e.target.value as any)}>
                  <option value="Mid-Sem">Mid-Sem</option>
                  <option value="End-Sem">End-Sem</option>
                  <option value="Practical">Practical</option>
                  <option value="Internal">Internal</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Obtained / Max
                <div className="flex gap-1">
                  <input type="number" value={resObtained} onChange={(e) => setResObtained(Number(e.target.value))} className="w-1/2" />
                  <input type="number" value={resMax} onChange={(e) => setResMax(Number(e.target.value))} className="w-1/2" />
                </div>
              </label>
              {canPublishResults && (
                <label className="flex items-center gap-2 py-2 text-xs font-semibold text-ink">
                  <input type="checkbox" checked={resPublished} onChange={(e) => setResPublished(e.target.checked)} />
                  Publish
                </label>
              )}
              <button className="studio-btn bg-accent px-4 py-2.5 text-xs font-bold text-white">
                Save Result
              </button>
            </form>
          )}

          <div className="studio-card overflow-x-auto border border-line bg-surface p-5 shadow-xs">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line font-mono text-xs uppercase text-muted">
                  <th className="py-2 pr-4">Student</th>
                  <th className="py-2 pr-4">Subject</th>
                  <th className="py-2 pr-4">Exam</th>
                  <th className="py-2 pr-4">Score</th>
                  <th className="py-2 pr-4">Grade</th>
                  <th className="py-2 pr-4">Status</th>
                  {canPublishResults && <th className="py-2">Action</th>}
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r._id} className="border-b border-line/60 last:border-b-0">
                    <td className="py-3 pr-4 font-semibold text-ink">{r.student}</td>
                    <td className="py-3 pr-4 font-mono text-xs text-accent-text">{r.subject_code} ({r.semester})</td>
                    <td className="py-3 pr-4 text-muted">{r.exam_type}</td>
                    <td className="py-3 pr-4 font-bold text-ink">
                      {r.marks_obtained} / {r.max_marks} ({r.percentage}%)
                    </td>
                    <td className="py-3 pr-4">
                      <Badge variant="solid">{r.grade}</Badge>
                    </td>
                    <td className="py-3 pr-4">
                      <Badge variant={r.published ? 'success' : 'warning'}>
                        {r.published ? 'Published' : 'Draft'}
                      </Badge>
                    </td>
                    {canPublishResults && (
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={async () => {
                            await api(`results/${r._id}/publish?published=${!r.published}`, 'PATCH');
                            await refetchResults();
                          }}
                          className="text-xs font-bold text-accent-text hover:underline"
                        >
                          {r.published ? 'Unpublish' : 'Publish'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {!results.length && (
              <p className="py-4 text-center text-sm text-muted">No published examination results available yet.</p>
            )}
          </div>
        </div>
      )}

      {/* 5. SUBJECTS */}
      {tab === 'subjects' && (
        <div className="flex flex-col gap-5">
          {isStaff && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('subjects', 'POST', {
                    code: subjCode,
                    name: subjName,
                    semester: subjSem,
                    credits: subjCredits,
                    faculty_username: user.username,
                  });
                  setSubjCode('');
                  setSubjName('');
                  notify(`Added subject ${subjCode.toUpperCase()}.`);
                  await refetchSubjects();
                } catch (err) {
                  fail(err);
                }
              }}
              className="studio-card grid grid-cols-1 gap-3 border border-line bg-surface p-5 shadow-xs sm:grid-cols-5 sm:items-end"
            >
              <input required placeholder="Code (e.g. CS305)" value={subjCode} onChange={(e) => setSubjCode(e.target.value)} />
              <input required placeholder="Subject name" value={subjName} onChange={(e) => setSubjName(e.target.value)} className="sm:col-span-2" />
              <input required placeholder="Semester" value={subjSem} onChange={(e) => setSubjSem(e.target.value)} />
              <button className="studio-btn bg-accent px-4 py-2.5 text-xs font-bold text-white">
                Add Subject ({subjCredits} cr)
              </button>
            </form>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {subjects.map((s) => (
              <div key={s._id} className="studio-card border border-line bg-surface p-5 shadow-xs">
                <div className="mb-2 flex items-center justify-between">
                  <Badge variant="solid">{s.code}</Badge>
                  <span className="font-mono text-xs text-muted">{s.credits} Credits</span>
                </div>
                <h3 className="text-base font-bold text-ink">{s.name}</h3>
                <p className="mt-1 text-xs text-muted">
                  {s.semester} · Coordinator: {s.faculty_username || 'TBA'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. LEGACY NOTES & LOGS */}
      {tab === 'legacy' && (
        <div className="flex flex-col gap-5">
          {isStaff && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('academic', 'POST', {
                    kind: legKind,
                    title: legTitle,
                    details: legDetails,
                    student: legStudent,
                  });
                  setLegTitle('');
                  setLegDetails('');
                  setLegStudent('');
                  notify('Saved academic log entry.');
                  await refetchLegacy();
                } catch (err) {
                  fail(err);
                }
              }}
              className="studio-card flex flex-col gap-3 border border-line bg-surface p-5 shadow-xs"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <select value={legKind} onChange={(e) => setLegKind(e.target.value)}>
                  <option value="attendance">attendance</option>
                  <option value="timetable">timetable</option>
                  <option value="assignments">assignments</option>
                  <option value="results">results</option>
                </select>
                <input required placeholder="Title" value={legTitle} onChange={(e) => setLegTitle(e.target.value)} />
                <input placeholder="Student username (if specific)" value={legStudent} onChange={(e) => setLegStudent(e.target.value)} />
              </div>
              <textarea required rows={2} placeholder="Details..." value={legDetails} onChange={(e) => setLegDetails(e.target.value)} />
              <div>
                <button className="studio-btn bg-accent px-4 py-2 text-xs font-bold text-white">Save Log</button>
              </div>
            </form>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {legacyRows.map((r) => (
              <div key={r._id} className="studio-card border border-line bg-surface p-5 shadow-xs">
                <div className="mb-2 flex items-center justify-between">
                  <Badge>{r.kind}</Badge>
                  <span className="text-xs text-muted">{r.student || 'Shared'} · {r.owner}</span>
                </div>
                <h3 className="text-base font-bold text-ink">{r.title}</h3>
                <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{r.details}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
