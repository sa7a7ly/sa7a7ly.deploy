const fs = require('fs');
const mongoose = require('mongoose');
const Assignment = require('../models/Assignment');
const Classroom = require('../models/Classroom');
const Submission = require('../models/Submission');
const StoredFile = require('../models/StoredFile');
const User = require('../models/User');
const GoogleConnection = require('../models/GoogleConnection');
const gradingQueue = require('../queues/gradingQueue');
const { uploadPdfBuffer } = require('../services/cloudinary');
const { buildUploadFilename, toUploadsPath } = require('../services/localUploads');
const google = require('../services/googleClassroom');

const RESULT_VISIBILITY = ['IMMEDIATE', 'AFTER_DEADLINE', 'AFTER_REVIEW'];
const GRADING_PROFILES = ['GENERAL', 'ARABIC_ESSAY'];

function safeDeleteLocalUpload(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // best-effort cleanup
  }
}

function sendError(res, err, fallback = 'Google Classroom request failed.') {
  if (err instanceof google.GoogleClassroomError) {
    return res.status(err.status).json({ message: err.message, code: err.code });
  }
  console.error('[GoogleClassroom]', err);
  return res.status(500).json({ message: err?.message || fallback });
}

function subscriptionProblem(teacher) {
  if (!teacher) return 'Teacher not found';
  const status = teacher.subscriptionStatus;
  if (
    ['ACTIVE', 'TRIAL'].includes(status) &&
    teacher.subscriptionEndDate &&
    new Date() > new Date(teacher.subscriptionEndDate)
  ) {
    return 'Subscription expired';
  }
  if (status === 'PAST_DUE' || status === 'CANCELED') return 'Subscription inactive';
  return null;
}

// Only the classroom's own teacher can import into it, using their own Google account.
async function loadOwnedClassroom(req, classroomId) {
  if (!mongoose.isValidObjectId(classroomId)) {
    throw new google.GoogleClassroomError('Classroom not found', 404, 'NOT_FOUND');
  }
  const classroom = await Classroom.findById(classroomId);
  if (!classroom) throw new google.GoogleClassroomError('Classroom not found', 404, 'NOT_FOUND');
  if (classroom.teacherId.toString() !== String(req.user.userId)) {
    throw new google.GoogleClassroomError('Only the classroom teacher can do this.', 403, 'FORBIDDEN');
  }
  const teacher = await User.findById(req.user.userId);
  const problem = subscriptionProblem(teacher);
  if (problem) throw new google.GoogleClassroomError(problem, 403, 'SUBSCRIPTION');
  return { classroom, teacher };
}

async function getTeacherSubmissionCount(teacherId) {
  const result = await Submission.aggregate([
    { $lookup: { from: 'assignments', localField: 'assignmentId', foreignField: '_id', as: 'assignment' } },
    { $unwind: '$assignment' },
    { $lookup: { from: 'classrooms', localField: 'assignment.classroomId', foreignField: '_id', as: 'classroom' } },
    { $unwind: '$classroom' },
    { $match: { 'classroom.teacherId': new mongoose.Types.ObjectId(teacherId) } },
    { $count: 'count' },
  ]);
  return result[0]?.count || 0;
}

// GET /api/google-classroom/status
exports.getStatus = async (req, res) => {
  try {
    const connection = await GoogleConnection.findOne({ userId: req.user.userId });
    return res.json({
      configured: google.isConfigured(),
      connected: Boolean(connection),
      googleEmail: connection?.googleEmail || '',
      connectedAt: connection?.connectedAt || null,
      scopes: google.GOOGLE_CLASSROOM_SCOPES,
    });
  } catch (err) {
    return sendError(res, err);
  }
};

