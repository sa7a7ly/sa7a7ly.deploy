import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useI18n } from '../context/I18nContext';

const AdminNav = () => {
  const location = useLocation();
  const { t } = useI18n();
  const links = [
    { to: '/admin/users', label: t('common.users') },
    { to: '/admin/teachers', label: t('common.teachers') },
    { to: '/admin/classrooms', label: t('common.classrooms') },
    { to: '/admin/assignments', label: t('common.assignments') },
    { to: '/admin/submissions', label: t('common.submissions') },
    { to: '/admin/files', label: t('common.files') },
  ];

  return (
    <div className="border-b border-slate-200 bg-white">
      <div className="scrollbar-thin mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8">
        {links.map((link) => {
          const isActive = location.pathname === link.to;
          return (
            <Link
              key={link.to}
              to={link.to}
              aria-current={isActive ? 'page' : undefined}
              className={`relative shrink-0 whitespace-nowrap px-3 py-3.5 text-sm font-semibold transition sm:px-4 ${
                isActive
                  ? 'text-emerald-700 after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-emerald-600'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
};

export default AdminNav;
