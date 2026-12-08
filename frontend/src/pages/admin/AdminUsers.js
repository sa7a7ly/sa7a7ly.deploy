import React, { useEffect, useState, useCallback } from 'react';
import { getUsers } from '../../services/api';
import { useI18n } from '../../context/I18nContext';
import { PageSummary, StatGrid, StatCard } from '../../components/PageSummary';

const AdminUsers = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [users, setUsers] = useState([]);
  const { t } = useI18n();

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const response = await getUsers();
      setUsers(response.data);
      setError('');
    } catch (err) {
      setError(t('errors.failedLoadUsers'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  return (
    <section className="space-y-6">
      <PageSummary title={t('common.users')} subtitle={t('stats.usersBody')}>
        <StatGrid columns={4}>
          <StatCard icon="users" tone="slate" label={t('stats.total')} value={users.length} />
          <StatCard icon="user" tone="emerald" label={t('common.teachers')} value={users.filter((u) => u.role === 'TEACHER').length} />
          <StatCard icon="users" tone="sky" label={t('stats.students')} value={users.filter((u) => u.role === 'STUDENT').length} />
          <StatCard icon="shield" tone="violet" label={t('common.assistants')} value={users.filter((u) => u.role === 'ASSISTANT').length} />
        </StatGrid>
      </PageSummary>

      <div className="bg-white rounded-xl shadow p-6">
        <h2 className="text-2xl font-bold text-gray-900 mb-4 tracking-tight">
          {t('common.users')}
        </h2>
        {error && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-xl mb-4">
            {error}
          </div>
        )}
        {loading ? (
          <p className="text-gray-600">{t('common.loading')}</p>
        ) : users.length === 0 ? (
          <p className="text-gray-600">{t('common.noUsersFound')}</p>
        ) : (
          <div className="space-y-3">
            {users.map((u) => (
              <div
                key={u._id}
                className="border border-gray-200 rounded-xl px-4 py-3 flex justify-between items-center"
              >
                <div>
                  <p className="font-semibold text-gray-900">{u.name}</p>
                  <p className="text-sm text-gray-600">{u.email}</p>
                </div>
                <span className="text-xs font-semibold bg-gray-100 text-gray-700 px-2 py-1 rounded-xl">
                  {u.role}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

export default AdminUsers;
