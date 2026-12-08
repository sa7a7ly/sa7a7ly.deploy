import React, { useCallback, useEffect, useState } from 'react';
import { useGoogleLogin } from '@react-oauth/google';
import { useI18n } from '../context/I18nContext';
import {
  getGoogleClassroomStatus,
  connectGoogleClassroom,
  disconnectGoogleClassroom,
  getGoogleClassroomCourses,
  getGoogleClassroomCourseWork,
  importGoogleClassroomCourseWork,
} from '../services/api';

// Keep in sync with backend/services/googleClassroom.js
const GOOGLE_CLASSROOM_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.coursework.students.readonly',
  'https://www.googleapis.com/auth/classroom.rosters.readonly',
  'https://www.googleapis.com/auth/classroom.profile.emails',
  'https://www.googleapis.com/auth/drive.readonly',
].join(' ');

const UPLOAD_OPTION = '__upload__';

const inputClass =
  'w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm transition focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/15';
const primaryBtn =
  'inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2';
const secondaryBtn =
  'inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2';

const errorMessage = (err, fallback) => err?.response?.data?.message || fallback;

const ImportForm = ({ item, classroomId, onDone, onCancel }) => {
  const { t } = useI18n();
  const [modelSource, setModelSource] = useState(item.attachments[0]?.id || UPLOAD_OPTION);
  const [pdf, setPdf] = useState(null);
  const [totalPoints, setTotalPoints] = useState(String(item.maxPoints || 100));
  const [gradingProfile, setGradingProfile] = useState('GENERAL');
  const [resultVisibility, setResultVisibility] = useState('IMMEDIATE');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (modelSource === UPLOAD_OPTION && !pdf) {
      setError(t('createAssignmentErrors.modelAnswerRequired'));
      return;
    }
    const points = Number(totalPoints);
    if (!Number.isFinite(points) || points <= 0) {
      setError(t('createAssignmentErrors.totalPointsInvalid'));
      return;
    }
    if (resultVisibility === 'AFTER_DEADLINE' && !item.dueAt) {
      setError(t('googleClassroom.noDueDateForVisibility'));
      return;
    }

    const formData = new FormData();
    formData.append('classroomId', classroomId);
    formData.append('courseId', item.courseId);
    formData.append('courseWorkId', item.id);
    formData.append('totalPoints', String(points));
    formData.append('gradingProfile', gradingProfile);
    formData.append('resultVisibility', resultVisibility);
    if (modelSource === UPLOAD_OPTION) {
      formData.append('pdf', pdf);
    } else {
      formData.append('modelAnswerDriveFileId', modelSource);
    }

    try {
      setSaving(true);
      await importGoogleClassroomCourseWork(classroomId, formData);
      onDone();
    } catch (err) {
      setError(errorMessage(err, t('googleClassroom.importFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-4 min-w-0 space-y-4 border-t border-slate-200 pt-4" noValidate>
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-sm font-semibold text-slate-700">{t('googleClassroom.modelAnswer')}</legend>
        <p className="mb-2 text-xs text-slate-500">{t('googleClassroom.modelAnswerHelp')}</p>
        <div className="space-y-2">
          {item.attachments.map((file) => (
            <label
              key={file.id}
              className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50"
            >
              <input
                type="radio"
                name={`model-${item.id}`}
                value={file.id}
                checked={modelSource === file.id}
                onChange={() => setModelSource(file.id)}
                className="h-4 w-4 accent-emerald-600"
              />
              <span className="min-w-0 flex-1 truncate text-slate-800" dir="auto">
                {file.title || file.id}
              </span>
            </label>
          ))}
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
            <input
              type="radio"
              name={`model-${item.id}`}
              value={UPLOAD_OPTION}
              checked={modelSource === UPLOAD_OPTION}
              onChange={() => setModelSource(UPLOAD_OPTION)}
              className="h-4 w-4 accent-emerald-600"
            />
            <span className="text-slate-800">{t('googleClassroom.uploadOwnPdf')}</span>
          </label>
          {modelSource === UPLOAD_OPTION && (
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={(e) => setPdf(e.target.files?.[0] || null)}
              className="w-full text-sm text-slate-600 file:me-4 file:rounded-xl file:border-0 file:bg-emerald-600 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-emerald-700"
            />
          )}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="block min-w-0 text-sm">
          <span className="mb-1 block font-semibold text-slate-700">{t('createAssignment.totalPoints')}</span>
          <input
            type="number"
            min="1"
            value={totalPoints}
            onChange={(e) => setTotalPoints(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block min-w-0 text-sm">
          <span className="mb-1 block font-semibold text-slate-700">{t('createAssignment.gradingProfile')}</span>
          <select value={gradingProfile} onChange={(e) => setGradingProfile(e.target.value)} className={inputClass}>
            <option value="GENERAL">{t('createAssignment.gradingGeneral')}</option>
            <option value="ARABIC_ESSAY">{t('createAssignment.gradingArabicEssay')}</option>
          </select>
        </label>
        <label className="block min-w-0 text-sm">
          <span className="mb-1 block font-semibold text-slate-700">{t('createAssignment.resultVisibility')}</span>
          <select value={resultVisibility} onChange={(e) => setResultVisibility(e.target.value)} className={inputClass}>
            <option value="IMMEDIATE">{t('createAssignment.visibilityImmediate')}</option>
            <option value="AFTER_DEADLINE">{t('createAssignment.visibilityAfterDeadline')}</option>
            <option value="AFTER_REVIEW">{t('createAssignment.visibilityAfterReview')}</option>
          </select>
        </label>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={saving} className={`${primaryBtn} flex-1`}>
          {saving ? t('googleClassroom.importing') : t('googleClassroom.importThis')}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className={`${secondaryBtn} flex-1`}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
};

const FRONTEND_CLIENT_ID = process.env.REACT_APP_GOOGLE_CLIENT_ID || '';

// Kept separate so the Google popup hook only mounts when it is needed.
const ConnectGoogleButton = ({ onCode, onError, busy, label }) => {
  const login = useGoogleLogin({
    flow: 'auth-code',
    scope: GOOGLE_CLASSROOM_SCOPES,
    onSuccess: ({ code }) => onCode(code),
    onError: () => onError(),
  });
  return (
    <button type="button" onClick={() => login()} disabled={busy} className={primaryBtn}>
      {label}
    </button>
  );
};

const GoogleClassroomImportModal = ({ classroomId, linkedCourseId, onClose, onImported }) => {
  const { t, lang } = useI18n();
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [courses, setCourses] = useState([]);
  const [coursesLoading, setCoursesLoading] = useState(false);
  const [courseId, setCourseId] = useState(linkedCourseId || '');
  const [courseWork, setCourseWork] = useState([]);
  const [courseWorkLoading, setCourseWorkLoading] = useState(false);
  const [error, setError] = useState('');
  const [openItemId, setOpenItemId] = useState('');
  const [notice, setNotice] = useState('');

  const loadStatus = useCallback(async () => {
    try {
      const res = await getGoogleClassroomStatus();
      setStatus(res.data);
      setStatusError('');
    } catch (err) {
      setStatusError(errorMessage(err, t('googleClassroom.loadFailed')));
    }
  }, [t]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const loadCourses = useCallback(async () => {
    try {
      setCoursesLoading(true);
      setError('');
      const res = await getGoogleClassroomCourses();
      const list = res.data || [];
      setCourses(list);
      setCourseId((prev) => prev || (list.length === 1 ? list[0].id : ''));
    } catch (err) {
      setError(errorMessage(err, t('googleClassroom.loadFailed')));
      if (err?.response?.data?.code === 'RECONNECT_REQUIRED') {
        setStatus((prev) => ({ ...(prev || {}), connected: false }));
      }
    } finally {
      setCoursesLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (status?.connected) loadCourses();
  }, [status?.connected, loadCourses]);

  const loadCourseWork = useCallback(async () => {
    if (!courseId) {
      setCourseWork([]);
      return;
    }
    try {
      setCourseWorkLoading(true);
      setError('');
      const res = await getGoogleClassroomCourseWork(courseId, classroomId);
      setCourseWork((res.data || []).map((item) => ({ ...item, courseId })));
    } catch (err) {
      setCourseWork([]);
      setError(errorMessage(err, t('googleClassroom.loadFailed')));
    } finally {
      setCourseWorkLoading(false);
    }
  }, [courseId, classroomId, t]);

  useEffect(() => {
    if (status?.connected) loadCourseWork();
  }, [status?.connected, loadCourseWork]);

  const handleCode = async (code) => {
    try {
      setConnecting(true);
      setError('');
      await connectGoogleClassroom(code);
      await loadStatus();
    } catch (err) {
      setError(errorMessage(err, t('googleClassroom.connectFailed')));
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm(t('googleClassroom.disconnectConfirm'))) return;
    try {
      await disconnectGoogleClassroom();
      setCourses([]);
      setCourseWork([]);
      await loadStatus();
    } catch (err) {
      setError(errorMessage(err, t('googleClassroom.loadFailed')));
    }
  };

  const handleImported = async (item) => {
    setOpenItemId('');
    setNotice(t('googleClassroom.importedNotice').replace('{title}', item.title));
    await loadCourseWork();
    onImported?.();
  };

  const formatDue = (value) => {
    if (!value) return t('common.noDeadline');
    return new Date(value).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  };

  const renderBody = () => {
    if (statusError) {
      return <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{statusError}</div>;
    }
    if (!status) {
      return <p className="py-8 text-center text-slate-600">{t('common.loading')}</p>;
    }
    if (!status.configured || !FRONTEND_CLIENT_ID) {
      return (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t('googleClassroom.notConfigured')}
        </div>
      );
    }
    if (!status.connected) {
      return (
        <div className="space-y-4 text-center">
          <p className="text-sm text-slate-600">{t('googleClassroom.connectBody')}</p>
          <ConnectGoogleButton
            onCode={handleCode}
            onError={() => setError(t('googleClassroom.connectFailed'))}
            busy={connecting}
            label={connecting ? t('common.loading') : t('googleClassroom.connect')}
          />
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-start text-sm text-red-700">{error}</div>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <div className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-emerald-800">
            {t('googleClassroom.connectedAs')}{' '}
            <span className="font-semibold" dir="ltr">
              {status.googleEmail || 'Google'}
            </span>
          </p>
          <button type="button" onClick={handleDisconnect} className="self-start text-sm font-semibold text-slate-600 underline-offset-2 hover:underline sm:self-auto">
            {t('googleClassroom.disconnect')}
          </button>
        </div>

        <label className="block text-sm">
          <span className="mb-1 block font-semibold text-slate-700">{t('googleClassroom.course')}</span>
          <select
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value);
              setOpenItemId('');
              setNotice('');
            }}
            disabled={coursesLoading}
            className={inputClass}
          >
            <option value="">{coursesLoading ? t('common.loading') : t('googleClassroom.chooseCourse')}</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.name}
                {course.section ? ` · ${course.section}` : ''}
              </option>
            ))}
          </select>
          {!coursesLoading && courses.length === 0 && (
            <span className="mt-1 block text-xs text-slate-500">{t('googleClassroom.noCourses')}</span>
          )}
        </label>

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</div>
        )}
        {error && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

        {courseId &&
          (courseWorkLoading ? (
            <p className="py-6 text-center text-slate-600">{t('common.loading')}</p>
          ) : courseWork.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
              {t('googleClassroom.noCourseWork')}
            </div>
          ) : (
            <ul className="space-y-3">
              {courseWork.map((item) => (
                <li key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-slate-900" dir="auto">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {t('common.due')}: {formatDue(item.dueAt)}
                        {item.maxPoints ? ` · ${item.maxPoints} ${t('common.points')}` : ''}
                        {' · '}
                        {t('googleClassroom.attachmentsCount').replace('{count}', item.attachments.length)}
                      </p>
                    </div>
                    {item.importedAssignmentId ? (
                      <span className="self-start rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
                        {t('googleClassroom.alreadyImported')}
                      </span>
                    ) : openItemId !== item.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenItemId(item.id);
                          setNotice('');
                        }}
                        className={`${secondaryBtn} shrink-0`}
                      >
                        {t('googleClassroom.import')}
                      </button>
                    ) : null}
                  </div>
                  {openItemId === item.id && (
                    <ImportForm
                      item={item}
                      classroomId={classroomId}
                      onDone={() => handleImported(item)}
                      onCancel={() => setOpenItemId('')}
                    />
                  )}
                </li>
              ))}
            </ul>
          ))}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 px-4 py-4 sm:items-center sm:py-6">
      <div className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:max-h-[90vh]">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">Google Classroom</p>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{t('googleClassroom.title')}</h2>
            <p className="mt-1 text-sm text-slate-600">{t('googleClassroom.subtitle')}</p>
          </div>
          <button type="button" onClick={onClose} className={`${secondaryBtn} shrink-0 px-3`}>
            {t('common.close')}
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5 sm:px-6">{renderBody()}</div>
      </div>
    </div>
  );
};

export default GoogleClassroomImportModal;
