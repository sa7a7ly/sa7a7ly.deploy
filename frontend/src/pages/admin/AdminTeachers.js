import React, { useEffect, useState, useCallback } from 'react';
import { createTeacher, getUsers, updateTeacherSubscription } from '../../services/api';
import { useI18n } from '../../context/I18nContext';
import { PageSummary, StatGrid, StatCard } from '../../components/PageSummary';

const AdminTeachers = () => {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [teachers, setTeachers] = useState([]);
  const [submittingSubscription, setSubmittingSubscription] = useState(null);
  const [subscriptionForms, setSubscriptionForms] = useState({});
  const { t } = useI18n();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    maxSubmissions: '',
    adminSecret: sessionStorage.getItem('adminSecret') || '',
  });

  const fetchTeachers = useCallback(async () => {
    try {
      setLoading(true);
      const response = await getUsers();
      const onlyTeachers = response.data.filter((u) => u.role === 'TEACHER');
      setTeachers(onlyTeachers);
      setSubscriptionForms((prev) => {
        const next = { ...prev };
        onlyTeachers.forEach((teacher) => {
          if (!next[teacher._id]) {
            next[teacher._id] = {
              status: teacher.subscriptionStatus || 'TRIAL',
              months: '1',
              maxSubmissions: teacher.maxSubmissions ?? '',
            };
          }
        });
        return next;
      });
      setError('');
    } catch (err) {
      setError(t('errors.failedLoadTeachers'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchTeachers();
  }, [fetchTeachers]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      if (!formData.adminSecret) {
        setError(t('errors.adminSecretRequired'));
        return;
      }

      sessionStorage.setItem('adminSecret', formData.adminSecret);

      await createTeacher(
        {
          name: formData.name,
          email: formData.email,
          password: formData.password,
          maxSubmissions: formData.maxSubmissions || null,
        },
        formData.adminSecret
      );

      setFormData((prev) => ({
        ...prev,
        name: '',
        email: '',
        password: '',
      }));
      fetchTeachers();
    } catch (err) {
      setError(err.response?.data?.message || t('errors.failedCreateTeacher'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubscriptionChange = (teacherId, field, value) => {
    setSubscriptionForms((prev) => ({
      ...prev,
      [teacherId]: {
        ...prev[teacherId],
        [field]: value,
      },
    }));
  };

  const handleSubscriptionUpdate = async (teacherId) => {
    try {
      setSubmittingSubscription(teacherId);
      const data = subscriptionForms[teacherId];
      await updateTeacherSubscription(
        teacherId,
        {
          status: data.status,
          months: data.months,
          maxSubmissions: data.maxSubmissions || null,
        },
        formData.adminSecret
      );
      fetchTeachers();
    } catch (err) {
      setError(err.response?.data?.message || t('errors.failedCreateTeacher'));
    } finally {
      setSubmittingSubscription(null);
    }
  };

  return (
    <section className="space-y-8">
      <PageSummary title={t('admin.teacherManagement')} subtitle={t('admin.teachersOverview')}>
        <StatGrid columns={2}>
          <StatCard icon="user" tone="emerald" label={t('common.teachers')} value={teachers.length} />
          <StatCard icon="shield" tone="sky" label={t('stats.activeSubscriptions')} value={teachers.filter((x) => ['ACTIVE', 'TRIAL'].includes(x.subscriptionStatus)).length} />
        </StatGrid>
      </PageSummary>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <h3 className="text-2xl font-bold text-slate-900 mb-4 tracking-tight">
          {t('admin.createTeacher')}
        </h3>
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl mb-4">
            {error}
          </div>
        )}
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              {t('common.name')}
            </label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              required
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/15"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              {t('common.email')}
            </label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              required
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/15"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              {t('common.password')}
            </label>
            <input
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              required
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/15"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              Maximum submissions
            </label>
            <input
              type="number"
              min="0"
              name="maxSubmissions"
              value={formData.maxSubmissions}
              onChange={handleChange}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/15"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              {t('common.adminSecret')}
            </label>
            <input
              type="password"
              name="adminSecret"
              value={formData.adminSecret}
              onChange={handleChange}
              required
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/15"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition font-semibold disabled:opacity-50 text-sm shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
            >
              {submitting ? t('common.loading') : t('admin.createTeacher')}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <h3 className="text-2xl font-bold text-slate-900 mb-4 tracking-tight">
          {t('common.teachers')}
        </h3>
        {loading ? (
          <p className="text-slate-600">{t('common.loading')}</p>
        ) : teachers.length === 0 ? (
          <p className="text-slate-600">{t('common.noTeachersFound')}</p>
        ) : (
          <div className="space-y-3">
            {teachers.map((teacher) => {
              const statusLabel =
                teacher.subscriptionStatus === 'ACTIVE'
                  ? t('subscription.active')
                  : teacher.subscriptionStatus === 'PAST_DUE'
                  ? t('subscription.pastDue')
                  : teacher.subscriptionStatus === 'CANCELED'
                  ? t('subscription.canceled')
                  : t('subscription.trial');
              return (
              <div
                key={teacher._id}
                className="border border-slate-200 rounded-xl px-4 py-3 flex justify-between items-center"
              >
                <div>
                  <p className="font-semibold text-slate-900">{teacher.name}</p>
                  <p className="text-sm text-slate-600">{teacher.email}</p>
                  <p className="text-sm text-slate-500">
                    {t('common.subscription')}: {statusLabel}
                  </p>
                  {teacher.subscriptionEndDate && (
                    <p className="text-xs text-slate-500">
                      {t('common.endDate')}:{' '}
                      {new Date(teacher.subscriptionEndDate).toLocaleDateString()}
                    </p>
                  )}
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1.3fr_0.7fr_0.8fr_0.6fr]">
                    <select
                      value={subscriptionForms[teacher._id]?.status || 'TRIAL'}
                      onChange={(e) =>
                        handleSubscriptionChange(teacher._id, 'status', e.target.value)
                      }
                      className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    >
                      <option value="TRIAL">{t('subscription.trial')}</option>
                      <option value="ACTIVE">{t('subscription.active')}</option>
                      <option value="PAST_DUE">{t('subscription.pastDue')}</option>
                      <option value="CANCELED">{t('subscription.canceled')}</option>
                    </select>
                    <input
                      type="number"
                      min="1"
                      value={subscriptionForms[teacher._id]?.months || '1'}
                      onChange={(e) =>
                        handleSubscriptionChange(teacher._id, 'months', e.target.value)
                      }
                      className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      placeholder={t('common.months')}
                    />
                    <input
                      type="number"
                      min="0"
                      value={subscriptionForms[teacher._id]?.maxSubmissions ?? ''}
                      onChange={(e) =>
                        handleSubscriptionChange(teacher._id, 'maxSubmissions', e.target.value)
                      }
                      className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      placeholder="Max submissions"
                    />
                    <button
                      type="button"
                      onClick={() => handleSubscriptionUpdate(teacher._id)}
                      disabled={submittingSubscription === teacher._id}
                      className="rounded-xl bg-slate-900 px-3 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
                    >
                      {submittingSubscription === teacher._id
                        ? t('common.loading')
                        : t('common.update')}
                    </button>
                  </div>
                </div>
                <span className="text-xs font-semibold bg-emerald-100 text-emerald-700 px-3 py-1 rounded-full">
                  TEACHER
                </span>
              </div>
            );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

export default AdminTeachers;
