import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getClassrooms, joinClassroom, getUser } from '../services/api';
import { useI18n } from '../context/I18nContext';
import { PageSummary, StatGrid, StatCard } from '../components/PageSummary';

const AssistantDashboard = () => {
  const [joinCode, setJoinCode] = useState('');
  const [classrooms, setClassrooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [joiningError, setJoiningError] = useState('');
  const [joining, setJoining] = useState(false);
  const [teacherInfo, setTeacherInfo] = useState(null);
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { t } = useI18n();

  const fetchClassrooms = useCallback(async () => {
    try {
      setLoading(true);
      const response = await getClassrooms();
      const assistantClassrooms = response.data.filter((c) =>
        c.assistantIds?.includes(user._id)
      );
      setClassrooms(assistantClassrooms);
      setError('');
    } catch (err) {
      setError('Failed to load classrooms');
    } finally {
      setLoading(false);
    }
  }, [user._id]);

  useEffect(() => {
    fetchClassrooms();
    if (user?.assistantTeacherId) {
      getUser(user.assistantTeacherId)
        .then((res) => setTeacherInfo(res.data))
        .catch(() => setTeacherInfo(null));
    }
  }, [fetchClassrooms, user?.assistantTeacherId]);

  const teacherStatus = teacherInfo?.subscriptionStatus || 'TRIAL';
  const teacherStatusLabel =
    teacherStatus === 'ACTIVE'
      ? t('subscription.active')
      : teacherStatus === 'PAST_DUE'
      ? t('subscription.pastDue')
      : teacherStatus === 'CANCELED'
      ? t('subscription.canceled')
      : t('subscription.trial');
  const teacherStatusMessage =
    teacherStatus === 'TRIAL'
      ? t('subscription.trialCta')
      : teacherStatus === 'ACTIVE'
      ? t('subscription.activeCta')
      : t('subscription.inactiveCta');

  const handleJoinClassroom = async (e) => {
    e.preventDefault();
    setJoiningError('');
    setJoining(true);

    try {
      await joinClassroom({
        joinCode,
        userId: user._id,
      });
      setJoinCode('');
      fetchClassrooms();
    } catch (err) {
      setJoiningError(err.response?.data?.message || 'Failed to join classroom');
    } finally {
      setJoining(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <nav className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
              Sa7a7ly Assistant
            </p>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {t('dashboards.assistant')}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {teacherInfo && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${
                  teacherStatus === 'ACTIVE'
                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                    : teacherStatus === 'TRIAL'
                    ? 'bg-sky-50 text-sky-700 ring-sky-200'
                    : 'bg-red-50 text-red-700 ring-red-200'
                }`}
                title={t('common.subscription')}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    teacherStatus === 'ACTIVE' ? 'bg-emerald-500' : teacherStatus === 'TRIAL' ? 'bg-sky-500' : 'bg-red-500'
                  }`}
                />
                {teacherStatusLabel}
              </span>
            )}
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
        {teacherInfo && ['PAST_DUE', 'CANCELED'].includes(teacherStatus) && (
          <div role="status" className="rounded-2xl border border-red-200 bg-red-50 p-4 sm:p-5">
            <p className="text-sm font-semibold text-red-800">
              {t('common.subscription')}: {teacherStatusLabel}
            </p>
            <p className="mt-0.5 text-sm text-red-700">{teacherStatusMessage}</p>
            {teacherInfo.subscriptionEndDate && (
              <p className="mt-1 text-xs text-red-700/80">
                {t('common.endDate')}: {new Date(teacherInfo.subscriptionEndDate).toLocaleDateString()}
              </p>
            )}
          </div>
        )}
        <PageSummary title={t('teacher.overviewTitle')} subtitle={t('stats.assistantBody')}>
          <StatGrid>
            <StatCard icon="classroom" tone="emerald" label={t('teacher.statClassrooms')} value={classrooms.length} />
            <StatCard icon="users" tone="sky" label={t('stats.students')} value={classrooms.reduce((sum, c) => sum + (c.studentIds?.length || 0), 0)} />
            <StatCard wide icon="user" tone="violet" label={t('stats.teacher')} value={teacherInfo?.name || '—'} />
          </StatGrid>
        </PageSummary>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_2fr]">
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  {t('classroom.joinAClassroom')}
                </h2>
              </div>
              <div className="hidden md:flex flex-col items-end text-xs text-slate-500">
                <span>Need a code?</span>
                <span>Ask your teacher</span>
              </div>
            </div>
            <p className="mt-3 text-sm text-slate-600">
              {t('classroom.joinAClassroom')}
            </p>
            <form
              onSubmit={handleJoinClassroom}
              className="mt-5 flex flex-col gap-3 sm:flex-row"
            >
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Enter classroom code"
                className="flex-1 px-4 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={joining || !joinCode}
                className="px-6 py-2.5 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition font-semibold disabled:opacity-50 text-sm shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
              >
                {joining ? t('common.loading') : t('classroom.joinAClassroom')}
              </button>
            </form>
            {joiningError && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {joiningError}
              </div>
            )}
          </section>

          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  {t('common.classrooms')}
                </h2>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <button
                  onClick={() => navigate('/resubmission-requests')}
                  className="px-4 py-2.5 bg-white text-slate-700 border border-slate-200 rounded-xl hover:bg-slate-50 transition font-semibold text-sm disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
                >
                  {t('resubmissions.title')}
                </button>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-600">
                  {classrooms.length} {t('common.classrooms')}
                </span>
              </div>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            {loading ? (
              <div className="text-center py-10">
                <p className="text-slate-600">{t('common.loading')}</p>
              </div>
            ) : classrooms.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                <p className="text-slate-600">
                  {t('common.noClassroomsFound')}
                </p>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                {classrooms.map((classroom) => (
                  <div
                    key={classroom._id}
                    className="group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="min-w-0 truncate text-lg font-bold text-slate-900 rtl:text-right" title={classroom.name} dir="auto">
                        {classroom.name}
                      </h3>
                      <span
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600"
                        title={t('stats.students')}
                      >
                        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                          <circle cx="9" cy="8" r="3.5" />
                          <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" strokeLinecap="round" />
                        </svg>
                        {classroom.studentIds?.length || 0}
                      </span>
                    </div>
                    <p className="mt-1 mb-4 text-sm text-slate-500">{t('stats.assistCardBody')}</p>
                    <button
                      type="button"
                      onClick={() => navigate(`/classroom/${classroom._id}`)}
                      className="mt-auto inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                    >
                      {t('classroom.manageAssignmentsButton')}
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
    </div>
  );
};

export default AssistantDashboard;
