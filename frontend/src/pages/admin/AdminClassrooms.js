import React, { useEffect, useState, useCallback } from 'react';
import { getClassrooms } from '../../services/api';
import { useI18n } from '../../context/I18nContext';
import { PageSummary, StatGrid, StatCard, CopyCodeChip } from '../../components/PageSummary';

const AdminClassrooms = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [classrooms, setClassrooms] = useState([]);
  const { t } = useI18n();

  const fetchClassrooms = useCallback(async () => {
    try {
      setLoading(true);
      const response = await getClassrooms();
      setClassrooms(response.data);
      setError('');
    } catch (err) {
      setError(t('errors.failedLoadClassrooms'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchClassrooms();
  }, [fetchClassrooms]);

  return (
    <section className="space-y-6">
      <PageSummary title={t('admin.overviewClassrooms')} subtitle={t('admin.classroomsOverview')}>
        <StatGrid columns={2}>
          <StatCard icon="classroom" tone="emerald" label={t('stats.total')} value={classrooms.length} />
          <StatCard icon="users" tone="sky" label={t('stats.students')} value={classrooms.reduce((sum, c) => sum + (c.studentIds?.length || 0), 0)} />
        </StatGrid>
      </PageSummary>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <h3 className="text-2xl font-bold text-slate-900 mb-4 tracking-tight">
          {t('common.classrooms')}
        </h3>
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl mb-4">
          {error}
        </div>
      )}
      {loading ? (
        <p className="text-slate-600">{t('common.loading')}</p>
      ) : classrooms.length === 0 ? (
        <p className="text-slate-600">{t('common.noClassroomsFound')}</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {classrooms.map((c) => (
            <li
              key={c._id}
              className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900 rtl:text-right" dir="auto">{c.name}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>
                    {t('stats.students')}: {c.studentIds?.length || 0}
                  </span>
                  <span className="truncate font-mono" dir="ltr">{c._id}</span>
                </p>
              </div>
              <CopyCodeChip code={c.joinCode} copyLabel={t('teacher.copyCode')} copiedLabel={t('teacher.copied')} />
            </li>
          ))}
        </ul>
      )}
      </div>
    </section>
  );
};

export default AdminClassrooms;
