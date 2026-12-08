import React, { useEffect, useState, useCallback } from 'react';
import { getAllAssignments } from '../../services/api';
import { useI18n } from '../../context/I18nContext';
import { PageSummary, StatGrid, StatCard } from '../../components/PageSummary';

const AdminAssignments = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [assignments, setAssignments] = useState([]);
  const { t } = useI18n();

  const fetchAssignments = useCallback(async () => {
    try {
      setLoading(true);
      const response = await getAllAssignments();
      setAssignments(response.data);
      setError('');
    } catch (err) {
      setError(t('errors.failedLoadAssignments'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchAssignments();
  }, [fetchAssignments]);

  return (
    <section className="space-y-6">
      <PageSummary title={t('admin.overviewAssignments')} subtitle={t('admin.assignmentsOverview')}>
        <StatGrid columns={2}>
          <StatCard icon="file" tone="emerald" label={t('stats.total')} value={assignments.length} />
          <StatCard icon="clock" tone="sky" label={t('stats.open')} value={assignments.filter((a) => !a.dueDate || new Date(a.dueDate).getTime() > Date.now()).length} />
        </StatGrid>
      </PageSummary>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <h3 className="text-2xl font-bold text-slate-900 mb-4 tracking-tight">
          {t('common.assignments')}
        </h3>
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl mb-4">
          {error}
        </div>
      )}
      {loading ? (
        <p className="text-slate-600">{t('common.loading')}</p>
      ) : assignments.length === 0 ? (
        <p className="text-slate-600">{t('common.noAssignmentsFound')}</p>
      ) : (
        <div className="space-y-3">
          {assignments.map((a) => (
            <div
              key={a._id}
              className="border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between"
            >
              <div>
                <p className="font-semibold text-slate-900">{a.title}</p>
                <p className="text-sm text-slate-600">
                  Assignment ID: {a._id}
                </p>
              </div>
              <span className="text-xs font-semibold bg-emerald-100 text-emerald-700 px-3 py-1 rounded-full">
                {a.totalPoints} pts
              </span>
            </div>
          ))}
        </div>
      )}
      </div>
    </section>
  );
};

export default AdminAssignments;
