import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import logo from '../images/image.png';

const Icon = ({ name, className = 'h-6 w-6' }) => {
  const common = {
    className,
    fill: 'none',
    viewBox: '0 0 24 24',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  switch (name) {
    case 'folder':
      return (
        <svg {...common}>
          <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v8A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5v-10Z" />
          <path d="M8 13h8M8 16h5" />
        </svg>
      );
    case 'bolt':
      return (
        <svg {...common}>
          <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
        </svg>
      );
    case 'compass':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
        </svg>
      );
    case 'users':
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
          <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
        </svg>
      );
    case 'upload':
      return (
        <svg {...common}>
          <path d="M12 16V4M7 9l5-5 5 5" />
          <path d="M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16" />
        </svg>
      );
    case 'file':
      return (
        <svg {...common}>
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
          <path d="M14 3v5h5M9 13h6M9 17h4" />
        </svg>
      );
    case 'sparkle':
      return (
        <svg {...common}>
          <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />
        </svg>
      );
    case 'check':
      return (
        <svg {...common} strokeWidth={2.4}>
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      );
    case 'arrow':
      return (
        <svg {...common} strokeWidth={2.2}>
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      );
    default:
      return null;
  }
};

const LandingPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, lang } = useI18n();
  const isArabic = lang === 'ar';

  React.useEffect(() => {
    if (user) {
      if (user.role === 'ADMIN') {
        navigate('/admin/users');
      } else if (user.role === 'TEACHER') {
        navigate('/teacher-dashboard');
      } else if (user.role === 'ASSISTANT') {
        navigate('/assistant-dashboard');
      } else {
        navigate('/student-dashboard');
      }
    }
  }, [user, navigate]);

  // Letter-spacing breaks Arabic letter joining, so only use it for Latin text.
  const eyebrow = isArabic
    ? 'text-sm font-semibold'
    : 'text-xs font-semibold uppercase tracking-[0.18em]';

  const features = [
    { icon: 'folder', label: 'landing.organize', title: 'landing.organizeTitle', body: 'landing.organizeBody' },
    { icon: 'bolt', label: 'landing.improve', title: 'landing.improveTitle', body: 'landing.improveBody' },
    { icon: 'compass', label: 'landing.support', title: 'landing.supportTitle', body: 'landing.supportBody' },
    { icon: 'users', label: 'landing.connect', title: 'landing.connectTitle', body: 'landing.connectBody' },
  ];

  const steps = [
    { icon: 'upload', title: 'landing.step1Title', body: 'landing.step1Body' },
    { icon: 'file', title: 'landing.step2Title', body: 'landing.step2Body' },
    { icon: 'sparkle', title: 'landing.step3Title', body: 'landing.step3Body' },
  ];

  const highlights = ['landing.studentSuccess', 'landing.teacherEfficiency', 'landing.clearFeedback'];

  const primaryBtn =
    'inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-base font-semibold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 sm:w-auto';
  const secondaryBtn =
    'inline-flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-base font-semibold text-slate-800 transition hover:border-slate-400 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 sm:w-auto';

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5"
            aria-label="Sa7a7ly"
          >
            <img
              src={logo}
              alt="Sa7a7ly logo"
              className="h-9 w-9 rounded-lg border border-slate-200 bg-white p-1"
            />
            <span className="text-lg font-bold tracking-tight text-slate-900">Sa7a7ly</span>
          </button>
          <nav className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 sm:px-4"
            >
              {t('common.login')}
            </button>
            <button
              type="button"
              onClick={() => navigate('/register')}
              className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 sm:px-4"
            >
              {t('common.register')}
            </button>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.12),transparent_60%)]"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(15,23,42,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(15,23,42,0.04)_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
          aria-hidden="true"
        />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pb-20 sm:pt-16 lg:grid-cols-2 lg:gap-16 lg:px-8 lg:pb-28 lg:pt-24">
          <div className="text-center lg:text-start">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-sm font-medium text-emerald-800">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              {t('landing.badge')}
            </span>
            <h1
              className={`mt-6 text-4xl font-extrabold text-slate-900 sm:text-5xl xl:text-6xl ${
                isArabic ? 'leading-[1.3]' : 'leading-[1.1] tracking-tight'
              }`}
            >
              {t('landing.headline')}
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-lg leading-8 text-slate-600 lg:mx-0">
              {t('landing.subhead')}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
              <button type="button" onClick={() => navigate('/register')} className={primaryBtn}>
                {t('landing.ctaPrimary')}
                <Icon name="arrow" className="h-4 w-4 rtl:rotate-180" />
              </button>
              <button type="button" onClick={() => navigate('/login')} className={secondaryBtn}>
                {t('landing.ctaSecondary')}
              </button>
            </div>
            <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-3 lg:justify-start">
              {highlights.map((key) => (
                <li key={key} className="flex items-center gap-2 text-sm font-medium text-slate-700">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                    <Icon name="check" className="h-3 w-3" />
                  </span>
                  {t(key)}
                </li>
              ))}
            </ul>
          </div>

          {/* Product preview */}
          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <div
              className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-emerald-200/50 via-sky-100/40 to-transparent blur-2xl"
              aria-hidden="true"
            />
            <div className="relative rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl shadow-slate-900/10 sm:p-6">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white">
                    {isArabic ? 'س' : 'SA'}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{t('landing.previewStudent')}</p>
                    <p className="truncate text-xs text-slate-500">{t('landing.previewAssignment')}</p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                  {t('landing.previewGraded')}
                </span>
              </div>

              <div className="flex items-end justify-between gap-4 py-5">
                <div>
                  <p className="text-xs font-medium text-slate-500">{t('landing.previewScore')}</p>
                  <p className="mt-1 text-4xl font-extrabold tracking-tight text-slate-900" dir="ltr">
                    18<span className="text-xl font-semibold text-slate-400">/20</span>
                  </p>
                </div>
                <div className="w-1/2">
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full w-[90%] rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 rtl:bg-gradient-to-l" />
                  </div>
                  <p className="mt-2 text-end text-xs font-medium text-slate-500">90%</p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-800">{t('landing.previewQ1')}</p>
                    <span className="text-sm font-semibold text-emerald-700" dir="ltr">10/10</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-slate-500">{t('landing.previewQ1Note')}</p>
                </div>
                <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-800">{t('landing.previewQ2')}</p>
                    <span className="text-sm font-semibold text-amber-700" dir="ltr">8/10</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-slate-600">{t('landing.previewQ2Note')}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="border-t border-slate-100 bg-slate-50/70 py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className={`${eyebrow} text-emerald-700`}>{t('landing.featuresEyebrow')}</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              {t('landing.featuresTitle')}
            </h2>
            <p className="mt-4 text-base leading-7 text-slate-600 sm:text-lg">
              {t('landing.featuresSubtitle')}
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f) => (
              <article
                key={f.label}
                className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-100 transition group-hover:bg-emerald-600 group-hover:text-white">
                  <Icon name={f.icon} className="h-5 w-5" />
                </div>
                <p className={`mt-5 ${eyebrow} text-slate-500`}>{t(f.label)}</p>
                <h3 className="mt-1.5 text-lg font-bold text-slate-900">{t(f.title)}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{t(f.body)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className={`${eyebrow} text-emerald-700`}>{t('landing.howEyebrow')}</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              {t('landing.howTitle')}
            </h2>
          </div>
          <ol className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-3 md:gap-6">
            {steps.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white">
                    {i + 1}
                  </span>
                  <span className="text-emerald-600">
                    <Icon name={s.icon} className="h-5 w-5" />
                  </span>
                </div>
                <h3 className="mt-5 text-lg font-bold text-slate-900">{t(s.title)}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{t(s.body)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Start today */}
      <section className="px-4 pb-20 sm:px-6 sm:pb-24 lg:px-8">
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-3xl bg-slate-900 px-6 py-12 text-center sm:px-12 sm:py-16">
          <div
            className="pointer-events-none absolute -top-24 start-1/2 h-64 w-[36rem] -translate-x-1/2 rounded-full bg-emerald-500/25 blur-3xl rtl:translate-x-1/2"
            aria-hidden="true"
          />
          <div className="relative mx-auto max-w-2xl">
            <img
              src={logo}
              alt="Sa7a7ly logo"
              className="mx-auto h-12 w-12 rounded-xl bg-white p-1.5"
            />
            <p className={`mt-6 ${eyebrow} text-emerald-300`}>{t('landing.startToday')}</p>
            <h2 className="mt-3 text-2xl font-bold leading-snug text-white sm:text-3xl">
              {t('landing.startBody')}
            </h2>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={() => navigate('/register')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-base font-semibold text-white transition hover:bg-emerald-400 sm:w-auto"
              >
                {t('landing.ctaPrimary')}
                <Icon name="arrow" className="h-4 w-4 rtl:rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="inline-flex w-full items-center justify-center rounded-xl border border-white/20 px-6 py-3.5 text-base font-semibold text-white transition hover:bg-white/10 sm:w-auto"
              >
                {t('common.login')}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default LandingPage;
