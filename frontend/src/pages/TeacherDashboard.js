import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  getClassrooms,
  createClassroom,
  getTeacherAssistants,
  getTeacherAssistantCode,
  removeTeacherAssistant,
} from '../services/api';
import CreateClassroomModal from '../components/CreateClassroomModal';
import { useI18n } from '../context/I18nContext';

const TeacherDashboard = () => {
  const [classrooms, setClassrooms] = useState([]);
  const [assistants, setAssistants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [assistantCode, setAssistantCode] = useState('');
  const [loadingAssistantCode, setLoadingAssistantCode] = useState(false);
  const [assistantActionMessage, setAssistantActionMessage] = useState('');
  const [assistantActionError, setAssistantActionError] = useState('');
  const [removingAssistantId, setRemovingAssistantId] = useState('');
  const [copiedJoinCode, setCopiedJoinCode] = useState('');
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { t, lang } = useI18n();
  const teacherId = user?._id || '';
  const maxSubmissions = user?.maxSubmissions ?? null;
  const usedSubmissions = user?.usedSubmissions ?? 0;
  const remainingSubmissions =
    maxSubmissions === null ? null : Math.max(0, (maxSubmissions || 0) - (usedSubmissions || 0));
  const subscriptionEnd = user?.subscriptionEndDate ? new Date(user.subscriptionEndDate) : null;
  const subscriptionActive =
    user?.subscriptionStatus === 'ACTIVE' ||
    user?.subscriptionStatus === 'TRIAL';
  const subscriptionExpired =
    subscriptionActive && subscriptionEnd && new Date() > subscriptionEnd;
  const canManage =
    subscriptionActive && !subscriptionExpired;
  const subscriptionStatus = user?.subscriptionStatus || 'TRIAL';
  const statusLabel =
    subscriptionStatus === 'ACTIVE'
      ? t('subscription.active')
      : subscriptionStatus === 'PAST_DUE'
      ? t('subscription.pastDue')
      : subscriptionStatus === 'CANCELED'
      ? t('subscription.canceled')
      : t('subscription.trial');
  const statusMessage = subscriptionStatus === 'TRIAL'
    ? t('subscription.trialCta')
    : subscriptionStatus === 'ACTIVE'
    ? t('subscription.activeCta')
    : t('subscription.inactiveCta');
  const DAY_MS = 24 * 60 * 60 * 1000;
  const daysLeft = subscriptionEnd
    ? Math.ceil((subscriptionEnd.getTime() - Date.now()) / DAY_MS)
    : null;
  const endingSoon = canManage && daysLeft !== null && daysLeft <= 14;
  const showSubscriptionWarning = !canManage || endingSoon;
  const formattedSubscriptionEnd = subscriptionEnd
    ? subscriptionEnd.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '';
  const subscriptionBadgeTone = !canManage
    ? 'bg-red-50 text-red-700 ring-red-200'
    : endingSoon
    ? 'bg-amber-50 text-amber-800 ring-amber-200'
    : subscriptionStatus === 'TRIAL'
    ? 'bg-sky-50 text-sky-700 ring-sky-200'
    : 'bg-emerald-50 text-emerald-700 ring-emerald-200';
  const subscriptionDotTone = !canManage
    ? 'bg-red-500'
    : endingSoon
    ? 'bg-amber-500'
    : subscriptionStatus === 'TRIAL'
    ? 'bg-sky-500'
    : 'bg-emerald-500';
  const subscriptionBadgeText = subscriptionExpired
    ? t('subscription.expired')
    : formattedSubscriptionEnd
    ? `${statusLabel} · ${t('subscription.until')} ${formattedSubscriptionEnd}`
    : statusLabel;
  const warningMessage = endingSoon
    ? daysLeft <= 0
      ? t('subscription.endsToday')
      : t('subscription.endingSoon').replace('{days}', String(daysLeft))
    : statusMessage;

  const handleCopyJoinCode = async (code) => {
    if (!code) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const el = document.createElement('textarea');
        el.value = code;
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedJoinCode(code);
      setTimeout(() => setCopiedJoinCode((current) => (current === code ? '' : current)), 1800);
    } catch (err) {
      // Clipboard can be blocked by the browser; the code stays visible to copy by hand.
    }
  };

  const fetchClassrooms = useCallback(async () => {
    if (!teacherId) {
      setClassrooms([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const response = await getClassrooms();
      const teacherClassrooms = response.data.filter(
        (c) => c.teacherId.toString() === teacherId
      );

      setClassrooms(teacherClassrooms);
      setError('');
    } catch (err) {
      setError(t('errors.failedLoadClassrooms'));
    } finally {
      setLoading(false);
    }
  }, [teacherId, t]);

  const fetchAssistants = useCallback(async () => {
    if (!teacherId) {
      setAssistants([]);
      return;
    }
    try {
      const response = await getTeacherAssistants(teacherId);
      setAssistants(response.data);
      setAssistantActionError('');
    } catch (err) {
      console.error('Failed to load assistants:', err);
      setAssistantActionError('Failed to load assistants.');
    }
  }, [teacherId]);

  useEffect(() => {
    if (teacherId) {
      fetchClassrooms();
      fetchAssistants();
    }
  }, [teacherId, fetchClassrooms, fetchAssistants]);

  const handleCreateClassroom = async (classroomData) => {
    if (!canManage || !teacherId) return;
    try {
      await createClassroom({
        name: classroomData.name,
        teacherId,
      });
      setShowModal(false);
      await fetchClassrooms();
    } catch (err) {
      console.error('Failed to create classroom:', err);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const handleViewAssistantCode = async () => {
    if (!teacherId) return;
    try {
      setLoadingAssistantCode(true);
      const response = await getTeacherAssistantCode(teacherId);
      setAssistantCode(response.data?.assistantCode || '');
      setError('');
    } catch (err) {
      setError('Failed to load teacher assistant code');
    } finally {
      setLoadingAssistantCode(false);
    }
  };

  const handleRemoveAssistant = async (assistant) => {
    const confirmed = window.confirm(t('teacher.removeAssistantConfirm'));
    if (!confirmed) {
      return;
    }

    try {
      setRemovingAssistantId(assistant._id);
      setAssistantActionMessage('');
      setAssistantActionError('');
      await removeTeacherAssistant(teacherId, assistant._id);
      setAssistants((prev) => prev.filter((item) => item._id !== assistant._id));
      setAssistantActionMessage(t('teacher.removeAssistantSuccess'));
    } catch (err) {
      setAssistantActionError(
        err.response?.data?.message || t('teacher.removeAssistantFailed')
      );
    } finally {
      setRemovingAssistantId('');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <nav className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
              Sa7a7ly Teacher
            </p>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {t('dashboards.teacher')}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${subscriptionBadgeTone}`}
              title={t('common.subscription')}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${subscriptionDotTone}`} />
              {subscriptionBadgeText}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-600">
              {t('dashboards.welcome')}, {user?.name}
            </span>
            <button
              onClick={handleLogout}
              className="px-4 py-2.5 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition font-semibold text-sm disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
            >
              {t('common.logout')}
            </button>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
        {showSubscriptionWarning && (
          <div
            role="status"
            className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 ${
              canManage ? 'border-amber-200 bg-amber-50' : 'border-red-200 bg-red-50'
            }`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                  canManage ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'
                }`}
                aria-hidden="true"
              >
                !
              </span>
              <div>
                <p className={`text-sm font-semibold ${canManage ? 'text-amber-900' : 'text-red-800'}`}>
                  {subscriptionExpired
                    ? t('subscription.expired')
                    : !canManage
                    ? t('subscription.inactive')
                    : `${t('common.subscription')}: ${statusLabel}`}
                </p>
                <p className={`mt-0.5 text-sm ${canManage ? 'text-amber-800' : 'text-red-700'}`}>
                  {warningMessage}
                  {formattedSubscriptionEnd && (
                    <span className="opacity-80">
                      {' '}
                      ({t('common.endDate')}: {formattedSubscriptionEnd})
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>
        )}
        <section className="space-y-5">
          <div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                {t('teacher.overviewTitle')}
              </h2>
              <p className="mt-1 text-sm text-slate-600">{t('teacher.overviewBody')}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
            <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:gap-4 sm:p-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-100" aria-hidden="true">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path d="M4 19.5V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13.5M2.5 20h19M9 8h6M9 12h6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-500">{t('teacher.statClassrooms')}</p>
                <p className="text-2xl font-bold tracking-tight text-slate-900">{classrooms.length}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:gap-4 sm:p-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-100" aria-hidden="true">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <circle cx="9" cy="8" r="3.5" />
                  <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-500">{t('teacher.statAssistants')}</p>
                <p className="text-2xl font-bold tracking-tight text-slate-900">{assistants.length}</p>
              </div>
            </div>

            <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:col-span-1 sm:p-5">
              <div className="flex items-center gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-100" aria-hidden="true">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" strokeLinejoin="round" />
                    <path d="M14 3v5h5M9 14l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-500">{t('teacher.statSubmissions')}</p>
                  <p className="text-2xl font-bold tracking-tight text-slate-900">
                    <span dir="ltr" className="inline-block">
                      {usedSubmissions}
                      {maxSubmissions !== null && (
                        <span className="text-base font-semibold text-slate-400"> / {maxSubmissions}</span>
                      )}
                    </span>
                  </p>
                </div>
              </div>
              {maxSubmissions !== null ? (
                <div className="mt-4">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${
                        remainingSubmissions === 0
                          ? 'bg-red-500'
                          : usedSubmissions / Math.max(maxSubmissions, 1) >= 0.8
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.round((usedSubmissions / Math.max(maxSubmissions, 1)) * 100))}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs font-medium text-slate-500">
                    {t('teacher.remaining').replace('{n}', String(remainingSubmissions))}
                  </p>
                </div>
              ) : (
                <p className="mt-4 text-xs font-medium text-slate-500">{t('teacher.noLimit')}</p>
              )}
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_2fr]">
          <section className="self-start rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                {t('common.assistants')}
              </h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                {assistants.length}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600">{t('teacher.assistantsHelp')}</p>

            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-dashed border-emerald-200 bg-emerald-50/60 px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">{t('teacher.assistantCode')}</p>
                {assistantCode ? (
                  <p className="truncate font-mono text-base font-bold tracking-wider text-emerald-700" dir="ltr">
                    {assistantCode}
                  </p>
                ) : (
                  <p className="font-mono text-base font-bold tracking-wider text-emerald-700/40" dir="ltr">
                    ••••••••
                  </p>
                )}
              </div>
              {assistantCode ? (
                <button
                  type="button"
                  onClick={() => handleCopyJoinCode(assistantCode)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
                >
                  {copiedJoinCode === assistantCode ? t('teacher.copied') : t('teacher.copyCode')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleViewAssistantCode}
                  disabled={loadingAssistantCode}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
                >
                  {loadingAssistantCode ? t('common.loading') : t('teacher.showCode')}
                </button>
              )}
            </div>

            {assistantActionMessage && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                {assistantActionMessage}
              </div>
            )}
            {assistantActionError && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {assistantActionError}
              </div>
            )}

            {assistants.length === 0 ? (
              <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-400 ring-1 ring-slate-200" aria-hidden="true">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <circle cx="9" cy="8" r="3.5" />
                    <path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6" strokeLinecap="round" />
                  </svg>
                </span>
                <p className="mt-3 text-sm font-semibold text-slate-700">{t('teacher.noAssistants')}</p>
                <p className="mt-1 text-xs text-slate-500">{t('teacher.noAssistantsHint')}</p>
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
                {assistants.map((assistant) => {
                  const initials = String(assistant.name || assistant.email || '?')
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part.charAt(0).toUpperCase())
                    .join('');
                  const isRemoving = removingAssistantId === assistant._id;
                  return (
                    <li key={assistant._id} className="flex items-center gap-3 px-3 py-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-50 text-xs font-bold text-sky-700 ring-1 ring-inset ring-sky-100">
                        {initials}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 rtl:text-right" dir="auto">
                          {assistant.name}
                        </p>
                        <p className="truncate text-xs text-slate-500 rtl:text-right" dir="ltr">
                          {assistant.email}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAssistant(assistant)}
                        disabled={isRemoving}
                        title={t('common.remove')}
                        aria-label={`${t('common.remove')} ${assistant.name || ''}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                      >
                        {isRemoving ? (
                          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                        ) : (
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
                            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  {t('common.classrooms')}
                </h2>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  onClick={() => navigate('/resubmission-requests')}
                  className="px-5 py-2.5 bg-white text-slate-700 border border-slate-200 rounded-xl hover:bg-slate-50 transition font-semibold text-sm disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
                  disabled={!canManage}
                >
                  {t('resubmissions.title')}
                </button>
                <button
                  onClick={() => setShowModal(true)}
                  className="px-5 py-2.5 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition font-semibold text-sm disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
                  disabled={!canManage}
                >
                  {t('createClassroom.title')}
                </button>
              </div>
            </div>

        {error && (
          <div className="mt-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl">
            {error}
          </div>
        )}

        {loading ? (
          <div className="text-center py-10">
            <p className="text-slate-600">{t('common.loading')}</p>
          </div>
        ) : classrooms.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
            <p className="text-slate-600 mb-4">{t('common.noClassroomsFound')}</p>
            <button
              onClick={() => setShowModal(true)}
              className="px-4 py-2.5 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition font-semibold text-sm disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
              disabled={!canManage}
            >
              {t('createClassroom.title')}
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {classrooms.map((classroom) => (
              <div
                key={classroom._id}
                className="group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3
                    className="min-w-0 truncate text-lg font-bold text-slate-900 rtl:text-right"
                    title={classroom.name}
                    dir="auto"
                  >
                    {classroom.name}
                  </h3>
                  <span
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600"
                    title={t('teacher.students')}
                  >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                      <circle cx="9" cy="8" r="3.5" />
                      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" strokeLinecap="round" />
                    </svg>
                    {classroom.studentIds?.length || 0}
                  </span>
                </div>

                <div className="my-4 flex items-center justify-between gap-2 rounded-xl border border-dashed border-emerald-200 bg-emerald-50/60 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">{t('teacher.joinCode')}</p>
                    <p className="truncate font-mono text-base font-bold tracking-wider text-emerald-700" dir="ltr">
                      {classroom.joinCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyJoinCode(classroom.joinCode)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
                    aria-label={t('teacher.copyCode')}
                  >
                    {copiedJoinCode === classroom.joinCode ? (
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4} aria-hidden="true">
                        <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : (
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                        <rect x="9" y="9" width="11" height="11" rx="2" />
                        <path d="M5 15V6a2 2 0 0 1 2-2h8" strokeLinecap="round" />
                      </svg>
                    )}
                    {copiedJoinCode === classroom.joinCode ? t('teacher.copied') : t('teacher.copyCode')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => navigate(`/classroom/${classroom._id}`)}
                  className="mt-auto inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  {t('teacher.viewClassroom')}
                  <svg className="h-4 w-4 rtl:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                    <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        )}
          </section>
        </div>
      </div>

      {showModal && (
        <CreateClassroomModal
          onClose={() => setShowModal(false)}
          onCreate={handleCreateClassroom}
        />
      )}
    </div>
  );
};

export default TeacherDashboard;
