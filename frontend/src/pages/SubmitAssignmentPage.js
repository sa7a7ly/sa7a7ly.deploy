import React, { useState, useRef, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  submitAssignment,
  getAssignmentById,
  getStudentSubmission,
  getSubmissionById,
  createResubmissionRequest,
} from '../services/api';
import { jsPDF } from 'jspdf';
import arabicEssayPdfLogo from '../images/ms_Eman_logo.jpeg';
import { useI18n } from '../context/I18nContext';
import { drawFeedbackTextToPdf, prepareFeedbackForPdf } from '../utils/feedbackPdf';
import { PageSummary } from '../components/PageSummary';
import logo from '../images/image.png';

const MAX_SUBMISSION_PDF_SIZE_BYTES = 10 * 1024 * 1024;

const countArabicChars = (value) =>
  (String(value || '').match(/[\u0600-\u06FF]/g) || []).length;

const recoverArabicMojibake = (value) => {
  const text = String(value || '');
  if (!text) return text;
  if (!/[þÿØÙ]/.test(text)) return text;

  const bytes = Uint8Array.from(text, (ch) => ch.charCodeAt(0) & 0xff);
  const candidates = [text];

  try {
    candidates.push(new TextDecoder('utf-8').decode(bytes));
  } catch (_) {}
  try {
    candidates.push(new TextDecoder('utf-16le').decode(bytes));
  } catch (_) {}
  try {
    if (bytes.length % 2 === 0) {
      const swapped = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i += 2) {
        swapped[i] = bytes[i + 1];
        swapped[i + 1] = bytes[i];
      }
      candidates.push(new TextDecoder('utf-16le').decode(swapped));
    }
  } catch (_) {}
  try {
    candidates.push(decodeURIComponent(escape(text)));
  } catch (_) {}

  let best = text;
  let bestScore = countArabicChars(text);
  candidates.forEach((candidate) => {
    const score = countArabicChars(candidate);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  });
  return best;
};

const parseFeedbackSections = (feedbackText) => {
  const text = recoverArabicMojibake(feedbackText);
  const hasArabic = /[\u0600-\u06FF]/.test(text);
  const questionsMatch = text.match(
    hasArabic
      ? /(?:تفصيل الدرجات(?: لكل سؤال)?):\s*([\s\S]*?)(?:\n\s*(?:التقييم العام):|$)/i
      : /Question Breakdown:\s*([\s\S]*?)(?:\n\s*Overall Summary:|$)/i
  );
  const summaryMatch = text.match(
    hasArabic
      ? /التقييم العام:\s*([\s\S]*?)(?:\n\s*أهم الأخطاء:|\n\s*كيفية التحسين:|$)/i
      : /Overall Summary:\s*([\s\S]*?)(?:\n\s*Major Mistakes:|\n\s*How To Improve:|$)/i
  );
  const mistakesMatch = text.match(
    hasArabic
      ? /أهم الأخطاء:\s*([\s\S]*?)(?:\n\s*كيفية التحسين:|$)/i
      : /Major Mistakes:\s*([\s\S]*?)(?:\n\s*How To Improve:|$)/i
  );
  const improvementsMatch = text.match(
    hasArabic ? /كيفية التحسين:\s*([\s\S]*?)$/i : /How To Improve:\s*([\s\S]*?)$/i
  );

  const toList = (block) =>
    String(block || '')
      .split('\n')
      .map((line) => line.replace(/^\s*-\s*/, '').trim())
      .filter(Boolean);

  const parseQuestions = (block) => {
    const src = String(block || '').trim();
    if (!src) return [];
    const chunks = src
      .split(/\n(?=Q\d+[^\n]*\n)/i)
      .map((s) => s.trim())
      .filter(Boolean);

    return chunks.map((chunk) => {
      const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
      const questionNumber = lines[0] || (hasArabic ? 'سؤال' : 'Question');
      const maxMarks =
        (chunk.match(hasArabic ? /الدرجة الكلية:\s*([^\n]+)/i : /Max Marks:\s*([^\n]+)/i) || [])[1] ||
        'N/A';
      const studentMarks =
        (
          chunk.match(
            hasArabic ? /درجتك:\s*([^\n]+)/i : /Your Marks:\s*([^\n]+)/i
          ) || []
        )[1] || 'N/A';
      const marksLost =
        (
          chunk.match(
            hasArabic ? /الدرجات المفقودة:\s*([^\n]+)/i : /Marks Lost:\s*([^\n]+)/i
          ) || []
        )[1] || 'N/A';
      const reason =
        (chunk.match(hasArabic ? /سبب الخصم:\s*([\s\S]*)$/i : /Reason:\s*([\s\S]*)$/i) || [])[1] || '';
      return {
        questionNumber,
        maxMarks: String(maxMarks).trim(),
        studentMarks: String(studentMarks).trim(),
        marksLost: String(marksLost).trim(),
        reason: String(reason).trim(),
      };
    });
  };

  return {
    questions: parseQuestions(questionsMatch ? questionsMatch[1] : ''),
    summary: summaryMatch ? summaryMatch[1].trim() : '',
    mistakes: toList(mistakesMatch ? mistakesMatch[1] : ''),
    improvements: toList(improvementsMatch ? improvementsMatch[1] : ''),
    raw: text.trim(),
  };
};

