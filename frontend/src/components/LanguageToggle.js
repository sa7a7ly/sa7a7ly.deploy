import React from 'react';
import { useI18n } from '../context/I18nContext';

const LanguageToggle = () => {
  const { lang, toggleLang } = useI18n();
  const isArabic = lang === 'ar';

  return (
    <button
      type="button"
      onClick={toggleLang}
      className="fixed bottom-4 end-4 z-50 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-lg shadow-slate-900/10 backdrop-blur transition hover:border-slate-300 hover:text-slate-900 sm:bottom-6 sm:end-6 sm:px-4"
      aria-label="Toggle language"
    >
      <svg
        className="h-4 w-4 text-emerald-600"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={1.8}
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
      </svg>
      {isArabic ? 'English' : 'العربية'}
    </button>
  );
};

export default LanguageToggle;
