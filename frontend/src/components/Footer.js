import React from 'react';
import logo from '../images/image.png';
import { useI18n } from '../context/I18nContext';

const contactLinks = [
  { label: 'whatsapp', href: 'https://wa.me/201095490525', i18n: true },
  { label: 'Instagram', href: 'https://www.instagram.com/sa7a7ly?igsh=MWwxbGRsdnM1NGtzdg==' },
  { label: 'YouTube', href: '#' },
  { label: 'Facebook', href: '#' },
];

const Footer = () => {
  const { t } = useI18n();

  return (
    <footer className="border-t border-slate-800 bg-slate-950 text-slate-300">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr] lg:px-8">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <img
              src={logo}
              alt="Sa7a7ly logo"
              className="h-10 w-10 rounded-xl bg-white p-1.5"
            />
            <div>
              <p className="text-base font-bold text-white">Sa7a7ly</p>
              <p className="text-sm text-emerald-400">{t('footer.brandTitle')}</p>
            </div>
          </div>
          <p className="max-w-sm text-sm leading-6 text-slate-400">{t('footer.brandBody')}</p>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-semibold text-white">{t('footer.aboutTitle')}</p>
          <p className="text-sm leading-6 text-slate-400">{t('footer.aboutBody')}</p>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-semibold text-white">{t('footer.joinTitle')}</p>
          <p className="text-sm leading-6 text-slate-400">{t('footer.joinBody')}</p>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-semibold text-white">{t('footer.contactTitle')}</p>
          <ul className="space-y-2 text-sm">
            {contactLinks.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  className="text-slate-400 transition hover:text-white"
                  rel="noreferrer"
                  target="_blank"
                >
                  {link.i18n ? t('footer.whatsapp') : link.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-800/80">
        <div className="mx-auto max-w-7xl px-4 py-5 text-xs text-slate-500 sm:px-6 lg:px-8">
          © {new Date().getFullYear()} {t('footer.copyright')}
        </div>
      </div>
    </footer>
  );
};

export default Footer;
