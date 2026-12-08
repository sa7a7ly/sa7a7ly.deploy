import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import logo from '../images/image.png';
import {
  getClassrooms,
  getClassroom,
  getClassroomStudents,
  getMockExams,
  getMockExam,
  createMockExam,
  updateMockExam,
  deleteMockExam,
} from '../services/api';
import { PageSummary, StatGrid, StatCard } from '../components/PageSummary';
import { computeExamStats, formatNumber } from '../utils/mockExamStats';
import { downloadStudentReports, downloadClassSummary } from '../utils/reportPdf';

const inputCls =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm transition placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';
const labelCls = 'mb-1.5 block text-xs font-semibold text-slate-600';
const btnSecondary =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2';
const btnPrimary =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2';
const btnBrand =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2';

const Icon = ({ d, className = 'h-4 w-4' }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const ICON = {
  download: 'M12 4v11m0 0-4-4m4 4 4-4M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  back: 'M15 18l-6-6 6-6',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5ZM14 3v5h5',
};

const toDateInput = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

const scoreToString = (v) => (v === null || v === undefined ? '' : String(v));

const idOf = (value) => (value && typeof value === 'object' ? value._id : value)?.toString?.() || '';

// Merges the classroom roster with saved results so every current student has a row.
const buildResults = (roster, saved = [], sectionCount) => {
  const byId = new Map(saved.map((r) => [idOf(r.studentId), r]));
  const rows = roster.map((student) => {
    const prev = byId.get(student._id);
    byId.delete(student._id);
    return {
      studentId: student._id,
      studentName: student.name || prev?.studentName || '',
      scores: Array.from({ length: sectionCount }, (_, i) => scoreToString(prev?.scores?.[i])),
      absent: Boolean(prev?.absent),
      comment: prev?.comment || '',
      left: false,
    };
  });
  byId.forEach((prev, id) => {
    rows.push({
      studentId: id,
      studentName: prev.studentName || '',
      scores: Array.from({ length: sectionCount }, (_, i) => scoreToString(prev?.scores?.[i])),
      absent: Boolean(prev.absent),
      comment: prev.comment || '',
      left: true,
    });
  });
  return rows.sort((a, b) => String(a.studentName).localeCompare(String(b.studentName)));
};

const AutoTextarea = ({ value, onChange, placeholder, minRows = 1, className = '' }) => (
  <textarea
    value={value}
    onChange={onChange}
    placeholder={placeholder}
    rows={Math.max(minRows, Math.min(6, String(value || '').split('\n').length))}
    className={`${inputCls} resize-y ${className}`}
  />
);

const ScoreInput = ({ value, max, onChange, disabled, label }) => {
  const n = Number(value);
  const invalid = value !== '' && (!Number.isFinite(n) || n < 0 || n > Number(max));
  return (
    <input
      type="number"
      inputMode="decimal"
      min="0"
      max={max}
      step="any"
      value={value}
      disabled={disabled}
      aria-label={label}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full min-w-[4.5rem] rounded-lg border px-2 py-2 text-center text-sm font-semibold tabular-nums shadow-sm focus:outline-none focus:ring-2 disabled:bg-slate-100 disabled:text-slate-400 ${
        invalid
          ? 'border-red-300 bg-red-50 text-red-700 focus:ring-red-500/20'
          : 'border-slate-200 bg-white text-slate-900 focus:border-emerald-500 focus:ring-emerald-500/20'
      }`}
      dir="ltr"
    />
  );
};

const BandPill = ({ band, t }) =>
  band ? (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold"
      style={{ backgroundColor: `${band.color}14`, color: band.color }}
    >
      {t(`reports.bands.${band.key}`)}
    </span>
  ) : null;

const GenerateReportsPage = () => {
  const { user, logout } = useAuth();
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [classrooms, setClassrooms] = useState([]);
  const [classroomId, setClassroomId] = useState(searchParams.get('classroomId') || '');
  const [classroomInfo, setClassroomInfo] = useState(null);
  const [roster, setRoster] = useState([]);
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingClass, setLoadingClass] = useState(false);
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');

  const dashboardPath =
    user?.role === 'ASSISTANT' ? '/assistant-dashboard' : user?.role === 'ADMIN' ? '/admin/classrooms' : '/teacher-dashboard';

  // Classrooms this user can manage
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const res = await getClassrooms();
        const mine = (res.data || []).filter((c) => {
          if (user?.role === 'ADMIN') return true;
          if (user?.role === 'TEACHER') return idOf(c.teacherId) === user._id;
          if (user?.role === 'ASSISTANT') return (c.assistantIds || []).some((a) => idOf(a) === user._id);
          return false;
        });
        if (!active) return;
        setClassrooms(mine);
        if (!classroomId && mine.length === 1) setClassroomId(mine[0]._id);
      } catch (err) {
        if (active) setError(t('reports.errors.loadClassrooms'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?._id, user?.role]);

  const loadExams = useCallback(async (id) => {
    const res = await getMockExams(id);
    setExams(res.data || []);
  }, []);

  // Roster + saved exams for the selected classroom
  useEffect(() => {
    if (!classroomId) {
      setRoster([]);
      setExams([]);
      setClassroomInfo(null);
      return;
    }
    let active = true;
    setDraft(null);
    setDirty(false);
    setSearchParams({ classroomId }, { replace: true });
    (async () => {
      try {
        setLoadingClass(true);
        setError('');
        const [cls, students] = await Promise.all([getClassroom(classroomId), getClassroomStudents(classroomId)]);
        if (!active) return;
        setClassroomInfo(cls.data);
        setRoster(
          (students.data || [])
            .filter((s) => !s.role || s.role === 'STUDENT')
            .map((s) => ({ _id: s._id, name: s.name, email: s.email }))
        );
        await loadExams(classroomId);
      } catch (err) {
        if (active) setError(err.response?.data?.message || t('reports.errors.loadClassroom'));
      } finally {
        if (active) setLoadingClass(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classroomId]);

  // Warn before leaving with unsaved grades
  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const update = (fn) => {
    setDraft((prev) => {
      const next = fn(prev);
      return next;
    });
    setDirty(true);
    setNotice('');
  };

  const confirmDiscard = () => !dirty || window.confirm(t('reports.unsavedConfirm'));

  const startNew = () => {
    if (!confirmDiscard()) return;
    setDraft({
      _id: null,
      title: '',
      subject: '',
      examDate: toDateInput(new Date()),
      passPercent: '50',
      sections: [{ name: t('reports.defaultSection'), maxMarks: '100' }],
      results: buildResults(roster, [], 1),
      generalNote: '',
    });
    setDirty(false);
    setError('');
    setNotice('');
  };

  const openExam = async (id) => {
    if (!confirmDiscard()) return;
    try {
      setBusy('open');
      setError('');
      const res = await getMockExam(id);
      const exam = res.data;
      setDraft({
        _id: exam._id,
        title: exam.title || '',
        subject: exam.subject || '',
        examDate: toDateInput(exam.examDate),
        passPercent: String(exam.passPercent ?? 50),
        sections: (exam.sections || []).map((s) => ({ name: s.name, maxMarks: String(s.maxMarks) })),
        results: buildResults(roster, exam.results || [], (exam.sections || []).length),
        generalNote: exam.generalNote || '',
      });
      setDirty(false);
      setNotice('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.response?.data?.message || t('reports.errors.loadExam'));
    } finally {
      setBusy('');
    }
  };

  const removeExam = async (exam) => {
    if (!window.confirm(t('reports.deleteConfirm').replace('{title}', exam.title))) return;
    try {
      setBusy(`delete-${exam._id}`);
      await deleteMockExam(exam._id);
      if (draft?._id === exam._id) {
        setDraft(null);
        setDirty(false);
      }
      await loadExams(classroomId);
    } catch (err) {
      setError(err.response?.data?.message || t('reports.errors.delete'));
    } finally {
      setBusy('');
    }
  };

  const addSection = () =>
    update((d) => ({
      ...d,
      sections: [...d.sections, { name: '', maxMarks: '' }],
      results: d.results.map((r) => ({ ...r, scores: [...r.scores, ''] })),
    }));

  const removeSection = (index) =>
    update((d) => ({
      ...d,
      sections: d.sections.filter((_, i) => i !== index),
      results: d.results.map((r) => ({ ...r, scores: r.scores.filter((_, i) => i !== index) })),
    }));

  const setSection = (index, field, value) =>
    update((d) => ({
      ...d,
      sections: d.sections.map((s, i) => (i === index ? { ...s, [field]: value } : s)),
    }));

  const setResult = (studentId, patch) =>
    update((d) => ({
      ...d,
      results: d.results.map((r) => (r.studentId === studentId ? { ...r, ...patch } : r)),
    }));

  const setScore = (studentId, index, value) =>
    update((d) => ({
      ...d,
      results: d.results.map((r) =>
        r.studentId === studentId ? { ...r, scores: r.scores.map((v, i) => (i === index ? value : v)) } : r
      ),
    }));

  // Exam shape used by the stats and the PDFs
  const examForReports = useMemo(() => {
    if (!draft) return null;
    return {
      title: draft.title.trim(),
      subject: draft.subject.trim(),
      examDate: draft.examDate || null,
      passPercent: draft.passPercent === '' ? 50 : Number(draft.passPercent),
      sections: draft.sections.map((s) => ({ name: s.name.trim(), maxMarks: Number(s.maxMarks) })),
      results: draft.results.map((r) => ({
        studentId: r.studentId,
        studentName: r.studentName,
        scores: r.scores.map((v) => (v === '' ? null : Number(v))),
        absent: r.absent,
        comment: r.comment,
      })),
      generalNote: draft.generalNote,
    };
  }, [draft]);

  const stats = useMemo(() => (examForReports ? computeExamStats(examForReports) : null), [examForReports]);
  const statsById = useMemo(() => {
    const map = new Map();
    (stats?.rows || []).forEach((r) => map.set(String(r.studentId), r));
    return map;
  }, [stats]);

  const validate = () => {
    if (!examForReports.title) return t('reports.errors.title');
    if (!examForReports.sections.length) return t('reports.errors.noSections');
    for (const s of examForReports.sections) {
      if (!s.name) return t('reports.errors.sectionName');
      if (!Number.isFinite(s.maxMarks) || s.maxMarks <= 0) return t('reports.errors.sectionMax');
    }
    for (const r of examForReports.results) {
      for (let i = 0; i < r.scores.length; i += 1) {
        const v = r.scores[i];
        if (v === null) continue;
        if (!Number.isFinite(v) || v < 0 || v > examForReports.sections[i].maxMarks) {
          return t('reports.errors.scoreRange')
            .replace('{name}', r.studentName)
            .replace('{section}', examForReports.sections[i].name)
            .replace('{max}', formatNumber(examForReports.sections[i].maxMarks));
        }
      }
    }
    return '';
  };

  const save = async ({ quiet = false } = {}) => {
    const problem = validate();
    if (problem) {
      setError(problem);
      return false;
    }
    try {
      setBusy('save');
      setError('');
      const payload = { ...examForReports, classroomId };
      const res = draft._id ? await updateMockExam(draft._id, payload) : await createMockExam(payload);
      setDraft((d) => ({ ...d, _id: res.data._id }));
      setDirty(false);
      if (!quiet) setNotice(t('reports.saved'));
      await loadExams(classroomId);
      return true;
    } catch (err) {
      setError(err.response?.data?.message || t('reports.errors.save'));
      return false;
    } finally {
      setBusy('');
    }
  };

  const teacherName = classroomInfo?.teacherId?.name || (user?.role === 'TEACHER' ? user?.name : '') || '';
  const classroomName = classroomInfo?.name || classrooms.find((c) => c._id === classroomId)?.name || '';

  const generate = async (kind, studentId) => {
    if (dirty || !draft._id) {
      const ok = await save({ quiet: true });
      if (!ok) return;
    }
    try {
      setBusy(kind === 'summary' ? 'summary' : studentId ? `student-${studentId}` : 'all');
      setError('');
      const common = { exam: examForReports, classroomName, teacherName, lang };
      if (kind === 'summary') {
        await downloadClassSummary(common);
        setNotice(t('reports.summaryReady'));
      } else {
        const count = await downloadStudentReports({ ...common, studentIds: studentId ? [studentId] : null });
        setNotice(t('reports.reportsReady').replace('{count}', count));
      }
    } catch (err) {
      setError(t('reports.errors.pdf'));
    } finally {
      setBusy('');
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const visibleResults = (draft?.results || []).filter((r) =>
    !query.trim() ? true : String(r.studentName).toLowerCase().includes(query.trim().toLowerCase())
  );

  const formatDateShort = (value) => {
    if (!value) return '';
    const d = new Date(value);
    return Number.isNaN(d.getTime())
      ? ''
      : d.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <nav className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (confirmDiscard()) navigate(dashboardPath);
              }}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"
              aria-label={t('common.back')}
            >
              <Icon d={ICON.back} className="h-5 w-5 rtl:rotate-180" />
            </button>
            <img src={logo} alt="Sa7a7ly logo" className="hidden h-10 w-10 rounded-xl bg-white p-1.5 shadow sm:block" />
            <h1 className="truncate text-lg font-bold tracking-tight text-slate-900 sm:text-xl">{t('reports.title')}</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-600 sm:inline">{user?.name}</span>
            <button onClick={handleLogout} className={btnPrimary}>
              {t('common.logout')}
            </button>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:py-8">
        <PageSummary
          title={t('reports.title')}
          subtitle={t('reports.subtitle')}
          actions={
            <div className="w-full sm:w-72">
              <label className="sr-only" htmlFor="report-classroom">
                {t('reports.chooseClassroom')}
              </label>
              <select
                id="report-classroom"
                value={classroomId}
                onChange={(e) => {
                  if (confirmDiscard()) setClassroomId(e.target.value);
                }}
                className={inputCls}
                disabled={loading}
              >
                <option value="">{loading ? t('common.loading') : t('reports.chooseClassroom')}</option>
                {classrooms.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          }
        >
          {draft && stats && (
            <StatGrid columns={4}>
              <StatCard icon="users" tone="sky" label={t('reports.stats.graded')} value={`${stats.summary.graded}/${stats.summary.students}`} />
              <StatCard icon="chart" tone="emerald" label={t('reports.stats.average')} value={stats.summary.average === null ? '—' : `${formatNumber(stats.summary.average)}%`} />
              <StatCard icon="star" tone="violet" label={t('reports.stats.highest')} value={stats.summary.highest === null ? '—' : `${formatNumber(stats.summary.highest)}%`} />
              <StatCard icon="check" tone="amber" label={t('reports.stats.passRate')} value={stats.summary.passRate === null ? '—' : `${formatNumber(stats.summary.passRate)}%`} />
            </StatGrid>
          )}
        </PageSummary>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">
            {notice}
          </div>
        )}

        {!loading && !classrooms.length && (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-slate-600">
            {t('reports.noClassrooms')}
          </div>
        )}

        {classroomId && loadingClass && <div className="py-10 text-center text-slate-600">{t('common.loading')}</div>}

        {classroomId && !loadingClass && !draft && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">{t('reports.examsTitle')}</h2>
                <p className="mt-1 text-sm text-slate-600">{t('reports.examsBody')}</p>
              </div>
              <button type="button" onClick={startNew} className={btnBrand} disabled={!roster.length}>
                <Icon d={ICON.plus} />
                {t('reports.newExam')}
              </button>
            </div>

            {!roster.length && (
              <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{t('reports.noStudents')}</p>
            )}

            {exams.length === 0 ? (
              roster.length > 0 && (
                <div className="mt-5 rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-600">
                  {t('reports.noExams')}
                </div>
              )
            ) : (
              <ul className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
                {exams.map((exam) => (
                  <li key={exam._id} className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 transition hover:border-emerald-200 hover:bg-emerald-50/30">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{exam.title}</p>
                      <p className="mt-1 text-sm text-slate-500">
                        {[exam.subject, formatDateShort(exam.examDate)].filter(Boolean).join(' · ')}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {t('reports.examMeta')
                          .replace('{graded}', exam.gradedCount)
                          .replace('{sections}', exam.sectionCount)
                          .replace('{total}', formatNumber(exam.totalMarks))}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => openExam(exam._id)} className={`${btnPrimary} flex-1`} disabled={!!busy}>
                        {t('reports.openExam')}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeExam(exam)}
                        className={`${btnSecondary} text-red-600 hover:bg-red-50`}
                        disabled={!!busy}
                        aria-label={t('reports.deleteExam')}
                        title={t('reports.deleteExam')}
                      >
                        <Icon d={ICON.trash} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {draft && (
          <>
            {/* Exam details */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  {draft._id ? t('reports.editExam') : t('reports.newExam')}
                </h2>
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => {
                    if (!confirmDiscard()) return;
                    setDraft(null);
                    setDirty(false);
                    setNotice('');
                    setError('');
                  }}
                >
                  {t('reports.backToExams')}
                </button>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className={labelCls} htmlFor="exam-title">{t('reports.examTitle')}</label>
                  <input id="exam-title" className={inputCls} value={draft.title} placeholder={t('reports.examTitlePlaceholder')} onChange={(e) => update((d) => ({ ...d, title: e.target.value }))} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="exam-subject">{t('reports.subject')}</label>
                  <input id="exam-subject" className={inputCls} value={draft.subject} placeholder={t('reports.subjectPlaceholder')} onChange={(e) => update((d) => ({ ...d, subject: e.target.value }))} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls} htmlFor="exam-date">{t('reports.examDate')}</label>
                    <input id="exam-date" type="date" className={inputCls} value={draft.examDate} onChange={(e) => update((d) => ({ ...d, examDate: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="exam-pass">{t('reports.passPercent')}</label>
                    <input id="exam-pass" type="number" min="0" max="100" dir="ltr" className={inputCls} value={draft.passPercent} onChange={(e) => update((d) => ({ ...d, passPercent: e.target.value }))} />
                  </div>
                </div>
              </div>

              <div className="mt-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{t('reports.sections')}</h3>
                    <p className="text-xs text-slate-500">{t('reports.sectionsHelp')}</p>
                  </div>
                  <button type="button" onClick={addSection} className={btnSecondary} disabled={draft.sections.length >= 30}>
                    <Icon d={ICON.plus} />
                    <span className="hidden sm:inline">{t('reports.addSection')}</span>
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {draft.sections.map((section, i) => (
                    <div key={i} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
                      <input
                        className={`${inputCls} flex-1`}
                        value={section.name}
                        placeholder={t('reports.sectionName')}
                        aria-label={t('reports.sectionName')}
                        onChange={(e) => setSection(i, 'name', e.target.value)}
                      />
                      <input
                        className={`${inputCls} w-24 text-center`}
                        type="number"
                        min="0"
                        step="any"
                        dir="ltr"
                        value={section.maxMarks}
                        placeholder={t('reports.fullMarks')}
                        aria-label={t('reports.fullMarks')}
                        title={t('reports.fullMarks')}
                        onChange={(e) => setSection(i, 'maxMarks', e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => removeSection(i)}
                        disabled={draft.sections.length <= 1}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white hover:text-red-600 disabled:opacity-30"
                        aria-label={t('reports.removeSection')}
                      >
                        <Icon d={ICON.trash} />
                      </button>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  {t('reports.totalMarks')}: <span className="font-semibold text-slate-700" dir="ltr">{formatNumber(stats?.totalMarks)}</span>
                </p>
              </div>
            </section>

            {/* Grades */}
            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">{t('reports.gradesTitle')}</h2>
                  <p className="mt-1 text-sm text-slate-600">{t('reports.gradesBody')}</p>
                </div>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('reports.searchStudents')}
                  className={`${inputCls} sm:w-64`}
                />
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-start">{t('reports.student')}</th>
                      {draft.sections.map((s, i) => (
                        <th key={i} className="px-2 py-3 text-center">
                          <div className="max-w-[8rem] truncate">{s.name || '—'}</div>
                          <div className="font-normal text-slate-400" dir="ltr">/ {s.maxMarks || '—'}</div>
                        </th>
                      ))}
                      <th className="px-3 py-3 text-center">{t('reports.total')}</th>
                      <th className="px-3 py-3 text-center">{t('reports.absent')}</th>
                      <th className="min-w-[16rem] px-3 py-3 text-start">{t('reports.comment')}</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleResults.map((r) => {
                      const st = statsById.get(String(r.studentId));
                      return (
                        <tr key={r.studentId} className="align-top">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{r.studentName || '—'}</p>
                            {r.left && <p className="text-xs text-amber-700">{t('reports.leftClass')}</p>}
                          </td>
                          {draft.sections.map((s, i) => (
                            <td key={i} className="px-2 py-3">
                              <ScoreInput
                                value={r.scores[i]}
                                max={s.maxMarks}
                                disabled={r.absent}
                                label={`${r.studentName} ${s.name}`}
                                onChange={(v) => setScore(r.studentId, i, v)}
                              />
                            </td>
                          ))}
                          <td className="whitespace-nowrap px-3 py-3 text-center">
                            {st?.graded ? (
                              <div className="space-y-1">
                                <p className="font-bold tabular-nums text-slate-900" dir="ltr">{formatNumber(st.percent)}%</p>
                                <BandPill band={st.band} t={t} />
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <input
                              type="checkbox"
                              checked={r.absent}
                              onChange={(e) => setResult(r.studentId, { absent: e.target.checked })}
                              className="mt-2.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                              aria-label={`${t('reports.absent')} ${r.studentName}`}
                            />
                          </td>
                          <td className="px-3 py-3">
                            <AutoTextarea
                              value={r.comment}
                              placeholder={t('reports.commentPlaceholder')}
                              onChange={(e) => setResult(r.studentId, { comment: e.target.value })}
                            />
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => generate('student', r.studentId)}
                              disabled={!!busy}
                              className={`${btnSecondary} px-3`}
                              title={t('reports.downloadOne')}
                            >
                              <Icon d={ICON.file} />
                              <span className="hidden lg:inline">{busy === `student-${r.studentId}` ? t('reports.generating') : t('reports.pdf')}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="divide-y divide-slate-100 md:hidden">
                {visibleResults.map((r) => {
                  const st = statsById.get(String(r.studentId));
                  return (
                    <li key={r.studentId} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{r.studentName || '—'}</p>
                          {r.left && <p className="text-xs text-amber-700">{t('reports.leftClass')}</p>}
                        </div>
                        {st?.graded ? (
                          <div className="flex shrink-0 items-center gap-2">
                            <BandPill band={st.band} t={t} />
                            <span className="font-bold tabular-nums text-slate-900" dir="ltr">{formatNumber(st.percent)}%</span>
                          </div>
                        ) : null}
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {draft.sections.map((s, i) => (
                          <label key={i} className="block">
                            <span className="mb-1 flex justify-between gap-1 text-xs text-slate-500">
                              <span className="truncate">{s.name || '—'}</span>
                              <span dir="ltr">/ {s.maxMarks || '—'}</span>
                            </span>
                            <ScoreInput
                              value={r.scores[i]}
                              max={s.maxMarks}
                              disabled={r.absent}
                              label={`${r.studentName} ${s.name}`}
                              onChange={(v) => setScore(r.studentId, i, v)}
                            />
                          </label>
                        ))}
                      </div>
                      <AutoTextarea
                        value={r.comment}
                        minRows={2}
                        placeholder={t('reports.commentPlaceholder')}
                        onChange={(e) => setResult(r.studentId, { comment: e.target.value })}
                      />
                      <div className="flex items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                          <input
                            type="checkbox"
                            checked={r.absent}
                            onChange={(e) => setResult(r.studentId, { absent: e.target.checked })}
                            className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          {t('reports.absent')}
                        </label>
                        <button type="button" onClick={() => generate('student', r.studentId)} disabled={!!busy} className={`${btnSecondary} px-3 py-2`}>
                          <Icon d={ICON.file} />
                          {busy === `student-${r.studentId}` ? t('reports.generating') : t('reports.downloadOne')}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {!visibleResults.length && <p className="p-6 text-center text-sm text-slate-500">{t('reports.noMatch')}</p>}
            </section>

            {/* Note for every report */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
              <label className="block text-sm font-bold text-slate-900" htmlFor="general-note">{t('reports.generalNote')}</label>
              <p className="mb-3 mt-1 text-xs text-slate-500">{t('reports.generalNoteHelp')}</p>
              <AutoTextarea
                value={draft.generalNote}
                minRows={3}
                placeholder={t('reports.generalNotePlaceholder')}
                onChange={(e) => update((d) => ({ ...d, generalNote: e.target.value }))}
              />
            </section>

            {/* Sticky actions */}
            <div className="sticky bottom-3 z-20">
              <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
                <p className="px-1 text-xs text-slate-500">
                  {dirty ? t('reports.unsaved') : draft._id ? t('reports.allSaved') : t('reports.notSavedYet')}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:flex">
                  <button type="button" onClick={() => save()} disabled={!!busy} className={btnSecondary}>
                    {busy === 'save' ? t('reports.saving') : t('reports.save')}
                  </button>
                  <button type="button" onClick={() => generate('summary')} disabled={!!busy || !stats?.summary.graded} className={btnSecondary}>
                    <Icon d={ICON.chart} />
                    {busy === 'summary' ? t('reports.generating') : t('reports.classSummary')}
                  </button>
                  <button type="button" onClick={() => generate('all')} disabled={!!busy || !draft.results.length} className={btnBrand}>
                    <Icon d={ICON.download} />
                    {busy === 'all' ? t('reports.generating') : t('reports.downloadAll')}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
};

export default GenerateReportsPage;