// POST /api/google-classroom/connect { code }
exports.connect = async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim();
    if (!code) return res.status(400).json({ message: 'Authorization code is required.' });
    const connection = await google.exchangeCodeAndSave(req.user.userId, code);
    return res.json({ connected: true, googleEmail: connection.googleEmail, connectedAt: connection.connectedAt });
  } catch (err) {
    return sendError(res, err);
  }
};

// DELETE /api/google-classroom/connect
exports.disconnect = async (req, res) => {
  try {
    await google.disconnect(req.user.userId);
    return res.json({ connected: false });
  } catch (err) {
    return sendError(res, err);
  }
};

// GET /api/google-classroom/courses
exports.listCourses = async (req, res) => {
  try {
    const client = await google.getAuthorizedClient(req.user.userId);
    const courses = await google.listCourses(client);
    return res.json(courses);
  } catch (err) {
    return sendError(res, err);
  }
};

// GET /api/google-classroom/courses/:courseId/coursework?classroomId=
exports.listCourseWork = async (req, res) => {
  try {
    const client = await google.getAuthorizedClient(req.user.userId);
    const items = await google.listCourseWork(client, req.params.courseId);

    let importedByCourseWork = new Map();
    if (req.query.classroomId && mongoose.isValidObjectId(req.query.classroomId)) {
      const imported = await Assignment.find({
        classroomId: req.query.classroomId,
        'googleClassroom.courseId': req.params.courseId,
      }).select('_id googleClassroom.courseWorkId');
      importedByCourseWork = new Map(
        imported.map((assignment) => [assignment.googleClassroom.courseWorkId, assignment._id])
      );
    }

    return res.json(
      items.map((item) => ({ ...item, importedAssignmentId: importedByCourseWork.get(item.id) || null }))
    );
  } catch (err) {
    return sendError(res, err);
  }
};

