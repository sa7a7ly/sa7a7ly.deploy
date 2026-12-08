// Builds the per-submission feedback PDF on top of the shared report helper.
import { createReport, hasArabic, safeFileName, PDF_COLORS } from './pdfReport';
import { prepareFeedbackForPdf } from './feedbackPdf';

const LABELS = {
  en: {
    title: 'Assignment Feedback',
    subtitle: 'Sa7a7ly',
    student: 'Student',
    assignment: 'Assignment',
    grade: 'Grade',
    feedbackSummary: 'Feedback Summary',
    breakdown: 'Question Breakdown',
    lost: 'Marks lost',
    summary: 'Overall Summary',
    mistakes: 'Major Mistakes',
    improve: 'How To Improve',
    footer: 'Sa7a7ly',
  },
  ar: {
    title: 'تقرير الواجب',
    subtitle: 'صححلي',
    student: 'الطالب',
    assignment: 'الواجب',
    grade: 'الدرجة',
    feedbackSummary: 'ملخص التصحيح',
    breakdown: 'تفصيل الدرجات',
    lost: 'الدرجات المفقودة',
    summary: 'الملخص العام',
    mistakes: 'أهم الأخطاء',
    improve: 'كيف تتحسن',
    footer: 'صححلي',
  },
};

const FIELD_PATTERNS = {
  max: /^(?:Max Marks|الدرجة الكلية)\s*:\s*(.*)$/i,
  score: /^(?:Your Marks|درجتك)\s*:\s*(.*)$/i,
  lost: /^(?:Marks Lost|الدرجات المفقودة)\s*:\s*(.*)$/i,
  reason: /^(?:Reason|سبب الخصم)\s*:\s*(.*)$/i,
};
const SECTION_PATTERNS = {
  breakdown: /^(?:Question Breakdown|تفصيل الدرجات)\s*:?\s*$/i,
  summary: /^(?:Overall Summary|الملخص العام)\s*:?\s*(.*)$/i,
  mistakes: /^(?:Major Mistakes|أهم الأخطاء)\s*:?\s*$/i,
  improve: /^(?:How To Improve|كيف تتحسن)\s*:?\s*$/i,
};

// Turn the stored feedback text into structured parts. Unknown formats fall back to `raw`.
export const parseFeedback = (feedback) => {
  const text = String(feedback || '').replace(/\r\n/g, '\n').trim();
  const result = { questions: [], summary: '', mistakes: [], advice: [], raw: text };
  if (!text) return result;

  const lines = text.split('\n');
  let section = 'breakdown';
  let current = null;
  let lastField = null;

  const pushQuestion = () => {
    if (current && (current.max !== '' || current.score !== '')) result.questions.push(current);
    current = null;
    lastField = null;
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (SECTION_PATTERNS.breakdown.test(line)) {
      section = 'breakdown';
      return;
    }
    const summaryMatch = line.match(SECTION_PATTERNS.summary);
    if (summaryMatch) {
      pushQuestion();
      section = 'summary';
      if (summaryMatch[1]) result.summary += summaryMatch[1];
      return;
    }
    if (SECTION_PATTERNS.mistakes.test(line)) {
      pushQuestion();
      section = 'mistakes';
      return;
    }
    if (SECTION_PATTERNS.improve.test(line)) {
      pushQuestion();
      section = 'improve';
      return;
    }

    if (section === 'summary') {
      if (line) result.summary += (result.summary ? '\n' : '') + line;
      return;
    }
    if (section === 'mistakes' || section === 'improve') {
      const item = line.replace(/^[-•*]\s*/, '');
      if (item) (section === 'mistakes' ? result.mistakes : result.advice).push(item);
      return;
    }

    // breakdown
    if (!line) {
      if (current && lastField === 'reason') pushQuestion();
      return;
    }
    const field = Object.keys(FIELD_PATTERNS).find((key) => FIELD_PATTERNS[key].test(line));
    if (field) {
      if (!current) current = { label: '', max: '', score: '', lost: '', reason: '' };
      current[field] = line.match(FIELD_PATTERNS[field])[1].trim();
      lastField = field;
      return;
    }
    if (current && lastField === 'reason') {
      current.reason += `\n${line}`;
      return;
    }
    // A new question label line
    pushQuestion();
    current = { label: line, max: '', score: '', lost: '', reason: '' };
    lastField = 'label';
  });
  pushQuestion();
  return result;
};

export const buildFeedbackReport = async ({
  student,
  assignmentTitle,
  grade,
  totalPoints,
  feedback,
  logoSrc,
  lang,
}) => {
  const parsed = parseFeedback(feedback);
  const rtl = hasArabic(feedback) || (!feedback && lang === 'ar');
  const L = LABELS[rtl ? 'ar' : 'en'];

  const report = await createReport({
    rtl,
    logoSrc,
    theme: 'classic',
    title: L.title,
    subtitle: L.subtitle,
    footerText: L.footer,
  });

  const total = totalPoints != null && Number(totalPoints) > 0 ? Number(totalPoints) : null;
  report.summaryBox(
    [
      { label: L.student, value: student || 'N/A' },
      { label: L.assignment, value: assignmentTitle || 'N/A' },
      { label: L.grade, value: `${grade ?? 'N/A'}${total ? ` / ${total}` : ''}` },
    ],
    { widths: [0.32, 0.48, 0.2] }
  );

  report.beginFrame(L.feedbackSummary);

  if (parsed.questions.length > 0) {
    report.heading(L.breakdown);
    parsed.questions.forEach((q) => {
      report.questionBlock({
        label: q.label || '—',
        marks: q.max !== '' ? `${q.score} / ${q.max}` : String(q.score ?? ''),
        details: q.lost !== '' && q.lost !== undefined ? `${L.lost}: ${q.lost}` : '',
        reason: prepareFeedbackForPdf(q.reason, ''),
      });
    });

    if (parsed.summary) {
      report.heading(L.summary);
      report.text(prepareFeedbackForPdf(parsed.summary, ''), { size: 10, gap: 4 });
    }
    if (parsed.mistakes.length) {
      report.heading(L.mistakes);
      report.bullets(parsed.mistakes, { dot: PDF_COLORS.muted });
    }
    if (parsed.advice.length) {
      report.heading(L.improve);
      report.bullets(parsed.advice, { dot: PDF_COLORS.muted });
    }
  } else {
    // Unknown format: show the feedback text as-is.
    report.text(prepareFeedbackForPdf(parsed.raw || '—', '—'), { size: 10 });
  }

  return report;
};

export const downloadFeedbackReport = async (options) => {
  const report = await buildFeedbackReport(options);
  report.save(`feedback-${safeFileName(options.assignmentTitle, 'assignment')}.pdf`);
};