const SubmitAssignmentPage = () => {
  const { assignmentId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const [pdf, setPdf] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorTitle, setErrorTitle] = useState('');
  const [fileError, setFileError] = useState('');
  const [result, setResult] = useState(null);
  const [assignment, setAssignment] = useState(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [timeOffsetMs, setTimeOffsetMs] = useState(0);
  const [resubmissionRequest, setResubmissionRequest] = useState(null);
  const [resubmitReason, setResubmitReason] = useState('');
  const [resubmitError, setResubmitError] = useState('');
  const [requestingResubmit, setRequestingResubmit] = useState(false);
  const [existingSubmission, setExistingSubmission] = useState(null);
  const [activeSubmissionId, setActiveSubmissionId] = useState(null);
  const [submissionStatus, setSubmissionStatus] = useState(null);
  const [resultVisible, setResultVisible] = useState(true);
  const [visibilityPolicy, setVisibilityPolicy] = useState('IMMEDIATE');
  const [infoMessage, setInfoMessage] = useState('');
  const [gradingStep, setGradingStep] = useState(0);
  const [gameMode, setGameMode] = useState('catch');
  const [gameScore, setGameScore] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [targetPos, setTargetPos] = useState({ x: 50, y: 50 });
  const [quizA, setQuizA] = useState(3);
  const [quizB, setQuizB] = useState(7);
  const [quizAnswer, setQuizAnswer] = useState('');
  const [quizScore, setQuizScore] = useState(0);
  const [bestQuizScore, setBestQuizScore] = useState(0);
  const [xoBoard, setXoBoard] = useState(Array(9).fill(null));
  const [xoWins, setXoWins] = useState(0);
  const [xoLosses, setXoLosses] = useState(0);
  const [xoDraws, setXoDraws] = useState(0);
  const [xoMessage, setXoMessage] = useState('Your turn');
  const [reactionState, setReactionState] = useState('idle');
  const [reactionStart, setReactionStart] = useState(0);
  const [reactionBest, setReactionBest] = useState(null);
  const [reactionMessage, setReactionMessage] = useState('Press start');
  const fileInputRef = useRef(null);
  const reactionTimeoutRef = useRef(null);
  const { t } = useI18n();

  const getPdfLogoByProfile = (gradingProfile) =>
    String(gradingProfile || '').toUpperCase() === 'ARABIC_ESSAY'
      ? arabicEssayPdfLogo
      : logo;

  useEffect(() => {
    let isMounted = true;

    const loadAssignment = async () => {
      try {
        const response = await getAssignmentById(assignmentId);
        if (isMounted) {
          setAssignment(response.data);
          const serverTime = response.headers['x-server-time'];
          if (serverTime) {
            setTimeOffsetMs(Number(serverTime) - Date.now());
          }
        }
      } catch (_) {
        // If this fails, we can still show the grade without max points.
      }
    };

    const loadExistingSubmission = async () => {
      try {
        const response = await getStudentSubmission(assignmentId, user?._id);
        if (!isMounted) {
          return;
        }
        const submission = response.data?.submission || null;
        const isResultVisible = response.data?.resultVisible !== false;
        const nextPolicy = response.data?.visibilityPolicy || 'IMMEDIATE';
        const latestRequest = response.data?.resubmissionRequest || null;
        const status = submission?.status || null;
        setExistingSubmission(submission);
        setActiveSubmissionId(submission?._id || null);
        setSubmissionStatus(status);
        setResultVisible(isResultVisible);
        setVisibilityPolicy(nextPolicy);
        setResubmissionRequest(latestRequest);

        if (submission && status === 'DONE' && isResultVisible) {
          setResult(submission);
          setInfoMessage(t('submit.resultTitle'));
        } else if (submission && status === 'DONE' && !isResultVisible) {
          setResult(null);
          setInfoMessage(getHiddenResultMessage(nextPolicy));
        } else if (
          submission &&
          (status === 'QUEUED' || status === 'PROCESSING' || status === 'GRADING')
        ) {
          setResult(null);
          setInfoMessage('');
        } else if (
          submission &&
          (status === 'FAILED' || status === 'FAILED_PERMANENT')
        ) {
          setResult(null);
          setInfoMessage('');
        }
      } catch (_) {
        // Ignore if no submission found.
      }
    };

    if (assignmentId) {
      loadAssignment();
      if (user?._id) {
        loadExistingSubmission();
      }
    }

    return () => {
      isMounted = false;
    };
  }, [assignmentId, user?._id, t]);

  useEffect(() => {
    const querySubmissionId = new URLSearchParams(location.search).get('submissionId');
    if (querySubmissionId) {
      setActiveSubmissionId(querySubmissionId);
    }
  }, [location.search]);

  useEffect(() => {
    if (!activeSubmissionId) {
      return undefined;
    }

    let cancelled = false;
    let intervalId = null;

    const pullSubmission = async () => {
      try {
        const response = await getSubmissionById(activeSubmissionId);
        if (cancelled) {
          return;
        }

        const payload = response.data || {};
        const status = payload.status || null;
        const isVisible = payload.resultVisible !== false;
        const policy = payload.visibilityPolicy || 'IMMEDIATE';

        setExistingSubmission(payload);
        setSubmissionStatus(status);
        setResultVisible(isVisible);
        setVisibilityPolicy(policy);

        if (status === 'DONE') {
          if (isVisible) {
            setResult(payload);
          } else {
            setResult(null);
          }
          if (intervalId) {
            clearInterval(intervalId);
            intervalId = null;
          }
          return;
        }

        if (status === 'FAILED' || status === 'FAILED_PERMANENT') {
          setResult(null);
          if (intervalId) {
            clearInterval(intervalId);
            intervalId = null;
          }
        }
      } catch (_) {
        // Keep polling silently.
      }
    };

    pullSubmission();
    intervalId = setInterval(pullSubmission, 5000);

    return () => {
      cancelled = true;
      if (intervalId) {
        clearInterval(intervalId);
      }
    };
  }, [activeSubmissionId]);

  useEffect(() => {
    if (!loading) {
      setGradingStep(0);
      return undefined;
    }

    const interval = setInterval(() => {
      setGradingStep((prev) => (prev + 1) % 4);
    }, 1500);

    return () => clearInterval(interval);
  }, [loading]);

  useEffect(() => {
    if (!loading) {
      setGameScore(0);
      setQuizScore(0);
      setQuizAnswer('');
      setReactionState('idle');
      setReactionMessage('Press start');
      setTargetPos({ x: 50, y: 50 });
      return undefined;
    }

    setGameScore(0);
    setQuizScore(0);
    setQuizAnswer('');
    setGameMode('catch');
    setQuizA(1 + Math.floor(Math.random() * 20));
    setQuizB(1 + Math.floor(Math.random() * 20));
    setXoBoard(Array(9).fill(null));
    setXoMessage('Your turn');
    setReactionState('idle');
    setReactionMessage('Press start');
    setTargetPos({ x: 50, y: 50 });

    const mover = setInterval(() => {
      setTargetPos({
        x: 12 + Math.random() * 76,
        y: 18 + Math.random() * 66,
      });
    }, 900);

    return () => clearInterval(mover);
  }, [loading]);

  useEffect(() => {
    return () => {
      if (reactionTimeoutRef.current) {
        clearTimeout(reactionTimeoutRef.current);
      }
    };
  }, []);

  const clearSubmissionErrors = () => {
    setError('');
    setErrorTitle('');
    setFileError('');
  };

  const mapSubmitError = (err) => {
    if (!err?.response) {
      return {
        title: t('submit.issueTitle'),
        message: t('submitErrors.network'),
      };
    }

    const status = Number(err.response.status);
    const serverMessage = String(err.response?.data?.message || '');
    const normalizedMessage = serverMessage.toLowerCase();

    if (normalizedMessage.includes('student pdf missing')) {
      return { title: t('submit.issueTitle'), message: t('submitErrors.pdfRequired') };
    }
    if (normalizedMessage.includes('invalid pdf upload')) {
      return { title: t('submit.issueTitle'), message: t('submitErrors.uploadInvalid') };
    }
    if (normalizedMessage.includes('assignment not found')) {
      return { title: t('submit.issueTitle'), message: t('submitErrors.assignmentNotFound') };
    }
    if (normalizedMessage.includes('submission is closed')) {
      return { title: t('submit.issueTitle'), message: t('submitErrors.closed') };
    }
    if (normalizedMessage.includes('only students can submit')) {
      return { title: t('submit.issueTitle'), message: t('submitErrors.notAllowed') };
    }

    if (status === 403) {
      return { title: t('submit.issueTitle'), message: t('submitErrors.notAllowed') };
    }
    if (status === 404) {
      return { title: t('submit.issueTitle'), message: t('submitErrors.assignmentNotFound') };
    }
    if (status >= 500) {
      return { title: t('submit.issueTitle'), message: t('submitErrors.server') };
    }

    return {
      title: t('submit.issueTitle'),
      message: serverMessage || t('submitErrors.submitFailed'),
    };
  };

  const validateAndSetPdf = (file) => {
    if (!file) {
      setPdf(null);
      return;
    }

    if (file.type !== 'application/pdf') {
      setPdf(null);
      setFileError(t('submitErrors.pdfOnly'));
      return;
    }

    if (file.size > MAX_SUBMISSION_PDF_SIZE_BYTES) {
      setPdf(null);
      setFileError(t('submitErrors.pdfTooLarge'));
      return;
    }

    setPdf(file);
    setFileError('');
    setError('');
    setErrorTitle('');
  };

  const getHiddenResultMessage = (policy) => {
    if (policy === 'AFTER_REVIEW') {
      return t('submit.resultHiddenUntilReview');
    }
    return t('submit.resultHiddenUntilDeadline');
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setIsDragActive(true);
    } else if (e.type === 'dragleave') {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    clearSubmissionErrors();

    const files = e.dataTransfer.files;
    validateAndSetPdf(files && files[0] ? files[0] : null);
  };

  const handleFileChange = (e) => {
    clearSubmissionErrors();
    validateAndSetPdf(e.target.files[0]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) {
      return;
    }
    clearSubmissionErrors();
    if (!pdf) {
      setFileError(t('submitErrors.pdfRequired'));
      return;
    }

    if (isPastDue) {
      setErrorTitle(t('submit.issueTitle'));
      setError(t('submitErrors.closed'));
      return;
    }

    if (!canSubmit) {
      setErrorTitle(t('submit.issueTitle'));
      setError(t('submitErrors.alreadySubmitted'));
      return;
    }

    setLoading(true);

    try {
      const formData = new FormData();
      formData.append('pdf', pdf);
      formData.append('assignmentId', assignmentId);
      formData.append('studentId', user._id);

      const response = await submitAssignment(formData);
      const payload = response.data?.submission ? response.data : { submission: response.data };
      const submission = payload.submission || null;
      const nextId = submission?._id || null;
      setInfoMessage(t('submit.submitted'));
      setResult(null);
      setResubmissionRequest(payload.resubmissionRequest || null);
      setExistingSubmission(submission);
      setSubmissionStatus(submission?.status || 'QUEUED');
      setActiveSubmissionId(nextId);
      setPdf(null);
      if (nextId) {
        navigate(`/submit-assignment/${assignmentId}?submissionId=${nextId}`, { replace: true });
      }
    } catch (err) {
      const mapped = mapSubmitError(err);
      setErrorTitle(mapped.title);
      setError(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const isPastDue = assignment?.dueDate
    ? new Date(assignment.dueDate).getTime() - (Date.now() + timeOffsetMs) <= 0
    : false;

  const canSubmit =
    !isPastDue &&
    (!existingSubmission ||
      (resubmissionRequest?.status === 'APPROVED' && !resubmissionRequest.used));
  const normalizedStatus = submissionStatus || existingSubmission?.status || null;
  const isBeingGraded =
    normalizedStatus === 'QUEUED' ||
    normalizedStatus === 'PROCESSING' ||
    normalizedStatus === 'GRADING';
  const isFailed =
    normalizedStatus === 'FAILED' || normalizedStatus === 'FAILED_PERMANENT';
  const doneButHidden =
    normalizedStatus === 'DONE' &&
    existingSubmission &&
    resultVisible === false;
  const waitingForReview =
    existingSubmission && !resultVisible && visibilityPolicy === 'AFTER_REVIEW';

  const handleRequestResubmission = async () => {
    if (!resubmitReason.trim()) {
      setResubmitError(t('submitErrors.requestReasonRequired'));
      return;
    }
    setRequestingResubmit(true);
    setResubmitError('');
    setError('');
    setErrorTitle('');
    try {
      const response = await createResubmissionRequest({
        assignmentId,
        studentId: user._id,
        reason: resubmitReason.trim(),
      });
      setResubmissionRequest(response.data);
      setResubmitReason('');
      setInfoMessage(t('submit.resubmitPending'));
    } catch (err) {
      setResubmitError(
        err.response?.data?.message || t('submitErrors.requestFailed')
      );
    } finally {
      setRequestingResubmit(false);
    }
  };

  const formatDateTime = (value) => {
    if (!value) {
      return t('common.noDeadline');
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? t('common.noDeadline') : date.toLocaleString();
  };

  const getTimeLeft = (value) => {
    if (!value) {
      return t('common.noDeadline');
    }
    const due = new Date(value).getTime();
    if (Number.isNaN(due)) {
      return t('common.noDeadline');
    }
    const diff = due - (Date.now() + timeOffsetMs);
    if (diff <= 0) {
      return t('common.pastDue');
    }
    const minutes = Math.floor(diff / 60000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const mins = minutes % 60;
    if (days > 0) {
      return `${days}d ${hours}h`;
    }
    if (hours > 0) {
      return `${hours}h ${mins}m`;
    }
    return `${mins}m`;
  };

  const loadImageForPdf = (src) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      resolve({
          dataUrl: canvas.toDataURL('image/png'),
          format: 'PNG',
          width: img.width,
          height: img.height,
        });
      };
      img.onerror = reject;
      img.src = src;
    });

  const handleDownloadFeedback = async () => {
    if (!result) {
      return;
    }
    const feedbackText = recoverArabicMojibake(result.feedback || '');

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 16;
    let y = 20;

    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, pageWidth, 38, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.line(0, 38, pageWidth, 38);

    try {
      const selectedPdfLogo = getPdfLogoByProfile(assignment?.gradingProfile);
      const logoAsset = await loadImageForPdf(selectedPdfLogo);
      const maxLogoWidth = 22;
      const maxLogoHeight = 18;
      const ratio =
        logoAsset.width && logoAsset.height
          ? logoAsset.width / logoAsset.height
          : 1;
      let drawWidth = maxLogoWidth;
      let drawHeight = drawWidth / ratio;
      if (drawHeight > maxLogoHeight) {
        drawHeight = maxLogoHeight;
        drawWidth = drawHeight * ratio;
      }
      const drawY = 8 + (24 - drawHeight) / 2;
      doc.addImage(
        logoAsset.dataUrl,
        logoAsset.format,
        margin,
        drawY,
        drawWidth,
        drawHeight
      );
    } catch (err) {
      // If logo fails, continue without it.
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text('Assignment Feedback', margin + 30, 20);

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text('Sa7a7ly', margin + 30, 28);

    y = 50;
    const summaryW = pageWidth - margin * 2;
    const summaryH = 24;
    const studentW = summaryW * 0.32;
    const assignmentW = summaryW * 0.48;
    const gradeW = summaryW - studentW - assignmentW;
    const studentX = margin;
    const assignmentX = studentX + studentW;
    const gradeX = assignmentX + assignmentW;

    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, summaryW, summaryH, 3, 3, 'S');
    doc.line(assignmentX, y, assignmentX, y + summaryH);
    doc.line(gradeX, y, gradeX, y + summaryH);

    const drawSectionValue = ({ label, value, x, width }) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(label, x + width / 2, y + 6, { align: 'center' });

      const valueText = String(value || 'N/A');
      const hasArabic = /[\u0600-\u06FF]/.test(valueText);

      if (!hasArabic) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        const lines = doc.splitTextToSize(valueText, width - 8);
        const singleLine = lines[0] || 'N/A';
        doc.text(singleLine, x + width / 2, y + 14, { align: 'center' });
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 120;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        doc.text(valueText, x + width / 2, y + 14, { align: 'center' });
        return;
      }

      const arabicFontFamily = "'Noto Naskh Arabic','Amiri','Tahoma','Arial',sans-serif";
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.font = `46px ${arabicFontFamily}`;
      ctx.fillStyle = '#111827';

      const horizontalPadding = 30;
      const maxTextWidthPx = canvas.width - horizontalPadding * 2;
      const words = valueText.split(/\s+/).filter(Boolean);
      const lines = [];
      let current = '';
      words.forEach((word) => {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width <= maxTextWidthPx) {
          current = test;
        } else {
          if (current) lines.push(current);
          current = word;
        }
      });
      if (current) lines.push(current);

      const singleLine = lines[0] || 'N/A';
      const displayLine = lines.length > 1 ? `${singleLine}...` : singleLine;
      ctx.fillText(displayLine, canvas.width - horizontalPadding, 10);

      const img = canvas.toDataURL('image/png');
      doc.addImage(img, 'PNG', x + 3, y + 8, width - 6, 8);
    };

    drawSectionValue({
      label: 'Student',
      value: user?.name || 'N/A',
      x: studentX,
      width: studentW,
    });
    drawSectionValue({
      label: 'Assignment',
      value: assignment?.title || 'N/A',
      x: assignmentX,
      width: assignmentW,
    });
    drawSectionValue({
      label: 'Grade',
      value: `${result.grade}${
        assignment?.totalPoints != null ? ` / ${assignment.totalPoints}` : ''
      }`,
      x: gradeX,
      width: gradeW,
    });

    y += 30;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Feedback Summary', margin, y);

    y += 6;
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, pageWidth - margin * 2, pageHeight - y - margin, 3, 3, 'S');

    y += 8;
    drawFeedbackTextToPdf({
      doc,
      text: feedbackText,
      x: margin + 4,
      y,
      width: pageWidth - margin * 2 - 8,
      pageHeight,
      margin,
      addPageFrame: () => {
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(
          margin,
          margin,
          pageWidth - margin * 2,
          pageHeight - margin * 2,
          3,
          3,
          'S'
        );
      },
    });

    const safeTitle = (assignment?.title || 'assignment')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
    doc.save(`feedback-${safeTitle || 'assignment'}.pdf`);
  };
  const feedbackSections = parseFeedbackSections(result?.feedback);

  const gradingMessages = [
    'Reading your PDF and understanding answers...',
    'Comparing with model answer carefully...',
    'Calculating marks and checking each question...',
    'Preparing feedback that helps you improve...',
  ];

  const handleCatchTarget = () => {
    setGameScore((prev) => {
      const next = prev + 1;
      setBestScore((best) => (next > best ? next : best));
      return next;
    });
    setTargetPos({
      x: 12 + Math.random() * 76,
      y: 18 + Math.random() * 66,
    });
  };

  const nextQuizQuestion = () => {
    setQuizA(1 + Math.floor(Math.random() * 20));
    setQuizB(1 + Math.floor(Math.random() * 20));
    setQuizAnswer('');
  };

  const handleQuizSubmit = (e) => {
    e.preventDefault();
    const parsed = Number(quizAnswer);
    if (!Number.isFinite(parsed)) return;
    if (parsed === quizA + quizB) {
      setQuizScore((prev) => {
        const next = prev + 1;
        setBestQuizScore((best) => (next > best ? next : best));
        return next;
      });
    }
    nextQuizQuestion();
  };

  const getWinner = (board) => {
    const lines = [
      [0, 1, 2],
      [3, 4, 5],
      [6, 7, 8],
      [0, 3, 6],
      [1, 4, 7],
      [2, 5, 8],
      [0, 4, 8],
      [2, 4, 6],
    ];
    for (const [a, b, c] of lines) {
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return board[a];
      }
    }
    return null;
  };

  const resetXo = () => {
    setXoBoard(Array(9).fill(null));
    setXoMessage('Your turn');
  };

  const handleXoMove = (idx) => {
    if (xoBoard[idx] || getWinner(xoBoard)) return;

    const nextBoard = [...xoBoard];
    nextBoard[idx] = 'X';
    const playerWinner = getWinner(nextBoard);
    if (playerWinner === 'X') {
      setXoBoard(nextBoard);
      setXoWins((v) => v + 1);
      setXoMessage('You win! Play again.');
      return;
    }

    const empty = nextBoard
      .map((cell, i) => (cell ? null : i))
      .filter((i) => i != null);
    if (empty.length === 0) {
      setXoBoard(nextBoard);
      setXoDraws((v) => v + 1);
      setXoMessage('Draw! Play again.');
      return;
    }

    const aiIndex = empty[Math.floor(Math.random() * empty.length)];
    nextBoard[aiIndex] = 'O';
    const aiWinner = getWinner(nextBoard);
    if (aiWinner === 'O') {
      setXoBoard(nextBoard);
      setXoLosses((v) => v + 1);
      setXoMessage('AI wins. Try again.');
      return;
    }

    const emptyAfterAi = nextBoard.some((cell) => cell == null);
    setXoBoard(nextBoard);
    if (!emptyAfterAi) {
      setXoDraws((v) => v + 1);
      setXoMessage('Draw! Play again.');
    } else {
      setXoMessage('Your turn');
    }
  };

  const startReactionRound = () => {
    if (reactionTimeoutRef.current) {
      clearTimeout(reactionTimeoutRef.current);
    }
    setReactionState('wait');
    setReactionMessage('Wait for GO...');
    reactionTimeoutRef.current = setTimeout(() => {
      setReactionState('go');
      setReactionStart(performance.now());
      setReactionMessage('GO! Tap now');
    }, 700 + Math.random() * 1600);
  };

  const handleReactionClick = () => {
    if (reactionState === 'idle') {
      startReactionRound();
      return;
    }
    if (reactionState === 'wait') {
      setReactionState('idle');
      setReactionMessage('Too early! Press start');
      return;
    }
    if (reactionState === 'go') {
      const time = Math.max(1, Math.round(performance.now() - reactionStart));
      setReactionBest((prev) => (prev == null || time < prev ? time : prev));
      setReactionState('idle');
      setReactionMessage(`${time} ms - Press start`);
    }
  };

  const gradingOverlay = loading ? (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm">
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-white/20 bg-white p-8 shadow-2xl">
          <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-emerald-200/70 blur-xl" />
          <div className="pointer-events-none absolute -left-10 -bottom-10 h-32 w-32 rounded-full bg-sky-200/70 blur-xl" />

          <div className="relative">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-lg">
              <span className="text-2xl animate-pulse">AI</span>
            </div>

            <h3 className="text-center text-2xl font-bold text-slate-900 tracking-tight">
              Submitting your assignment
            </h3>
            <p className="mt-2 text-center text-sm text-slate-600">
              {gradingMessages[gradingStep]}
            </p>

            <div className="mt-6">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-1/3 animate-[pulse_1.2s_ease-in-out_infinite] rounded-full bg-emerald-500" />
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setGameMode('catch')}
                    className={`rounded-xl px-3 py-1 text-xs font-semibold ${
                      gameMode === 'catch'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-slate-700 border border-slate-200'
                    }`}
                  >
                    Catch Star
                  </button>
                  <button
                    type="button"
                    onClick={() => setGameMode('math')}
                    className={`rounded-xl px-3 py-1 text-xs font-semibold ${
                      gameMode === 'math'
                        ? 'bg-sky-600 text-white'
                        : 'bg-white text-slate-700 border border-slate-200'
                    }`}
                  >
                    Quick Math
                  </button>
                  <button
                    type="button"
                    onClick={() => setGameMode('xo')}
                    className={`rounded-xl px-3 py-1 text-xs font-semibold ${
                      gameMode === 'xo'
                        ? 'bg-amber-600 text-white'
                        : 'bg-white text-slate-700 border border-slate-200'
                    }`}
                  >
                    X O
                  </button>
                  <button
                    type="button"
                    onClick={() => setGameMode('reaction')}
                    className={`rounded-xl px-3 py-1 text-xs font-semibold ${
                      gameMode === 'reaction'
                        ? 'bg-rose-600 text-white'
                        : 'bg-white text-slate-700 border border-slate-200'
                    }`}
                  >
                    Reaction
                  </button>
                </div>
                <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-600">
                  {gameMode === 'catch'
                    ? `Score: ${gameScore} | Best: ${bestScore}`
                    : gameMode === 'math'
                    ? `Score: ${quizScore} | Best: ${bestQuizScore}`
                    : gameMode === 'xo'
                    ? `W ${xoWins} / L ${xoLosses} / D ${xoDraws}`
                    : `Best: ${reactionBest == null ? '-' : `${reactionBest}ms`}`}
                </span>
              </div>
              {gameMode === 'catch' ? (
                <div className="relative h-40 rounded-xl border border-dashed border-slate-300 bg-white">
                  <button
                    type="button"
                    onClick={handleCatchTarget}
                    className="absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400 text-lg shadow-md transition hover:scale-110"
                    style={{ left: `${targetPos.x}%`, top: `${targetPos.y}%` }}
                    aria-label="Catch star"
                  >
                    ★
                  </button>
                </div>
              ) : gameMode === 'math' ? (
                <form
                  onSubmit={handleQuizSubmit}
                  className="rounded-xl border border-dashed border-slate-300 bg-white p-4"
                >
                  <p className="text-sm font-semibold text-slate-800">
                    Solve quickly: {quizA} + {quizB} = ?
                  </p>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="number"
                      value={quizAnswer}
                      onChange={(e) => setQuizAnswer(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      placeholder="Your answer"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-sky-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 transition disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
                    >
                      Check
                    </button>
                  </div>
                </form>
              ) : gameMode === 'xo' ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-800">You (X) vs AI (O)</p>
                    <button
                      type="button"
                      onClick={resetXo}
                      className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Reset
                    </button>
                  </div>
                  <p className="mb-3 text-xs text-slate-600">{xoMessage}</p>
                  <div className="grid grid-cols-3 gap-2">
                    {xoBoard.map((cell, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleXoMove(idx)}
                        className="h-12 rounded-xl border border-slate-200 text-lg font-bold text-slate-800 hover:bg-slate-50"
                      >
                        {cell || ''}
                      </button>
                    ))}
                  </div>
                </div>
              ) : gameMode === 'reaction' ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4">
                  <p className="text-sm font-semibold text-slate-800">Reaction Tap</p>
                  <p className="mt-1 text-xs text-slate-600">{reactionMessage}</p>
                  <button
                    type="button"
                    onClick={handleReactionClick}
                    className={`mt-4 h-20 w-full rounded-xl text-lg font-bold text-white transition ${
                      reactionState === 'go'
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : reactionState === 'wait'
                        ? 'bg-amber-500 hover:bg-amber-600'
                        : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    {reactionState === 'idle'
                      ? 'Start'
                      : reactionState === 'wait'
                      ? 'Wait...'
                      : 'TAP'}
                  </button>
                </div>
              ) : null}
            </div>

            <p className="mt-5 text-center text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              keep playing while grading
            </p>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  if (isBeingGraded) {
    return (
      <div className="min-h-screen bg-slate-50">
        <nav className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
          <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate(-1)}
                className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
              >
                ← {t('common.back')}
              </button>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
                  Sa7a7ly
                </p>
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t('submit.submitTitle')}</h1>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="px-4 py-2.5 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition font-semibold text-sm disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
            >
              {t('common.logout')}
            </button>
          </div>
        </nav>

        <div className="mx-auto flex min-h-[70vh] w-full max-w-4xl items-center justify-center px-4 py-10">
          <div className="relative w-full overflow-hidden rounded-3xl border border-emerald-100 bg-gradient-to-br from-white via-emerald-50/60 to-sky-50 p-8 shadow-sm sm:p-10">
            <div className="relative">
              <div className="mb-5 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-100 px-4 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-800">
                {t('submit.processingBadge')}
              </div>
              <div className="mb-6 flex items-center gap-4">
                <div className="h-11 w-11 animate-spin rounded-full border-4 border-slate-200 border-t-emerald-600" />
                <div>
                  <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl tracking-tight">
                    {visibilityPolicy === 'AFTER_REVIEW'
                      ? t('submit.processingTitleAfterReview')
                      : t('submit.processingTitle')}
                  </h2>
                  <p className="mt-1 text-sm font-semibold text-emerald-700">
                    {t('submit.processingSuccess')}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {visibilityPolicy === 'AFTER_REVIEW'
                      ? t('submit.processingBodyAfterReview')
                      : t('submit.processingBody')}
                  </p>
                </div>
              </div>

            {infoMessage && (
                <div className="mb-6 rounded-xl border border-emerald-200 bg-white/90 px-4 py-3 text-sm font-semibold text-emerald-700">
                  {infoMessage}
                </div>
            )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                    Status
                  </p>
                  <p className="mt-2 text-sm font-semibold text-emerald-700">
                    {t('submit.processingStatus')}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                    Submitted
                  </p>
                  <p className="mt-2 text-sm font-semibold text-slate-800">
                    {existingSubmission?.submittedAt
                      ? new Date(existingSubmission.submittedAt).toLocaleString()
                      : t('submit.processingJustNow')}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                    Visibility
                  </p>
                  <p className="mt-2 text-sm font-semibold text-slate-800">
                    {visibilityPolicy === 'AFTER_REVIEW'
                      ? t('submit.processingVisibilityAfterReview')
                      : t('submit.processingVisibilityAfterDeadline')}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isFailed) {
    return (
      <div className="min-h-screen bg-slate-50">
        <nav className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
          <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate(-1)}
                className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
              >
                ← {t('common.back')}
              </button>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
                  Sa7a7ly
                </p>
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t('submit.submitTitle')}</h1>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="px-4 py-2.5 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition font-semibold text-sm disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
            >
              {t('common.logout')}
            </button>
          </div>
        </nav>

        <div className="flex min-h-[70vh] items-center justify-center px-4">
          <p className="text-center text-2xl font-semibold text-red-700">
            Grading failed. Please contact support.
          </p>
        </div>
      </div>
    );
  }

  if (doneButHidden) {
    return (
      <div className="min-h-screen bg-slate-50">
        <nav className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
          <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate(-1)}
                className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
              >
                ← {t('common.back')}
              </button>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
                  Sa7a7ly
                </p>
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t('submit.resultTitle')}</h1>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="px-4 py-2.5 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition font-semibold text-sm disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
            >
              {t('common.logout')}
            </button>
          </div>
        </nav>

        <div className="mx-auto flex min-h-[70vh] w-full max-w-4xl items-center justify-center px-4 py-10">
          <div className="w-full rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-emerald-50 p-8 shadow-sm sm:p-10">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="inline-flex items-center rounded-full border border-amber-200 bg-amber-100 px-4 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-amber-800">
                  Grade Ready
                </div>
                <h2 className="mt-4 text-2xl font-bold text-slate-900 sm:text-3xl tracking-tight">
                  Your submission is graded
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-700">
                  Results are currently hidden based on assignment settings.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700">
                {visibilityPolicy === 'AFTER_REVIEW' ? 'Waiting for review approval' : 'Waiting for due date'}
              </div>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                  Results Visibility
                </p>
                <p className="mt-2 text-sm font-semibold text-slate-800">
                  {visibilityPolicy === 'AFTER_REVIEW'
                    ? 'Results will appear after teacher review.'
                    : 'Results will appear after deadline.'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                  Last Submission
                </p>
                <p className="mt-2 text-sm font-semibold text-slate-800">
                  {existingSubmission?.submittedAt
                    ? new Date(existingSubmission.submittedAt).toLocaleString()
                    : 'Not available'}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                onClick={() => navigate(-1)}
                className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
              >
                {t('common.back')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (result) {
    return (
      <div className="min-h-screen bg-slate-50">
        {gradingOverlay}
        <nav className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
          <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate(-1)}
                className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
              >
                ← {t('common.back')}
              </button>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
                  Sa7a7ly
                </p>
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                  {t('submit.resultTitle')}
                </h1>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="px-4 py-2.5 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition font-semibold text-sm disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
            >
              {t('common.logout')}
            </button>
          </div>
        </nav>

        <div className="max-w-6xl mx-auto px-4 py-8">
          <div className="space-y-6">
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-800 px-6 py-6 text-white sm:px-8">
                <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
                  <div className="max-w-2xl">
                    <p className="text-xs font-semibold uppercase tracking-[0.28em] text-emerald-200">
                      Sa7a7ly
                    </p>
                    <h2 className="mt-3 text-3xl font-bold tracking-tight">
                      {assignment?.title || t('submit.resultTitle')}
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-slate-200">
                      {t('submit.gradedByAi')}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/15 bg-white/10 px-5 py-4 backdrop-blur">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-100">
                      {t('submit.grade')}
                    </p>
                    <p className="mt-2 text-3xl font-bold text-white tracking-tight">
                      {result.grade}
                      {assignment?.totalPoints != null ? ` / ${assignment.totalPoints}` : ''}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 border-t border-slate-200 bg-slate-50 px-6 py-5 sm:grid-cols-3 sm:px-8">
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                    {t('common.due')}
                  </p>
                  <p className="mt-2 text-sm font-semibold text-slate-900">
                    {formatDateTime(assignment?.dueDate)}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                    {t('common.timeLeft')}
                  </p>
                  <p className="mt-2 text-sm font-semibold text-slate-900">
                    {getTimeLeft(assignment?.dueDate)}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                    {t('submit.feedback')}
                  </p>
                  <p className="mt-2 text-sm font-semibold text-slate-900">
                    {feedbackSections.questions.length > 0
                      ? `${feedbackSections.questions.length} question items`
                      : 'Feedback summary available'}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-[0.95fr_1.45fr]">
              <div className="space-y-4">
                {infoMessage && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-700">
                    {infoMessage}
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                    {t('submit.resultTitle')}
                  </p>
                  <p className="mt-3 text-sm leading-6 text-slate-600">
                    Review your grade, read the feedback breakdown, download the PDF report, or
                    request another attempt if you need to improve your submission.
                  </p>
                </div>

                {resubmissionRequest?.status === 'PENDING' && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sky-700">
                    {t('submit.resubmitPending')}
                  </div>
                )}
                {resubmissionRequest?.status === 'DECLINED' && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-700">
                    {t('submit.resubmitDeclined')}
                  </div>
                )}
                {resubmissionRequest?.status === 'APPROVED' && !resubmissionRequest.used && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-700">
                    {t('submit.resubmitApproved')}
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Actions
                  </p>
                  <div className="mt-4 grid gap-3">
                    {resubmissionRequest?.status === 'APPROVED' &&
                      !resubmissionRequest.used && (
                        <button
                          onClick={() => {
                            setResult(null);
                            setInfoMessage('');
                          }}
                          className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-start font-semibold text-slate-700 transition hover:bg-slate-50 text-sm disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
                        >
                          {t('submit.submitNewVersion')}
                        </button>
                      )}
                    <button
                      onClick={handleDownloadFeedback}
                      className="rounded-xl bg-slate-900 px-4 py-3 text-start font-semibold text-white transition hover:bg-slate-800 text-sm disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
                    >
                      {t('common.downloadPdf')}
                    </button>
                    <button
                      onClick={() => navigate(-1)}
                      className="rounded-xl bg-emerald-600 px-4 py-3 text-start font-semibold text-white transition hover:bg-emerald-700 text-sm disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
                    >
                      {t('common.back')}
                    </button>
                  </div>
                </div>

                {(!resubmissionRequest ||
                  resubmissionRequest.status === 'DECLINED' ||
                  (resubmissionRequest.status === 'APPROVED' &&
                    resubmissionRequest.used)) && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                      {t('submit.requestResubmit')}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      Explain what you want to improve or why you need another chance to submit.
                    </p>
                    <textarea
                      value={resubmitReason}
                      onChange={(e) => {
                        setResubmitReason(e.target.value);
                        if (resubmitError) setResubmitError('');
                      }}
                      rows={4}
                      className="mt-3 w-full text-sm rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/15"
                      placeholder={t('submit.requestReasonPlaceholder')}
                    />
                    {resubmitError && (
                      <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                        {resubmitError}
                      </div>
                    )}
                    <button
                      onClick={handleRequestResubmission}
                      disabled={requestingResubmit}
                      className="mt-4 w-full rounded-xl bg-slate-900 px-4 py-2.5 font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 text-sm shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
                    >
                      {requestingResubmit ? t('common.loading') : t('submit.requestResubmit')}
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="border-b border-slate-200 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-700 px-5 py-4 text-white">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200">
                      Raw Feedback
                    </p>
                    <h4 className="mt-2 text-xl font-bold">Complete Feedback</h4>
                    <p className="mt-1 text-sm leading-6 text-slate-200">
                      This is the full feedback exactly as generated for your submission.
                    </p>
                  </div>
                  <div className="px-5 py-5">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="whitespace-pre-wrap text-sm leading-7 text-slate-700">
                        {prepareFeedbackForPdf(feedbackSections.raw || 'No feedback provided.')}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 shadow-sm">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">
                    Summary
                  </p>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                    {feedbackSections.summary || 'No summary provided.'}
                  </p>
                </div>

                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">
                    Mistakes
                  </p>
                  {feedbackSections.mistakes.length > 0 ? (
                    <ul className="mt-3 list-disc space-y-2 ps-5 text-sm leading-6 text-slate-700">
                      {feedbackSections.mistakes.map((item, idx) => (
                        <li key={`${idx}-${item}`}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm leading-6 text-slate-700">
                      No major mistakes listed.
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
                    Improvement Advice
                  </p>
                  {feedbackSections.improvements.length > 0 ? (
                    <ul className="mt-3 list-disc space-y-2 ps-5 text-sm leading-6 text-slate-700">
                      {feedbackSections.improvements.map((item, idx) => (
                        <li key={`${idx}-${item}`}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm leading-6 text-slate-700">
                      No improvement advice listed.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {gradingOverlay}
      <nav className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(-1)}
              className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
            >
              ← {t('common.back')}
            </button>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
                Sa7a7ly
              </p>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                {t('submit.submitTitle')}
              </h1>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="px-4 py-2.5 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition font-semibold text-sm disabled:cursor-not-allowed disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
          >
            {t('common.logout')}
          </button>
        </div>
      </nav>

      <div className="max-w-3xl mx-auto px-4 py-8 space-y-8">
        <PageSummary title={t('submit.submitTitle')} subtitle={t('landing.supportBody')} />

        {assignment && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
            <p>{t('common.due')}: {formatDateTime(assignment.dueDate)}</p>
            <p>{t('common.timeLeft')}: {getTimeLeft(assignment.dueDate)}</p>
          </div>
        )}

        {existingSubmission &&
          resubmissionRequest?.status !== 'APPROVED' &&
          !resubmissionRequest?.used && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-700">
              {resultVisible ? t('submit.resultTitle') : getHiddenResultMessage(visibilityPolicy)}
            </div>
          )}

        {waitingForReview && (
          <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-6 shadow-sm">
            <div className="flex items-start gap-4">
              <div className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white">
                REVIEW
              </div>
              <div className="flex-1">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
                  {t('submit.waitingReviewTitle')}
                </p>
                <h3 className="mt-1 text-2xl font-bold text-slate-900 tracking-tight">
                  {t('submit.resultHiddenUntilReview')}
                </h3>
                <p className="mt-3 text-sm leading-6 text-slate-700">
                  {t('submit.waitingReviewBody')}
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                      Status
                    </p>
                    <p className="mt-1 text-sm font-semibold text-emerald-700">
                      Waiting For Review
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                      Submitted
                    </p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">
                      {existingSubmission?.submittedAt
                        ? new Date(existingSubmission.submittedAt).toLocaleString()
                        : 'N/A'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                      Visibility
                    </p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">
                      After Review
                    </p>
                  </div>
                </div>
                <p className="mt-4 text-sm text-slate-600">{t('submit.waitingReviewHint')}</p>
              </div>
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
          {isPastDue && (
            <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-700">
              {t('submit.closed')}
            </div>
          )}
          {!isPastDue && !canSubmit && (
            <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-700">
              {t('submitErrors.alreadySubmitted')}
            </div>
          )}
          {isFailed && (
            <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-700">
              {t('submitErrors.lastSubmissionFailed')}
            </div>
          )}
          <form onSubmit={handleSubmit}>
            <div
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition ${
                isDragActive
                  ? 'border-emerald-600 bg-emerald-50'
                  : 'border-slate-300 hover:border-emerald-500'
              }`}
              onClick={() => {
                if (canSubmit && !loading) {
                  fileInputRef.current?.click();
                }
              }}
            >
              <div className="mb-4 text-4xl">📤</div>
              <p className="text-lg font-semibold text-slate-900 mb-2">
                {t('classroom.submitAssignment')}
              </p>
              <p className="text-slate-600 mb-4">{t('submit.uploadHint')}</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                onChange={handleFileChange}
                disabled={!canSubmit || loading}
                className="hidden"
              />
            </div>

            {pdf && (
              <div className="mt-6 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                <p className="text-emerald-700 font-semibold">{t('submit.fileReadyTitle')}</p>
                <p className="text-slate-700">{pdf.name}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {(pdf.size / (1024 * 1024)).toFixed(2)} MB
                </p>
              </div>
            )}

            {fileError && (
              <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-700">
                <p className="font-semibold">{t('submit.issueTitle')}</p>
                <p className="mt-1">{fileError}</p>
              </div>
            )}

            {error && (
              <div className="mt-6 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl">
                <p className="font-semibold">{errorTitle || t('submit.issueTitle')}</p>
                <p className="mt-1">{error}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !pdf || !canSubmit}
              className="w-full mt-8 px-4 py-3 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition font-semibold disabled:opacity-50 text-sm shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-offset-2"
            >
              {loading ? t('common.loading') : t('submit.submitTitle')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default SubmitAssignmentPage;