// POST /api/google-classroom/classrooms/:classroomId/import  (multipart, optional "pdf")
// body: courseId, courseWorkId, modelAnswerDriveFileId?, totalPoints?, resultVisibility?, gradingProfile?
exports.importCourseWork = async (req, res) => {
  const uploadedPath = req.file?.path;
  try {
    const { classroom, teacher } = await loadOwnedClassroom(req, req.params.classroomId);
    const courseId = String(req.body.courseId || '').trim();
    const courseWorkId = String(req.body.courseWorkId || '').trim();
    const modelAnswerDriveFileId = String(req.body.modelAnswerDriveFileId || '').trim();
    if (!courseId || !courseWorkId) {
      safeDeleteLocalUpload(uploadedPath);
      return res.status(400).json({ message: 'courseId and courseWorkId are required.' });
    }
    if (!req.file && !modelAnswerDriveFileId) {
      return res.status(400).json({ message: 'Choose a model answer: a Google Classroom attachment or a PDF upload.' });
    }

    const resultVisibility = String(req.body.resultVisibility || 'IMMEDIATE').toUpperCase();
    const gradingProfile = String(req.body.gradingProfile || 'GENERAL').toUpperCase();
    if (!RESULT_VISIBILITY.includes(resultVisibility)) {
      safeDeleteLocalUpload(uploadedPath);
      return res.status(400).json({ message: 'Invalid result visibility option' });
    }
    if (!GRADING_PROFILES.includes(gradingProfile)) {
      safeDeleteLocalUpload(uploadedPath);
      return res.status(400).json({ message: 'Invalid grading profile' });
    }

    const already = await Assignment.findOne({
      classroomId: classroom._id,
      'googleClassroom.courseWorkId': courseWorkId,
    });
    if (already) {
      safeDeleteLocalUpload(uploadedPath);
      return res.status(409).json({ message: 'This assignment was already imported.', assignment: already });
    }

    const client = await google.getAuthorizedClient(req.user.userId);
    const courseWork = await google.getCourseWork(client, courseId, courseWorkId);

    if (resultVisibility === 'AFTER_DEADLINE' && !courseWork.dueAt) {
      safeDeleteLocalUpload(uploadedPath);
      return res.status(400).json({
        message: 'This Google Classroom assignment has no due date, so results cannot wait for the deadline.',
      });
    }

    let modelBuffer;
    let modelName;
    if (req.file) {
      modelBuffer = fs.readFileSync(req.file.path);
      modelName = req.file.originalname || 'model-answer.pdf';
    } else {
      const file = await google.downloadDriveFileAsPdf(client, modelAnswerDriveFileId);
      modelBuffer = file.buffer;
      modelName = file.name;
    }

    const uploadResult = await uploadPdfBuffer(modelBuffer, 'model-answers');
    const cloudUrl = uploadResult?.secure_url || uploadResult?.url || null;

    const requestedPoints = Number(req.body.totalPoints);
    const totalPoints =
      Number.isFinite(requestedPoints) && requestedPoints > 0 ? requestedPoints : courseWork.maxPoints || 100;

    const assignment = await Assignment.create({
      classroomId: classroom._id,
      title: String(req.body.title || '').trim() || courseWork.title || 'Google Classroom assignment',
      description: courseWork.description,
      modelAnswerPdfPath: cloudUrl,
      totalPoints,
      dueDate: courseWork.dueAt,
      resultVisibility,
      gradingProfile,
      createdBy: teacher._id,
      googleClassroom: {
        courseId,
        courseWorkId,
        alternateLink: courseWork.alternateLink,
        importedAt: new Date(),
      },
    });

    await StoredFile.create({
      kind: 'MODEL_ANSWER',
      assignmentId: assignment._id,
      localPath: null,
      originalLocalPath: uploadedPath || null,
      originalName: modelName,
      mimeType: 'application/pdf',
      sizeBytes: modelBuffer.length,
      status: 'CLOUDINARY',
      cloudinaryUrl: cloudUrl,
      cloudinaryPublicId: uploadResult?.public_id || null,
      movedAt: new Date(),
      localDeletedAt: uploadedPath ? new Date() : null,
    }).catch(() => null);
    safeDeleteLocalUpload(uploadedPath);

    classroom.assignments.push(assignment._id);
    if (!classroom.googleCourseId) {
      classroom.googleCourseId = courseId;
      try {
        const course = await google.getCourse(client, courseId);
        classroom.googleCourseName = course?.name || '';
      } catch {
        // the course name is only for display
      }
    }
    await classroom.save();

    return res.status(201).json(assignment);
  } catch (err) {
    safeDeleteLocalUpload(uploadedPath);
    return sendError(res, err, 'Import failed.');
  }
};

// POST /api/google-classroom/assignments/:assignmentId/sync-submissions
// Pulls turned-in work from Google Classroom and queues it for grading. Safe to run again:
// submissions that were already pulled are skipped.
exports.syncSubmissions = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.assignmentId)) {
      return res.status(404).json({ message: 'Assignment not found' });
    }
    const assignment = await Assignment.findById(req.params.assignmentId);
    if (!assignment) return res.status(404).json({ message: 'Assignment not found' });
    const { courseId, courseWorkId } = assignment.googleClassroom || {};
    if (!courseId || !courseWorkId) {
      return res.status(400).json({ message: 'This assignment was not imported from Google Classroom.' });
    }
    const { classroom, teacher } = await loadOwnedClassroom(req, assignment.classroomId);

    const client = await google.getAuthorizedClient(req.user.userId);
    const googleSubmissions = await google.listTurnedInSubmissions(client, courseId, courseWorkId);

    const existing = await Submission.find({ assignmentId: assignment._id }).select(
      'googleClassroom.submissionId studentId'
    );
    const pulledIds = new Set(existing.map((s) => s.googleClassroom?.submissionId).filter(Boolean));
    const studentsWithSubmission = new Set(existing.map((s) => s.studentId && s.studentId.toString()).filter(Boolean));
    const classroomStudentIds = new Set(classroom.studentIds.map((id) => id.toString()));

    const hasQuota = teacher.maxSubmissions !== null && typeof teacher.maxSubmissions !== 'undefined';
    let usedCount = hasQuota ? await getTeacherSubmissionCount(teacher._id) : 0;

    const summary = {
      found: googleSubmissions.length,
      imported: 0,
      alreadyImported: 0,
      alreadySubmittedHere: 0,
      noPdf: 0,
      failed: 0,
      quotaReached: 0,
      problems: [],
    };

    for (const gSub of googleSubmissions) {
      if (pulledIds.has(gSub.id)) {
        summary.alreadyImported += 1;
        continue;
      }

      let profile = { name: '', email: '' };
      try {
        profile = await google.getUserProfile(client, gSub.userId);
      } catch {
        // keep going with an unnamed student
      }
      const displayName = profile.name || profile.email || `Google student ${gSub.userId}`;

      let student = null;
      if (profile.email) {
        student = await User.findOne({ email: profile.email, role: 'STUDENT' }).select('_id name');
        if (student && !classroomStudentIds.has(student._id.toString())) student = null;
      }
      if (student && studentsWithSubmission.has(student._id.toString())) {
        summary.alreadySubmittedHere += 1;
        continue;
      }

      if (hasQuota && usedCount >= teacher.maxSubmissions) {
        summary.quotaReached += 1;
        continue;
      }

      let file = null;
      let lastProblem = gSub.attachments.length === 0 ? 'No attachment' : '';
      for (const attachment of gSub.attachments) {
        try {
          file = await google.downloadDriveFileAsPdf(client, attachment.id);
          break;
        } catch (err) {
          lastProblem = err.message;
        }
      }
      if (!file) {
        summary.noPdf += 1;
        summary.problems.push({ student: displayName, reason: lastProblem || 'No PDF found' });
        continue;
      }

      let localPath = null;
      try {
        localPath = toUploadsPath(
          buildUploadFilename({
            prefix: `submission-assignment-${assignment._id}-google`,
            originalName: file.name,
            extension: '.pdf',
          })
        );
        fs.writeFileSync(localPath, file.buffer);

        const submission = await Submission.create({
          assignmentId: assignment._id,
          studentId: student?._id || null,
          studentName: student?.name || displayName,
          pdfPath: localPath,
          submittedBy: teacher._id,
          submittedByRole: 'TEACHER',
          status: 'QUEUED',
          googleClassroom: {
            submissionId: gSub.id,
            userId: gSub.userId,
            email: profile.email,
            late: gSub.late,
          },
        });

        await StoredFile.create({
          kind: 'SUBMISSION',
          assignmentId: assignment._id,
          submissionId: submission._id,
          studentId: student?._id || null,
          studentName: student?.name || displayName,
          localPath,
          originalLocalPath: localPath,
          originalName: file.name,
          mimeType: 'application/pdf',
          sizeBytes: file.buffer.length,
          status: 'LOCAL',
        }).catch(() => null);

        try {
          await gradingQueue.addGradingJob({
            submissionId: submission._id.toString(),
            teacherId: classroom.teacherId.toString(),
          });
        } catch (queueErr) {
          await Submission.findByIdAndUpdate(submission._id, {
            $set: { status: 'FAILED_PERMANENT', feedback: `Queueing failed: ${queueErr.message}` },
          }).catch(() => null);
        }

        summary.imported += 1;
        usedCount += 1;
        if (student) studentsWithSubmission.add(student._id.toString());
      } catch (err) {
        safeDeleteLocalUpload(localPath);
        summary.failed += 1;
        summary.problems.push({ student: displayName, reason: err.message });
      }
    }

    assignment.googleClassroom.lastSyncedAt = new Date();
    assignment.markModified('googleClassroom');
    await assignment.save();

    return res.json(summary);
  } catch (err) {
    return sendError(res, err, 'Sync failed.');
  }
};
